/**
 * Purpose: Server-side Gemini Decisions API (`gemini-decision-1`) multimodal road pre-screener.
 * Use cases: Evaluates road vs. non-road validation, visible obstacle detection, potential
 * narrow-passage identification, road surface condition, and visual uncertainty in a single
 * zero-output-token forward pass using calibrated API-returned confidence scores.
 * Gracefully falls back to the Gemini 4 Neon reasoning pipeline if Decisions API is unavailable.
 */

import { GoogleGenAI, type Decisions } from '@google/genai';
import {
  APP_CONFIG,
  isDecisionsApiEnabled,
  resolveDecisionModelName,
} from '../config/appConfig';
import type {
  DecisionSignal,
  DecisionsScreeningResult,
  RoadScanResult,
} from '../../shared/roadTypes';
import type { ParsedImageBinary } from '../utils/imageHash';
import { logInfo, logWarn } from '../utils/logger';

export interface DecisionsClientLike {
  create(
    params: Decisions.CreateDecisionRequest & { api_version?: string },
  ): Promise<Decisions.CreateDecisionResponse>;
}

const ROAD_SCREENING_QUESTIONS: Decisions.CreateDecisionRequest['questions'] = {
  is_road_image: {
    type: 'noul',
    instructions:
      'Does this photograph depict a real outdoor drivable road, street, lane, alley, highway, bridge, or path (and NOT an indoor room, cafe, food, document, portrait, or screenshot)?',
  },
  has_visible_obstacles: {
    type: 'noul',
    instructions:
      'Are there visible obstacles on or along the road (such as parked vehicles, pedestrians, construction barriers, debris, or poles affecting usable lane space)?',
  },
  is_narrow_passage: {
    type: 'noul',
    instructions:
      'Does the road appear to be a tight or narrow passage bounded by walls, buildings, or structures that may restrict larger four-wheeled vehicles like cars, buses, or trucks?',
  },
  road_condition: {
    type: 'choice',
    instructions: 'Classify the visible road surface condition from the photograph.',
    criteria: {
      good: 'Smooth paved asphalt or concrete surface in good condition',
      moderate: 'Noticeable wear, minor cracks, patches, uneven edges, or light debris',
      poor: 'Significant potholes, broken pavement, mud, standing water, or severe damage',
      unpaved: 'Dirt, gravel, or unpaved rural track',
      not_applicable: 'Photograph does not depict a road',
    },
  },
  visual_uncertainty: {
    type: 'choice',
    instructions:
      'Assess the visual uncertainty for judging vehicle accessibility from this photograph alone.',
    criteria: {
      low: 'Clear daylight, sharp image, unobstructed sightline along the road',
      moderate: 'Some shadows, partial occlusion by vehicles/objects, or limited view ahead',
      high: 'Blurry, dark, heavily occluded, ambiguous perspective, or critical details not visible',
    },
  },
};

function createDefaultDecisionsClient(): DecisionsClientLike | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }

  const ai = new GoogleGenAI({
    apiKey,
    apiVersion: APP_CONFIG.decisions.apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return ai.decisions;
}

function summarizeDecisionError(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
  const raw = error instanceof Error ? error.message : String(error);
  const scrubbed = raw
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/gi, '[REDACTED_IMAGE]')
    .slice(0, 180);

  return Number.isFinite(status) ? `HTTP ${status}: ${scrubbed}` : scrubbed;
}

/**
 * Parses a raw Decisions API response into calibrated signals without fabricating any
 * confidence values, and determines escalation / human-verification flags.
 */
export function parseDecisionsResponse(params: {
  response: Decisions.CreateDecisionResponse;
  modelName: string;
  latencyMs: number;
  lowConfidenceThreshold?: number;
  nonRoadRejectThreshold?: number;
}): DecisionsScreeningResult {
  const lowConfidenceThreshold =
    params.lowConfidenceThreshold ?? APP_CONFIG.decisions.lowConfidenceThreshold;
  const nonRoadRejectThreshold =
    params.nonRoadRejectThreshold ?? APP_CONFIG.decisions.nonRoadRejectThreshold;

  const answers = params.response.answers ?? {};
  const signals: DecisionSignal[] = [];
  const lowConfidenceSignals: string[] = [];

  for (const [questionId, answer] of Object.entries(answers)) {
    if (!answer) {
      continue;
    }

    if (answer.type === 'noul') {
      const probability = Number(answer.noul);
      const confidence = Number(answer.confidence);
      const lowConfidence = confidence < lowConfidenceThreshold;
      if (lowConfidence) {
        lowConfidenceSignals.push(questionId);
      }
      signals.push({
        questionId,
        type: 'noul',
        outcome: probability >= 0.5 ? 'yes' : 'no',
        probability,
        confidence,
        lowConfidence,
      });
    } else if (answer.type === 'choice') {
      const confidence = Number(answer.confidence);
      const lowConfidence = confidence < lowConfidenceThreshold;
      if (lowConfidence) {
        lowConfidenceSignals.push(questionId);
      }
      signals.push({
        questionId,
        type: 'choice',
        outcome: answer.choice,
        confidence,
        probabilities: answer.probabilities,
        lowConfidence,
      });
    }
  }

  const isRoadAnswer = answers.is_road_image;
  const obstaclesAnswer = answers.has_visible_obstacles;
  const narrowAnswer = answers.is_narrow_passage;
  const conditionAnswer = answers.road_condition;
  const uncertaintyAnswer = answers.visual_uncertainty;

  const isRoadProbability =
    isRoadAnswer?.type === 'noul' ? Number(isRoadAnswer.noul) : undefined;
  const isRoadConfidence =
    isRoadAnswer?.type === 'noul' ? Number(isRoadAnswer.confidence) : undefined;
  const isRoadImage =
    isRoadProbability !== undefined ? isRoadProbability >= 0.5 : undefined;

  const hasVisibleObstacles =
    obstaclesAnswer?.type === 'noul' ? Number(obstaclesAnswer.noul) >= 0.5 : undefined;
  const obstaclesConfidence =
    obstaclesAnswer?.type === 'noul' ? Number(obstaclesAnswer.confidence) : undefined;

  const isNarrowPassage =
    narrowAnswer?.type === 'noul' ? Number(narrowAnswer.noul) >= 0.5 : undefined;
  const narrowPassageConfidence =
    narrowAnswer?.type === 'noul' ? Number(narrowAnswer.confidence) : undefined;

  const roadCondition =
    conditionAnswer?.type === 'choice'
      ? (conditionAnswer.choice as DecisionsScreeningResult['roadCondition'])
      : undefined;
  const roadConditionConfidence =
    conditionAnswer?.type === 'choice' ? Number(conditionAnswer.confidence) : undefined;

  const visualUncertainty =
    uncertaintyAnswer?.type === 'choice'
      ? (uncertaintyAnswer.choice as DecisionsScreeningResult['visualUncertainty'])
      : undefined;
  const visualUncertaintyConfidence =
    uncertaintyAnswer?.type === 'choice' ? Number(uncertaintyAnswer.confidence) : undefined;

  const isConfidentNonRoad =
    isRoadImage === false &&
    isRoadConfidence !== undefined &&
    isRoadConfidence >= nonRoadRejectThreshold;

  const escalationReasons: string[] = [];
  if (!isConfidentNonRoad) {
    escalationReasons.push('Road photograph confirmed or uncertain — escalating to primary reasoning model for detailed six-vehicle assessment.');
  }
  if (lowConfidenceSignals.length > 0) {
    escalationReasons.push(
      `Low calibrated confidence (< ${Math.round(lowConfidenceThreshold * 100)}%) on: ${lowConfidenceSignals.join(', ')}.`,
    );
  }
  if (visualUncertainty === 'high') {
    escalationReasons.push('High visual uncertainty detected by Gemini Decisions API.');
  }

  const needsHumanVerification =
    !isConfidentNonRoad &&
    (visualUncertainty === 'high' ||
      lowConfidenceSignals.includes('is_road_image') ||
      lowConfidenceSignals.length >= 2);

  return {
    status: 'completed',
    modelName: params.modelName,
    latencyMs: params.latencyMs,
    inputTokens: params.response.usage?.total_input_tokens,
    outputTokens: params.response.usage?.total_output_tokens ?? 0,
    isRoadImage,
    isRoadProbability,
    isRoadConfidence,
    hasVisibleObstacles,
    obstaclesConfidence,
    isNarrowPassage,
    narrowPassageConfidence,
    roadCondition,
    roadConditionConfidence,
    visualUncertainty,
    visualUncertaintyConfidence,
    signals,
    lowConfidenceSignals,
    conflictsWithReasoning: [],
    escalatedToReasoning: !isConfidentNonRoad,
    escalationReasons,
    needsHumanVerification,
  };
}

/**
 * Runs structured multimodal pre-screening with `gemini-decision-1` via the official
 * Gemini Decisions API (`v1beta`). If unavailable or disabled, returns a clean fallback
 * descriptor so the Gemini 4 Neon reasoning pipeline proceeds uninterrupted.
 */
export async function screenRoadImagesWithDecisions(params: {
  images: readonly ParsedImageBinary[];
  decisionsClient?: DecisionsClientLike | null;
  enabledOverride?: boolean;
}): Promise<DecisionsScreeningResult> {
  const modelName = resolveDecisionModelName();
  const startedAt = Date.now();
  const enabled = params.enabledOverride ?? isDecisionsApiEnabled();

  if (!enabled) {
    return {
      status: 'unavailable',
      modelName,
      latencyMs: 0,
      signals: [],
      lowConfidenceSignals: [],
      conflictsWithReasoning: [],
      escalatedToReasoning: true,
      escalationReasons: ['Gemini Decisions API pre-screening is disabled by configuration; routing directly to Gemini 4 Neon.'],
      needsHumanVerification: false,
      fallbackReason: 'Disabled via GEMINI_DECISIONS_ENABLED=false',
    };
  }

  const client =
    params.decisionsClient !== undefined ? params.decisionsClient : createDefaultDecisionsClient();

  if (!client) {
    return {
      status: 'unavailable',
      modelName,
      latencyMs: Date.now() - startedAt,
      signals: [],
      lowConfidenceSignals: [],
      conflictsWithReasoning: [],
      escalatedToReasoning: true,
      escalationReasons: ['Decisions API client unavailable (missing API key); escalating to primary reasoning model.'],
      needsHumanVerification: false,
      fallbackReason: 'GEMINI_API_KEY not configured for Decisions API',
    };
  }

  try {
    const input: Decisions.DecisionInputContent[] = params.images.map((img) => ({
      type: 'image',
      data: img.base64Data,
      mime_type: img.mimeType,
    }));

    const response = await client.create({
      model: modelName,
      input,
      questions: ROAD_SCREENING_QUESTIONS,
      api_version: APP_CONFIG.decisions.apiVersion,
    });

    const parsed = parseDecisionsResponse({
      response,
      modelName,
      latencyMs: Date.now() - startedAt,
    });

    logInfo('screenRoadImagesWithDecisions', 'Gemini Decisions API pre-screening completed', {
      modelName,
      latencyMs: parsed.latencyMs,
      isRoadImage: parsed.isRoadImage,
      isRoadConfidence: parsed.isRoadConfidence,
      isNarrowPassage: parsed.isNarrowPassage,
      roadCondition: parsed.roadCondition,
      visualUncertainty: parsed.visualUncertainty,
      lowConfidenceSignals: parsed.lowConfidenceSignals,
      escalatedToReasoning: parsed.escalatedToReasoning,
      outputTokens: parsed.outputTokens,
    });

    return parsed;
  } catch (error) {
    const reason = summarizeDecisionError(error);
    logWarn('screenRoadImagesWithDecisions', 'Decisions API unavailable; preserving Gemini 4 Neon pipeline', {
      modelName,
      latencyMs: Date.now() - startedAt,
      reason,
    });

    return {
      status: 'error',
      modelName,
      latencyMs: Date.now() - startedAt,
      signals: [],
      lowConfidenceSignals: [],
      conflictsWithReasoning: [],
      escalatedToReasoning: true,
      escalationReasons: [
        'Gemini Decisions API could not be reached; automatically preserved Gemini 4 Neon reasoning pipeline.',
      ],
      needsHumanVerification: false,
      fallbackReason: reason,
    };
  }
}

/**
 * Cross-checks calibrated Decisions API signals against the Gemini 4 Neon reasoning result.
 * Any disagreement is recorded transparently and flags the observation for human verification.
 */
export function reconcileDecisionsWithReasoning(
  decisions: DecisionsScreeningResult,
  reasoningResult: RoadScanResult,
): DecisionsScreeningResult {
  if (decisions.status !== 'completed') {
    return decisions;
  }

  const conflicts: string[] = [];

  if (
    decisions.isRoadImage !== undefined &&
    decisions.isRoadImage !== reasoningResult.isRoadImage
  ) {
    conflicts.push(
      `Road validation conflict: ${decisions.modelName} predicted ${decisions.isRoadImage ? 'road' : 'non-road'} (${Math.round((decisions.isRoadConfidence ?? 0) * 100)}% confidence), while primary reasoning predicted ${reasoningResult.isRoadImage ? 'road' : 'non-road'}.`,
    );
  }

  if (reasoningResult.isRoadImage) {
    const reasoningHasNarrow = reasoningResult.hazards.some(
      (h) => h.category === 'narrow_passage',
    );
    if (
      decisions.isNarrowPassage === true &&
      (decisions.narrowPassageConfidence ?? 0) >= 0.8 &&
      !reasoningHasNarrow
    ) {
      conflicts.push(
        `Narrow-passage signal conflict: ${decisions.modelName} flagged a narrow passage (${Math.round((decisions.narrowPassageConfidence ?? 0) * 100)}% confidence), but primary reasoning did not list a narrow_passage hazard.`,
      );
    }

    const reasoningHasObstacles = reasoningResult.hazards.some(
      (h) => h.category === 'obstacles' || h.category === 'parked_vehicles',
    );
    if (
      decisions.hasVisibleObstacles === true &&
      (decisions.obstaclesConfidence ?? 0) >= 0.85 &&
      !reasoningHasObstacles
    ) {
      conflicts.push(
        `Obstacle detection conflict: ${decisions.modelName} detected visible obstacles (${Math.round((decisions.obstaclesConfidence ?? 0) * 100)}% confidence), while primary reasoning reported no obstacle/parked-vehicle hazards.`,
      );
    }
  }

  const needsHumanVerification =
    decisions.needsHumanVerification ||
    conflicts.length > 0 ||
    reasoningResult.confidence === 'low';

  return {
    ...decisions,
    conflictsWithReasoning: conflicts,
    needsHumanVerification,
  };
}
