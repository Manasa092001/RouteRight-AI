/**
 * Purpose: Express API routes for multimodal road photograph analysis, authorized online
 * image fetching, and non-sensitive scanner configuration inspection.
 * Use cases: Handles POST /api/road-scan/analyze (analyzing each photograph independently
 * by default, or combining multiple angles only when explicitly selected), POST
 * /api/road-scan/fetch-url, and GET /api/road-scan/config with strict input validation
 * and SHA-256 + model + prompt-version caching.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  APP_CONFIG,
  isDecisionsApiEnabled,
  resolveDecisionModelName,
  resolveGeminiModelName,
} from '../config/appConfig';
import { AnalyzeRoadRequestSchema } from '../../shared/roadValidation';
import type {
  AiRoadObservationRecord,
  AnalyzeRoadApiResponse,
  AnalyzeRoadRequestImage,
  ApiErrorPayload,
  StoredImageSummary,
} from '../../shared/roadTypes';
import { roadAnalysisCache } from '../services/analysisCache';
import { analyzeRoadImagesWithGemini, RoadAnalysisError } from '../services/geminiRoadAnalyzer';
import { intelligenceStore } from '../services/intelligenceStore';
import {
  computeScanContentHash,
  computeSingleImageCacheKey,
  extractBase64FromDataUrl,
  type ParsedImageBinary,
} from '../utils/imageHash';
import { logError, logInfo } from '../utils/logger';
import { fetchAuthorizedOnlineImage } from '../utils/urlGuard';

export const roadScanRouter = Router();

const FetchUrlBodySchema = z.object({
  url: z.string().trim().min(8).max(2048),
});

/**
 * Builds a compact, safe StoredImageSummary for persistence and UI card thumbnails.
 */
function buildStoredImageSummary(
  img: AnalyzeRoadRequestImage,
  binary: ParsedImageBinary,
  index: number,
): StoredImageSummary {
  const compactPreview =
    img.thumbnailDataUrl && img.thumbnailDataUrl.startsWith('data:image/')
      ? img.thumbnailDataUrl
      : img.dataUrl.length <= 220_000
        ? img.dataUrl
        : undefined;

  return {
    id: `img-${index + 1}`,
    label: img.label,
    source: img.source,
    mimeType: binary.mimeType,
    byteLength: binary.byteLength,
    imageSha256: binary.imageSha256,
    ...(compactPreview ? { previewUrl: compactPreview } : {}),
  };
}

/**
 * Derives a clean, filename-grounded display title for an independent photograph observation.
 */
function resolveIndependentRoadLabel(
  filename: string,
  userRoadLabel: string | undefined,
  totalImages: number,
  isRoadImage: boolean,
): string {
  const baseName = filename.replace(/\.[^.]+$/, '').trim() || filename;
  if (!isRoadImage) {
    return `Rejected Non-Road Photo (${filename})`;
  }
  if (userRoadLabel && userRoadLabel.length > 0) {
    return totalImages === 1 ? userRoadLabel : `${userRoadLabel} — ${baseName}`;
  }
  return baseName;
}

/**
 * GET /api/road-scan/config
 * Returns non-sensitive runtime configuration (model name, prompt version, upload limits, cache count).
 */
roadScanRouter.get('/config', (_req: Request, res: Response) => {
  res.json({
    modelName: resolveGeminiModelName(),
    decisionModelName: resolveDecisionModelName(),
    decisionsEnabled: isDecisionsApiEnabled(),
    promptVersion: APP_CONFIG.gemini.promptVersion,
    defaultAnalysisMode: 'independent',
    maxImagesPerScan: APP_CONFIG.upload.maxImagesPerScan,
    maxSingleImageMb: Math.round(APP_CONFIG.upload.maxSingleImageBytes / (1024 * 1024)),
    allowedMimeTypes: APP_CONFIG.upload.allowedMimeTypes,
    cachedEntries: roadAnalysisCache.size(),
  });
});

/**
 * POST /api/road-scan/fetch-url
 * Fetches an authorized online road photograph through the SSRF-hardened URL guard.
 */
roadScanRouter.post('/fetch-url', async (req: Request, res: Response) => {
  const parsedBody = FetchUrlBodySchema.safeParse(req.body);
  if (!parsedBody.success) {
    const payload: ApiErrorPayload = {
      error: 'Please provide a valid public image URL.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  try {
    const image = await fetchAuthorizedOnlineImage(parsedBody.data.url);
    res.json(image);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to fetch remote image.';
    logError('POST /api/road-scan/fetch-url', 'Online road image fetch failed', { reason: message });
    const payload: ApiErrorPayload = {
      error: message,
      code: 'URL_BLOCKED',
      retryable: false,
    };
    res.status(400).json(payload);
  }
});

/**
 * POST /api/road-scan/analyze
 * Validates uploaded/captured road photographs, extracts verified image bytes and MIME types,
 * and analyzes every image independently by default (or combines multiple angles when
 * analysisMode === 'combined'). Uses SHA-256 + model ID + prompt version cache keys.
 */
roadScanRouter.post('/analyze', async (req: Request, res: Response) => {
  const parsedBody = AnalyzeRoadRequestSchema.safeParse(req.body);
  if (!parsedBody.success) {
    const firstIssue = parsedBody.error.issues[0]?.message ?? 'Invalid road scan payload.';
    const payload: ApiErrorPayload = {
      error: firstIssue,
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const { images, analysisMode, roadLabel, areaContext, coordinates } = parsedBody.data;
  const activeModelName = resolveGeminiModelName();
  const promptVersion = APP_CONFIG.gemini.promptVersion;
  const suppliedCoordinates = coordinates
    ? {
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        source: 'user_supplied' as const,
      }
    : undefined;

  logInfo('POST /api/road-scan/analyze', 'Received road scan request', {
    analysisMode,
    imageCount: images.length,
    labels: images.map((img) => img.label),
    sources: images.map((img) => img.source),
    modelName: activeModelName,
    promptVersion,
    hasRoadLabel: Boolean(roadLabel),
  });

  try {
    const binaries = images.map((img) =>
      extractBase64FromDataUrl(img, APP_CONFIG.upload.maxSingleImageBytes),
    );

    if (analysisMode === 'combined') {
      const cacheKey = computeScanContentHash(
        binaries,
        activeModelName,
        promptVersion,
        'combined',
      );
      const cachedEntry = roadAnalysisCache.get(cacheKey);
      let aiResult;
      let modelName = activeModelName;
      let modelsUsed: string[] = [activeModelName];
      let wasCached = false;

      if (cachedEntry) {
        aiResult = cachedEntry.result;
        modelName = cachedEntry.modelName;
        modelsUsed = aiResult.decisionTrace?.modelsUsed ?? [modelName];
        wasCached = true;
      } else {
        const fresh = await analyzeRoadImagesWithGemini({
          images: binaries,
          analysisMode: 'combined',
          roadLabel,
          areaContext,
        });
        aiResult = fresh.result;
        modelName = fresh.modelName;
        modelsUsed = fresh.modelsUsed;
        roadAnalysisCache.set(cacheKey, aiResult, modelName, promptVersion);
      }

      const storedImages = images.map((img, idx) =>
        buildStoredImageSummary(img, binaries[idx], idx),
      );

      const resolvedRoadLabel =
        roadLabel && roadLabel.length > 0
          ? roadLabel
          : aiResult.isRoadImage
            ? `Combined Road Scan (${images.length} ${images.length === 1 ? 'angle' : 'angles'})`
            : 'Rejected Non-Road Image Set';

      const verificationStatus = !aiResult.isRoadImage
        ? 'rejected_non_road'
        : aiResult.decisionTrace?.decisionsSummary?.needsHumanVerification ||
            aiResult.confidence === 'low'
          ? 'needs_verification'
          : 'ai_screened';

      const observation = intelligenceStore.addAiObservation({
        roadLabel: resolvedRoadLabel,
        areaContext: areaContext || 'Unverified photo location (no GPS inferred)',
        sourceFilename: images.map((img) => img.label).join(', '),
        analysisMode: 'combined',
        promptVersion,
        imageHash: cacheKey,
        modelName,
        modelsUsed,
        verificationStatus,
        ...(suppliedCoordinates ? { coordinates: suppliedCoordinates } : {}),
        cachedHit: wasCached,
        images: storedImages,
        aiResult,
      });

      const responsePayload: AnalyzeRoadApiResponse = {
        analysisMode: 'combined',
        observations: [observation],
        observation,
        cached: wasCached,
        cacheSummary: {
          hits: wasCached ? 1 : 0,
          misses: wasCached ? 0 : 1,
        },
        modelName,
        promptVersion,
      };

      res.status(200).json(responsePayload);
      return;
    }

    // Default mode: 'independent' — analyze every uploaded photograph independently
    const observations: AiRoadObservationRecord[] = [];
    let cacheHits = 0;
    let cacheMisses = 0;
    let finalModelName = activeModelName;

    for (let idx = 0; idx < images.length; idx += 1) {
      const img = images[idx];
      const binary = binaries[idx];
      const cacheKey = computeSingleImageCacheKey(binary, activeModelName, promptVersion);
      const cachedEntry = roadAnalysisCache.get(cacheKey);

      let aiResult;
      let modelName = activeModelName;
      let modelsUsed: string[] = [activeModelName];
      let wasCached = false;

      if (cachedEntry) {
        aiResult = cachedEntry.result;
        modelName = cachedEntry.modelName;
        modelsUsed = aiResult.decisionTrace?.modelsUsed ?? [modelName];
        wasCached = true;
        cacheHits += 1;
      } else {
        const fresh = await analyzeRoadImagesWithGemini({
          images: [binary],
          analysisMode: 'independent',
          roadLabel: images.length === 1 ? roadLabel : undefined,
          areaContext,
        });
        aiResult = fresh.result;
        modelName = fresh.modelName;
        modelsUsed = fresh.modelsUsed;
        roadAnalysisCache.set(cacheKey, aiResult, modelName, promptVersion);
        cacheMisses += 1;
      }

      finalModelName = modelName;
      const storedSummary = buildStoredImageSummary(img, binary, 0);
      const resolvedLabel = resolveIndependentRoadLabel(
        img.label,
        roadLabel,
        images.length,
        aiResult.isRoadImage,
      );

      const verificationStatus = !aiResult.isRoadImage
        ? 'rejected_non_road'
        : aiResult.decisionTrace?.decisionsSummary?.needsHumanVerification ||
            aiResult.confidence === 'low'
          ? 'needs_verification'
          : 'ai_screened';

      const observation = intelligenceStore.addAiObservation({
        roadLabel: resolvedLabel,
        areaContext: areaContext || 'Unverified photo location (no GPS inferred)',
        sourceFilename: img.label,
        analysisMode: 'independent',
        promptVersion,
        imageHash: cacheKey,
        modelName,
        modelsUsed,
        verificationStatus,
        ...(suppliedCoordinates ? { coordinates: suppliedCoordinates } : {}),
        cachedHit: wasCached,
        images: [storedSummary],
        aiResult,
      });

      observations.push(observation);
    }

    const responsePayload: AnalyzeRoadApiResponse = {
      analysisMode: 'independent',
      observations,
      observation: observations[0],
      cached: cacheHits === observations.length,
      cacheSummary: {
        hits: cacheHits,
        misses: cacheMisses,
      },
      modelName: finalModelName,
      promptVersion,
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    if (error instanceof RoadAnalysisError) {
      res.status(error.statusCode).json(error.payload);
      return;
    }

    const message = error instanceof Error ? error.message : 'Unexpected server error during scan.';
    logError('POST /api/road-scan/analyze', 'Unhandled scan failure', { reason: message });
    const payload: ApiErrorPayload = {
      error: message,
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
  }
});
