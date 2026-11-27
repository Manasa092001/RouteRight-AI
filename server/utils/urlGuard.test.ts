/**
 * Purpose: Unit tests for SSRF protection and deterministic image content hashing.
 * Use cases: Verifies loopback/metadata/private IP blocking and cache hash stability.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, validatePublicImageUrl } from './urlGuard';
import { computeScanContentHash, extractBase64FromDataUrl } from './imageHash';

test('blocks loopback, private, and cloud metadata addresses', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.2'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.throws(() => validatePublicImageUrl('http://127.0.0.1:3000/img.jpg'));
  assert.throws(() => validatePublicImageUrl('http://localhost/road.png'));
  assert.throws(() => validatePublicImageUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => validatePublicImageUrl('file:///etc/passwd'));
  assert.throws(() => validatePublicImageUrl('javascript:alert(1)'));

  const valid = validatePublicImageUrl('https://example.org/roads/lane.jpg');
  assert.equal(valid.hostname, 'example.org');
});

test('computes identical cache hash for same image data regardless of filename', () => {
  const sampleJpegBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    Buffer.from('jpeg-payload-for-hash-test'),
  ]);
  const sampleBase64 = sampleJpegBytes.toString('base64');
  const binA = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${sampleBase64}`,
      mimeType: 'image/jpeg',
      label: 'photo-a.jpg',
      source: 'upload',
    },
    1024 * 1024,
  );
  const binB = extractBase64FromDataUrl(
    {
      dataUrl: `data:image/jpeg;base64,${sampleBase64}`,
      mimeType: 'image/jpeg',
      label: 'renamed-photo.jpg',
      source: 'camera',
    },
    1024 * 1024,
  );

  const hash1 = computeScanContentHash([binA], 'gemini-3.1-flash-lite', 'road-scan-v2.0', 'independent');
  const hash2 = computeScanContentHash([binB], 'gemini-3.1-flash-lite', 'road-scan-v2.0', 'independent');
  const hashDifferentModel = computeScanContentHash([binA], 'gemini-4-neon', 'road-scan-v2.0', 'independent');
  const hashDifferentPrompt = computeScanContentHash([binA], 'gemini-3.1-flash-lite', 'road-scan-v2.1', 'independent');

  assert.equal(hash1, hash2);
  assert.notEqual(hash1, hashDifferentModel);
  assert.notEqual(hash1, hashDifferentPrompt);
});
