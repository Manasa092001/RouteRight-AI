import assert from 'node:assert/strict';
import test from 'node:test';
import type { RoadScanResult } from '../../shared/roadTypes';
import type { ParsedImageBinary } from '../utils/imageHash';
import {
  parseDecisionsResponse,
  reconcileDecisionsWithReasoning,
  screenRoadImagesWithDecisions,
  type DecisionsClientLike,
} from './geminiDecisionsService';

const SAMPLE_BINARY: ParsedImageBinary = {
  label: 'test-road.jpg',
  mimeType: 'image/jpeg',
  base64Data: Buffer.from('fake-jpeg-bytes').toString('base64'),
  byteLength: 15,
  imageSha256: 'abc123def4567890abc123def4567890abc123def4567890abc123def4567890',
};

test('parses real API-returned confidence scores and escalates low-confidence road signals', () => {
  const parsed = parseDecisionsResponse({
    modelName: 'gemini-decision-1',
    latencyMs: 420,
    response: {
      answers: {
        is_road_image: { type: 'noul', noul: 0.72, confidence: 0.72 },
        has_visible_obstacles: { type: 'noul', noul: 0.91, confidence: 0.91 },
        is_narrow_passage: { type: 'noul', noul: 0.88, confidence: 0.88 },
        road_condition: {
          type: 'choice',
          choice: 'moderate',
          confidence: 0.61,
          probabilities: { moderate: 0.61, poor: 0.29, good: 0.1 },
        },
        visual_uncertainty: {
          type: 'choice',
          choice: 'high',
          confidence: 0.64,
          probabilities: { high: 0.64, moderate: 0.26, low: 0.1 },
        },
      },
      usage: {
        total_input_tokens: 1400,
        total_output_tokens: 0,
      },
    },
  });

  assert.equal(parsed.status, 'completed');
  assert.equal(parsed.isRoadImage, true);
  assert.equal(parsed.isRoadConfidence, 0.72);
  assert.equal(parsed.outputTokens, 0);
  assert.equal(parsed.escalatedToReasoning, true);
  assert.equal(parsed.needsHumanVerification, true);
  assert.deepEqual(
    parsed.lowConfidenceSignals.sort(),
    ['road_condition', 'visual_uncertainty'],
  );
});

test('high-confidence non-road decision avoids unnecessary Neon escalation', () => {
  const parsed = parseDecisionsResponse({
    modelName: 'gemini-decision-1',
    latencyMs: 310,
    response: {
      answers: {
        is_road_image: { type: 'noul', noul: 0.04, confidence: 0.96 },
        has_visible_obstacles: { type: 'noul', noul: 0.12, confidence: 0.88 },
        is_narrow_passage: { type: 'noul', noul: 0.05, confidence: 0.95 },
        road_condition: {
          type: 'choice',
          choice: 'not_applicable',
          confidence: 0.95,
          probabilities: { not_applicable: 0.95, good: 0.05 },
        },
        visual_uncertainty: {
          type: 'choice',
          choice: 'low',
          confidence: 0.91,
          probabilities: { low: 0.91, moderate: 0.07, high: 0.02 },
        },
      },
      usage: { total_input_tokens: 1100, total_output_tokens: 0 },
    },
  });

  assert.equal(parsed.isRoadImage, false);
  assert.equal(parsed.isRoadConfidence, 0.96);
  assert.equal(parsed.escalatedToReasoning, false);
  assert.equal(parsed.needsHumanVerification, false);
});

test('preserves Gemini 4 Neon pipeline via clean fallback when Decisions API errors', async () => {
  const failingClient: DecisionsClientLike = {
    async create() {
      const err = new Error('404 Not Found');
      (err as Error & { status?: number }).status = 404;
      throw err;
    },
  };

  const result = await screenRoadImagesWithDecisions({
    images: [SAMPLE_BINARY],
    decisionsClient: failingClient,
    enabledOverride: true,
  });

  assert.equal(result.status, 'error');
  assert.equal(result.escalatedToReasoning, true);
  assert.ok(result.fallbackReason?.includes('404'));
  assert.equal(result.signals.length, 0);
});

test('reconcileDecisionsWithReasoning detects cross-model conflicts and flags human verification', () => {
  const decisions = parseDecisionsResponse({
    modelName: 'gemini-decision-1',
    latencyMs: 300,
    response: {
      answers: {
        is_road_image: { type: 'noul', noul: 0.94, confidence: 0.94 },
        has_visible_obstacles: { type: 'noul', noul: 0.92, confidence: 0.92 },
        is_narrow_passage: { type: 'noul', noul: 0.89, confidence: 0.89 },
        road_condition: {
          type: 'choice',
          choice: 'good',
          confidence: 0.85,
          probabilities: { good: 0.85, moderate: 0.15 },
        },
        visual_uncertainty: {
          type: 'choice',
          choice: 'low',
          confidence: 0.88,
          probabilities: { low: 0.88, moderate: 0.12 },
        },
      },
    },
  });

  const reasoningWithoutNarrowOrObstacles: RoadScanResult = {
    isRoadImage: true,
    rejectionReason: null,
    sceneSummary: 'Open paved road.',
    roadCharacter: 'Open two-lane street',
    surfaceCondition: 'Smooth asphalt',
    turningAndVisibility: 'Clear sightline',
    confidence: 'high',
    imageCountAnalyzed: 1,
    hazards: [],
    vehicleAssessments: [],
    ambulanceSafetyNotice: 'Verify live clearance.',
    limitationsNote: 'Photo only.',
  };

  const reconciled = reconcileDecisionsWithReasoning(decisions, reasoningWithoutNarrowOrObstacles);
  assert.equal(reconciled.conflictsWithReasoning.length, 2);
  assert.equal(reconciled.needsHumanVerification, true);
});
