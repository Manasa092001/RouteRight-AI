/**
 * Purpose: Server-side Gemini multimodal road photograph analyzer for RouteRight AI.
 * Use cases: Sends one or multiple previously unseen road photographs to the configured
 * image-capable Gemini model with structured JSON schema enforcement, validates the
 * response against RouteRight AI safety invariants, and handles retries & quota errors.
 */

import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';
import { APP_CONFIG, resolveGeminiModelName } from '../config/appConfig';
import type { ApiErrorPayload, RoadScanResult, ScanAnalysisMode } from '../../shared/roadTypes';
import { parseAndValidateGeminiRoadResponse } from '../../shared/roadValidation';
import type { ParsedImageBinary } from '../utils/imageHash';
import { logError, logInfo, logWarn } from '../utils/logger';

const ROAD_ANALYSIS_SYSTEM_INSTRUCTION = `You are RouteRight AI, a cautious, evidence-based multimodal road accessibility analyst.
Your task is to examine the user-provided photograph(s) and determine whether they depict a drivable road, street, lane, alley, highway, bridge, or path, and if so, evaluate practical vehicle accessibility for:
1. bike (Bike / Scooter)
2. auto (Auto-rickshaw / three-wheeler)
3. car (Car / compact van)
4. bus (Bus / passenger coach)
5. truck (Truck / heavy commercial vehicle)
6. ambulance (Emergency ambulance van)

STRICT SAFETY AND EVIDENCE RULES:
1. GROUNDED VISUAL EVIDENCE ONLY: Base every observation strictly on what is visibly present in the supplied photograph(s) — road width character (e.g., narrow residential alley vs. wide multi-lane highway), lane markings, barriers, walls, pavement condition, traffic, parked vehicles, vegetation, signs, and visibility. Never give generic boilerplate answers that ignore the actual image.
2. NON-ROAD REJECTION: If the photograph does NOT depict a road, street, lane, highway, track, intersection, or drivable passage (for example: indoor rooms, food, coffee cups, portraits, documents, pets, screenshots, random objects), set "isRoadImage": false, explain clearly in "rejectionReason" what is visible instead, and return empty arrays for "hazards" and "vehicleAssessments".
3. NEVER FABRICATE MEASUREMENTS OR COORDINATES: Never invent exact lane widths in meters/feet, exact weight limits, exact speed limits, or GPS coordinates unless a physical road sign in the photograph explicitly shows a legible value. Describe space qualitatively ("tight single-lane masonry alley", "wide multi-lane divided asphalt highway").
4. PARKED VEHICLES & OVERHEAD WIRES ARE NOT AUTOMATIC REJECTIONS: Do NOT mark a road "red" (likely unsuitable) for all vehicles solely because parked vehicles or overhead utility wires are visible. Treat parked vehicles as potentially temporary width reductions (often "amber" for mid-size vehicles if clearance looks tight) and overhead wires as height considerations primarily for tall buses/trucks unless visibly drooping low.
5. AMBULANCE SAFETY RULE: NEVER guarantee ambulance route safety from photographs alone. Even on wide-looking highways, include a reminder to verify live clearance, traffic, and ahead exits/turns. If there are tight clearances, sharp blind turns, significant road damage, or active blockages, classify ambulance as "amber" (needs verification) or "red" (likely unsuitable).
6. CLASSIFICATION DEFINITIONS:
   - "green": Potentially suitable — visible passage looks reasonably clear for this vehicle class, subject to normal live driving caution.
   - "amber": Needs verification — tight clearance, temporary parked vehicles, damaged edges, blind turn, or partial visual uncertainty requires driver verification.
   - "red": Likely unsuitable — permanent narrow walls/structures, severe blockage, extreme road failure, or clear physical/signed restriction makes passage impractical or unsafe.
7. PLAIN LANGUAGE: Use simple, practical driver language. Never ask for or assume custom technical vehicle dimensions. Keep reasons concise (1-2 sentences) and driver warnings short and actionable.`;

const ROAD_SCAN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isRoadImage: {
      type: Type.BOOLEAN,
      description: 'True only if the photograph(s) show a real road, street, lane, highway, or drivable path.',
    },
    rejectionReason: {
      type: Type.STRING,
      description: 'Plain-language reason if isRoadImage is false; empty string if isRoadImage is true.',
    },
    sceneSummary: {
      type: Type.STRING,
      description: 'Short factual description of what is specifically visible in the photograph(s).',
    },
    roadCharacter: {
      type: Type.STRING,
      description: 'Qualitative road type and surrounding boundaries (e.g. narrow walled urban alley, wide multi-lane divided highway).',
    },
    surfaceCondition: {
      type: Type.STRING,
      description: 'Visible pavement/surface quality, lane markings, potholes, gravel, mud, or standing water.',
    },
    turningAndVisibility: {
      type: Type.STRING,
      description: 'Visible curves, straight sightlines, blind corners, junctions, or visibility limits.',
    },
    confidence: {
      type: Type.STRING,
      enum: ['low', 'medium', 'high'],
      description: 'Visual confidence based on lighting, angle, and clarity of the photographs.',
    },
    hazards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: [
              'narrow_passage',
              'road_damage',
              'obstacles',
              'parked_vehicles',
              'sharp_turn',
              'visible_restriction',
              'overhead_wires',
              'surface_water',
            ],
          },
          title: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['low', 'moderate', 'high'] },
          evidence: { type: Type.STRING },
          temporaryFactor: { type: Type.BOOLEAN },
        },
        required: ['category', 'title', 'severity', 'evidence', 'temporaryFactor'],
      },
    },
    vehicleAssessments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          vehicle: {
            type: Type.STRING,
            enum: ['bike', 'auto', 'car', 'bus', 'truck', 'ambulance'],
          },
          status: {
            type: Type.STRING,
            enum: ['green', 'amber', 'red'],
          },
          reason: { type: Type.STRING },
          driverWarning: { type: Type.STRING },
        },
        required: ['vehicle', 'status', 'reason', 'driverWarning'],
      },
    },
    ambulanceSafetyNotice: {
      type: Type.STRING,
      description: 'Explicit caution stating photographs alone cannot guarantee ambulance route safety.',
    },
    limitationsNote: {
      type: Type.STRING,
      description: 'Reminder that no exact measurements, GPS coordinates, or live legal checks are inferred.',
    },
  },
  required: [
    'isRoadImage',
    'sceneSummary',
    'roadCharacter',
    'surfaceCondition',
    'turningAndVisibility',
    'confidence',
    'hazards',
    'vehicleAssessments',
    'ambulanceSafetyNotice',
    'limitationsNote',
  ],
};

export class RoadAnalysisError extends Error {
  public readonly statusCode: number;
  public readonly payload: ApiErrorPayload;

  constructor(statusCode: number, payload: ApiErrorPayload) {
    super(payload.error);
    this.name = 'RoadAnalysisError';
    this.statusCode = statusCode;
    this.payload = payload;
  }
}

/**
 * Extracts a brief, secret-free diagnostic summary from an upstream SDK error for server logs.
 */
function summarizeUpstreamError(error: unknown): { status?: number; summary: string } {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const scrubbed = rawMessage
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED_IMAGE]')
    .slice(0, 220);

  return { status: Number.isFinite(status) ? status : undefined, summary: scrubbed };
}

/**
 * Maps raw Gemini SDK errors into structured, actionable API errors without exposing
 * internal stack traces or secrets.
 */
function classifyGeminiError(error: unknown, modelName: string): RoadAnalysisError {
  const { status, summary } = summarizeUpstreamError(error);

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|429/i.test(summary)) {
    return new RoadAnalysisError(429, {
      error: 'Gemini API quota limit was reached for this request.',
      code: 'QUOTA_EXHAUSTED',
      retryable: true,
      guidance:
        'Wait a moment and try again, or check your API key tier and quota in Settings > Secrets.',
    });
  }

  if (status === 403 || status === 401 || /PERMISSION_DENIED|API_KEY_INVALID|invalid api key/i.test(summary)) {
    return new RoadAnalysisError(403, {
      error: 'Gemini API authentication failed.',
      code: 'PERMISSION_DENIED',
      retryable: false,
      guidance: 'Verify that a valid GEMINI_API_KEY is configured in Settings > Secrets.',
    });
  }

  if (status === 404 || /NOT_FOUND|model.*not found|is not found/i.test(summary)) {
    return new RoadAnalysisError(404, {
      error: `Configured Gemini model "${modelName}" was not found.`,
      code: 'MODEL_NOT_FOUND',
      retryable: false,
      guidance: 'Update GEMINI_MODEL in server configuration to a supported image-capable model such as gemini-4-hydrogen or gemini-3.1-flash-lite.',
    });
  }

  if (status === 400 || /INVALID_ARGUMENT/i.test(summary)) {
    return new RoadAnalysisError(400, {
      error: 'The road analysis request was rejected by the Gemini API.',
      code: 'INVALID_INPUT',
      retryable: false,
      guidance: 'Check the configured GEMINI_MODEL value and try again with a standard JPEG, PNG, or WebP photograph.',
    });
  }

  return new RoadAnalysisError(502, {
    error: 'Road image analysis could not be completed due to an upstream model error.',
    code: 'UPSTREAM_ERROR',
    retryable: true,
    guidance: 'Please retry your scan in a few seconds.',
  });
}

/**
 * Delays execution for exponential backoff retries.
 */
function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Instantiates the server-side Gemini client with required telemetry User-Agent header.
 */
function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new RoadAnalysisError(503, {
      error: 'Server-side GEMINI_API_KEY is not configured.',
      code: 'MISSING_API_KEY',
      retryable: false,
      guidance: 'Configure GEMINI_API_KEY in Settings > Secrets to enable live road scanning.',
    });
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Analyses either a single independent photograph or an explicitly combined multi-angle
 * set of road photographs using the configured server-side Gemini model, returning a
 * strictly validated RoadScanResult.
 */
export async function analyzeRoadImagesWithGemini(params: {
  images: readonly ParsedImageBinary[];
  analysisMode: ScanAnalysisMode;
  roadLabel?: string;
  areaContext?: string;
}): Promise<{ result: RoadScanResult; modelName: string; promptVersion: string }> {
  const modelName = resolveGeminiModelName();
  const promptVersion = APP_CONFIG.gemini.promptVersion;
  const startedAt = Date.now();

  if (params.images.length === 0) {
    throw new RoadAnalysisError(400, {
      error: 'At least one validated image is required for road analysis.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
  }

  logInfo('analyzeRoadImagesWithGemini', 'Starting multimodal road scan', {
    modelName,
    promptVersion,
    analysisMode: params.analysisMode,
    imageCount: params.images.length,
    imageManifest: params.images.map((img) => ({
      label: img.label,
      mimeType: img.mimeType,
      byteLength: img.byteLength,
      sha256Prefix: img.imageSha256.slice(0, 16),
    })),
    hasRoadLabel: Boolean(params.roadLabel),
    hasAreaContext: Boolean(params.areaContext),
  });

  const ai = createGeminiClient();

  const imageParts = params.images.map((img) => ({
    inlineData: {
      mimeType: img.mimeType,
      data: img.base64Data,
    },
  }));

  const modeDirective =
    params.analysisMode === 'combined' && params.images.length > 1
      ? `Analyze the provided ${params.images.length} photographs together as multiple angles of the SAME road segment, synthesizing observations across all supplied views.`
      : 'Analyze ONLY this single uploaded photograph independently. Ground every observation, road character description, surface note, hazard, and vehicle classification strictly in what is visible inside this specific image.';

  const contextLines = [
    modeDirective,
    params.roadLabel ? `User-supplied road label (unverified): ${params.roadLabel}` : null,
    params.areaContext ? `User-supplied area context (unverified): ${params.areaContext}` : null,
    'Step 1: Decide whether this photograph genuinely shows a drivable road, street, lane, highway, bridge, or path. If it does NOT (e.g., indoor room, coffee cup, food, person, pet, document, screenshot), set isRoadImage=false, explain specifically what is in the image in rejectionReason and sceneSummary, and return empty hazards and vehicleAssessments arrays.',
    'Step 2: If it IS a road, accurately describe the specific road seen (e.g., tight residential alley vs. wide multi-lane highway vs. damaged rural road), identify any visible narrow passages, road damage, obstacles, parked vehicles, sharp turns, overhead wires, or visible signs/restrictions, and independently classify Bike, Auto-rickshaw, Car, Bus, Truck, and Ambulance as green, amber, or red.',
    'Never fabricate exact numeric road dimensions, legal restrictions not visibly signed, or GPS coordinates. Never guarantee ambulance safety from photographs alone.',
  ]
    .filter(Boolean)
    .join('\n');

  let lastError: unknown;

  for (let attempt = 0; attempt <= APP_CONFIG.gemini.maxRetries; attempt += 1) {
    try {
      const response: GenerateContentResponse = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [...imageParts, { text: contextLines }],
        },
        config: {
          systemInstruction: ROAD_ANALYSIS_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: ROAD_SCAN_RESPONSE_SCHEMA,
          ...(modelName.startsWith('gemini-4-')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const responseText = response.text;
      if (!responseText || responseText.trim().length === 0) {
        throw new RoadAnalysisError(502, {
          error: 'The AI model returned an empty analysis response.',
          code: 'SCHEMA_VALIDATION_FAILED',
          retryable: true,
          guidance: 'Try again with a clearer road photograph.',
        });
      }

      const validatedResult = parseAndValidateGeminiRoadResponse(responseText, params.images.length);
      logInfo('analyzeRoadImagesWithGemini', 'Multimodal road scan succeeded', {
        modelName,
        promptVersion,
        analysisMode: params.analysisMode,
        sha256Prefixes: params.images.map((img) => img.imageSha256.slice(0, 16)),
        durationMs: Date.now() - startedAt,
        isRoadImage: validatedResult.isRoadImage,
        hazardCount: validatedResult.hazards.length,
        confidence: validatedResult.confidence,
      });

      return { result: validatedResult, modelName, promptVersion };
    } catch (error) {
      lastError = error;

      if (error instanceof RoadAnalysisError && !error.payload.retryable) {
        logError('analyzeRoadImagesWithGemini', 'Non-retryable road analysis error', {
          modelName,
          promptVersion,
          code: error.payload.code,
          statusCode: error.statusCode,
        });
        throw error;
      }

      const upstreamDiag = summarizeUpstreamError(error);
      const classified =
        error instanceof RoadAnalysisError ? error : classifyGeminiError(error, modelName);
      const isLastAttempt = attempt === APP_CONFIG.gemini.maxRetries;

      if (!classified.payload.retryable || isLastAttempt) {
        logError('analyzeRoadImagesWithGemini', 'Road analysis failed after retries', {
          modelName,
          attempts: attempt + 1,
          code: classified.payload.code,
          statusCode: classified.statusCode,
          upstreamStatus: upstreamDiag.status,
          upstreamSummary: upstreamDiag.summary,
        });
        throw classified;
      }

      const delayMs = APP_CONFIG.gemini.baseRetryDelayMs * Math.pow(2, attempt);
      logWarn('analyzeRoadImagesWithGemini', 'Transient error, retrying road analysis', {
        modelName,
        attempt: attempt + 1,
        delayMs,
        code: classified.payload.code,
        upstreamStatus: upstreamDiag.status,
        upstreamSummary: upstreamDiag.summary,
      });
      await waitMs(delayMs);
    }
  }

  throw classifyGeminiError(lastError, modelName);
}
