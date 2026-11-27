/**
 * Purpose: Unit tests for binary image MIME verification, SHA-256 hashing, and
 * collision-free cache key generation across images, models, prompt versions, and modes.
 * Use cases: Run via `npx --yes tsx --test server/utils/imageHash.test.ts`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScanContentHash,
  computeSingleImageCacheKey,
  detectMimeTypeFromBuffer,
  extractBase64FromDataUrl,
} from './imageHash';

const TINY_JPEG_A = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const TINY_JPEG_B = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x02]);
const TINY_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const TINY_WEBP = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');

test('detects true JPEG, PNG, and WebP magic bytes and rejects non-image buffers', () => {
  assert.equal(detectMimeTypeFromBuffer(TINY_JPEG_A), 'image/jpeg');
  assert.equal(detectMimeTypeFromBuffer(TINY_PNG), 'image/png');
  assert.equal(detectMimeTypeFromBuffer(TINY_WEBP), 'image/webp');
  assert.equal(detectMimeTypeFromBuffer(Buffer.from('not an image at all')), null);
});

test('extracts exact bytes, verified MIME type, and distinct SHA-256 digests for different images', () => {
  const parsedA = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${TINY_JPEG_A.toString('base64')}`,
      mimeType: 'image/jpeg',
      label: 'alley.jpg',
      source: 'upload',
    },
    1024 * 1024,
  );
  const parsedB = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${TINY_JPEG_B.toString('base64')}`,
      mimeType: 'image/jpeg',
      label: 'highway.jpg',
      source: 'upload',
    },
    1024 * 1024,
  );
  const parsedPng = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
      mimeType: 'image/png',
      label: 'road.png',
      source: 'upload',
    },
    1024 * 1024,
  );

  assert.equal(parsedA.mimeType, 'image/jpeg');
  assert.equal(parsedA.byteLength, TINY_JPEG_A.byteLength);
  assert.equal(parsedPng.mimeType, 'image/png');
  assert.notEqual(parsedA.imageSha256, parsedB.imageSha256);
  assert.notEqual(parsedA.imageSha256, parsedPng.imageSha256);
});

test('produces distinct cache keys across different images, models, prompt versions, and modes', () => {
  const imgA = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${TINY_JPEG_A.toString('base64')}`,
      mimeType: 'image/jpeg',
      label: 'alley.jpg',
      source: 'upload',
    },
    1024 * 1024,
  );
  const imgB = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${TINY_JPEG_B.toString('base64')}`,
      mimeType: 'image/jpeg',
      label: 'highway.jpg',
      source: 'upload',
    },
    1024 * 1024,
  );

  const keyA = computeSingleImageCacheKey(imgA, 'gemini-3.1-flash-lite', 'road-scan-v2.0');
  const keyB = computeSingleImageCacheKey(imgB, 'gemini-3.1-flash-lite', 'road-scan-v2.0');
  const keyADifferentModel = computeSingleImageCacheKey(imgA, 'gemini-4-hydrogen', 'road-scan-v2.0');
  const keyADifferentPrompt = computeSingleImageCacheKey(imgA, 'gemini-3.1-flash-lite', 'road-scan-v2.1');
  const keyACombined = computeScanContentHash([imgA], 'gemini-3.1-flash-lite', 'road-scan-v2.0', 'combined');
  const keyABCombined = computeScanContentHash([imgA, imgB], 'gemini-3.1-flash-lite', 'road-scan-v2.0', 'combined');

  assert.notEqual(keyA, keyB);
  assert.notEqual(keyA, keyADifferentModel);
  assert.notEqual(keyA, keyADifferentPrompt);
  assert.notEqual(keyA, keyACombined);
  assert.notEqual(keyA, keyABCombined);

  // Exact same image, model, prompt version, and mode should deterministically hit cache
  const keyARepeat = computeSingleImageCacheKey(imgA, 'gemini-3.1-flash-lite', 'road-scan-v2.0');
  assert.equal(keyA, keyARepeat);
});
