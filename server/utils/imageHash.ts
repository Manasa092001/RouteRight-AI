/**
 * Purpose: Binary image decoding, magic-byte MIME verification, and deterministic
 * SHA-256 cache key computation for road photographs.
 * Use cases: Ensures every Gemini road scan sends verified image bytes and the true
 * image MIME type, and keys the analysis cache by unique image SHA-256 hash + model ID
 * + prompt version + analysis mode so distinct photographs can never collide in cache.
 */

import crypto from 'node:crypto';
import type { AnalyzeRoadRequestImage, ScanAnalysisMode } from '../../shared/roadTypes';

export type SupportedImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ParsedImageBinary {
  label: string;
  mimeType: SupportedImageMimeType;
  base64Data: string;
  byteLength: number;
  imageSha256: string;
}

/**
 * Detects the true image MIME type from raw binary magic bytes for JPEG, PNG, and WebP.
 * Returns null if the decoded buffer does not start with a recognized image signature.
 */
export function detectMimeTypeFromBuffer(buffer: Buffer): SupportedImageMimeType | null {
  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Extracts raw binary image data from a client data URL, verifies decoded byte size and
 * magic-byte MIME signature, and computes the exact SHA-256 digest of the image bytes.
 */
export function extractBase64FromDataUrl(
  image: AnalyzeRoadRequestImage,
  maxBytes: number,
): ParsedImageBinary {
  const prefixMatch = image.dataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i,
  );
  if (!prefixMatch) {
    throw new Error(
      `Invalid image encoding for "${image.label}". Expected JPEG, PNG, or WebP data URL.`,
    );
  }

  const declaredDataUrlMime = prefixMatch[1].toLowerCase() as SupportedImageMimeType;
  const cleanedBase64 = prefixMatch[2].replace(/\s+/g, '');
  const decodedBuffer = Buffer.from(cleanedBase64, 'base64');

  if (decodedBuffer.byteLength === 0 || decodedBuffer.byteLength > maxBytes) {
    throw new Error(
      `Image "${image.label}" is empty or exceeds the allowed size limit (${Math.round(maxBytes / (1024 * 1024))} MB).`,
    );
  }

  const detectedMime = detectMimeTypeFromBuffer(decodedBuffer);
  if (!detectedMime) {
    throw new Error(
      `Image "${image.label}" does not contain valid JPEG, PNG, or WebP binary image data.`,
    );
  }

  // Always prefer the verified binary MIME signature so Gemini receives the exact format.
  const verifiedMimeType = detectedMime || declaredDataUrlMime;
  const imageSha256 = crypto.createHash('sha256').update(decodedBuffer).digest('hex');

  return {
    label: image.label,
    mimeType: verifiedMimeType,
    base64Data: decodedBuffer.toString('base64'),
    byteLength: decodedBuffer.byteLength,
    imageSha256,
  };
}

/**
 * Computes a deterministic cache key for an independent single-photograph analysis
 * combining the image's raw binary SHA-256 digest, MIME type, Gemini model ID, and prompt version.
 */
export function computeSingleImageCacheKey(
  binary: ParsedImageBinary,
  modelName: string,
  promptVersion: string,
): string {
  return crypto
    .createHash('sha256')
    .update(
      `mode:independent|model:${modelName}|prompt:${promptVersion}|mime:${binary.mimeType}|sha256:${binary.imageSha256}`,
    )
    .digest('hex');
}

/**
 * Computes a deterministic SHA-256 cache key across one or more road images, the analysis mode,
 * configured Gemini model ID, and prompt version.
 */
export function computeScanContentHash(
  binaries: readonly ParsedImageBinary[],
  modelName: string,
  promptVersion: string,
  analysisMode: ScanAnalysisMode = 'combined',
): string {
  if (analysisMode === 'independent' && binaries.length === 1) {
    return computeSingleImageCacheKey(binaries[0], modelName, promptVersion);
  }

  const hash = crypto.createHash('sha256');
  hash.update(
    `mode:${analysisMode}|model:${modelName}|prompt:${promptVersion}|count:${binaries.length}|`,
  );

  const individualParts = binaries
    .map((item) => `${item.mimeType}:${item.imageSha256}`)
    .sort();

  for (const part of individualParts) {
    hash.update(part);
    hash.update('|');
  }
  return hash.digest('hex');
}
