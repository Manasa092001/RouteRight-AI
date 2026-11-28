/**
 * Purpose: Server-side Gemini multimodal road photograph analyzer for RouteRight AI.
 * Use cases: Sends one or multiple previously unseen road photographs to the configured
 * image-capable Gemini model with structured JSON schema enforcement, validates the
 * response against RouteRight AI safety invariants, and handles retries & quota errors.
 */

import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';
import { APP_CONFIG, resolveGeminiModelName } from '../config/appConfig';
import type {
  AiDecisionTrace,
  ApiErrorPayload,
  DecisionTraceStage,
  RoadScanResult,
  ScanAnalysisMode,
} from '../../shared/roadTypes';
import {
  MANDATORY_AMBULANCE_NOTICE,
  MANDATORY_LIMITATIONS_NOTE,
  parseAndValidateGeminiRoadResponse,
} from '../../shared/roadValidation';
import type { ParsedImageBinary } from '../utils/imageHash';
import { logError, logInfo, logWarn } from '../utils/logger';
import {
  reconcileDecisionsWithReasoning,
  screenRoadImagesWithDecisions,
  type DecisionsClientLike,
} from './geminiDecisionsService';

const ROAD_ANALYSIS_SYSTEM_INSTRUCTION = `You are RouteRight AI, a cautious, evidence-based multimodal road accessibility analyst.
Your task is to examine the user-provided photograph(s) and determine whether they depict a drivable road, street, lane, alley, highway, bridge, or path, and if so, evaluate practical vehicle accessibility for these six EXPLICITLY DEFINED motorized vehicle categories:
1. bike — Motorcycle / Scooter: Motorized two-wheelers (motorcycles and motor scooters), NEVER bicycles or pedal cyclists.
2. auto — Auto-rickshaw: Motorized three-wheel passenger vehicle.
3. car — Car / SUV: Passenger car or SUV.
4. bus — Bus: Passenger bus.
5. truck — Truck: Commercial goods vehicle.
6. ambulance — Ambulance: Emergency medical vehicle.

STRICT SAFETY, LEGAL, AND EVIDENCE RULES:
1. GROUNDED VISUAL EVIDENCE ONLY: Base every observation strictly on what is visibly present in the supplied photograph(s) — road width character, lane markings, barriers, walls, pavement condition, traffic, parked vehicles, vegetation, signs, and visibility. Never give generic boilerplate answers.
2. NON-ROAD REJECTION: If the photograph does NOT depict a road, street, lane, highway, track, intersection, or drivable passage (e.g., indoor rooms, food, coffee cups, portraits, documents, pets, screenshots, random objects), set "isRoadImage": false, explain clearly in "rejectionReason" what is visible instead, and return empty arrays for "hazards" and "vehicleAssessments".
3. SEPARATE THREE ASSESSMENT DIMENSIONS FOR EVERY VEHICLE:
   - physicalAccessibility: Physical width, turning clearance, surface passability, and overhead clearance.
   - legalAccessibility: ONLY based on visibly legible road signs or markings in the photo. NEVER assume highway restrictions or vehicle bans without verified visible signage. When no restriction sign is visible, set legalAccessibility.status to "amber" (Needs Verification) and state that no restriction sign is visible in the frame.
   - operationalSafety: Sightlines, blind curves, pedestrian density, traffic conflict, surface grip, and emergency maneuverability.
4. MOTORCYCLE/SCOOTER DISTINCTION: "bike" strictly means motorized motorcycles and scooters — NOT bicycles. Never apply bicycle highway prohibitions or cycling-lane assumptions to motorcycles/scooters.
5. NEVER FABRICATE MEASUREMENTS OR COORDINATES: Never invent exact lane widths in meters/feet, weight limits, speed limits, or GPS coordinates unless a physical road sign in the photograph explicitly shows a legible value. Mark unknown details in "missingInformation" and "verificationRequirements".
6. DO NOT OVER-REJECT TEMPORARY OR OVERHEAD FACTORS: Do NOT mark vehicles "red" (likely unsuitable) solely because overhead wires, trees, or parked vehicles are visible. Treat parked vehicles as temporary width reductions ("amber" when tight) and overhead wires/trees as height verification considerations primarily for tall buses/trucks unless visibly blocking the lane.
7. AMBULANCE SAFETY RULE: NEVER guarantee ambulance route safety from photographs alone. Even on wide highways, include a reminder to verify live clearance, traffic, and ahead turns. If there are tight clearances, blind turns, major road damage, or active blockages, classify ambulance as "amber" or "red".
8. EXPLAINABLE AI PER VEHICLE: For every vehicle, provide concise arrays for supportingEvidence, relevantHazards, missingInformation, and verificationRequirements, plus a concise reason and simple driverWarning.`;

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
          dimensions: {
            type: Type.OBJECT,
            properties: {
              physicalAccessibility: {
                type: Type.OBJECT,
                properties: {
                  status: { type: Type.STRING, enum: ['green', 'amber', 'red'] },
                  summary: { type: Type.STRING },
                },
                required: ['status', 'summary'],
              },
              legalAccessibility: {
                type: Type.OBJECT,
                properties: {
                  status: { type: Type.STRING, enum: ['green', 'amber', 'red'] },
                  summary: { type: Type.STRING },
                },
                required: ['status', 'summary'],
              },
              operationalSafety: {
                type: Type.OBJECT,
                properties: {
                  status: { type: Type.STRING, enum: ['green', 'amber', 'red'] },
                  summary: { type: Type.STRING },
                },
                required: ['status', 'summary'],
              },
            },
            required: ['physicalAccessibility', 'legalAccessibility', 'operationalSafety'],
          },
          supportingEvidence: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          relevantHazards: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          missingInformation: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          verificationRequirements: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'vehicle',
          'status',
          'reason',
          'driverWarning',
          'dimensions',
          'supportingEvidence',
          'relevantHazards',
          'missingInformation',
          'verificationRequirements',
        ],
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
  decisionsClient?: DecisionsClientLike | null;
}): Promise<{ result: RoadScanResult; modelName: string; modelsUsed: string[]; promptVersion: string }> {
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

  logInfo('analyzeRoadImagesWithGemini', 'Starting Phase 2 multimodal road scan', {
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

  // Stage 1: Gemini Decisions API (gemini-decision-1) structured pre-screening
  const decisionsResult = await screenRoadImagesWithDecisions({
    images: params.images,
    decisionsClient: params.decisionsClient,
  });

  const traceStages: DecisionTraceStage[] = [];
  const modelsUsed: string[] = [];
  const evidenceSources = params.images.map(
    (img) => `${img.label} (${img.mimeType}, ${Math.round(img.byteLength / 1024)} KB, sha256:${img.imageSha256.slice(0, 10)})`,
  );

  if (decisionsResult.status === 'completed') {
    modelsUsed.push(decisionsResult.modelName);
    traceStages.push({
      stage: 'Structured Pre-Screening (Decisions API)',
      model: decisionsResult.modelName,
      status: decisionsResult.escalatedToReasoning ? 'escalated' : 'completed',
      durationMs: decisionsResult.latencyMs,
      summary: `Evaluated ${decisionsResult.signals.length} structured signals (is_road=${decisionsResult.isRoadImage}, narrow=${decisionsResult.isNarrowPassage}, obstacles=${decisionsResult.hasVisibleObstacles}, condition=${decisionsResult.roadCondition ?? 'unknown'}, uncertainty=${decisionsResult.visualUncertainty ?? 'unknown'}).`,
      confidence: decisionsResult.isRoadConfidence,
    });
  } else {
    traceStages.push({
      stage: 'Structured Pre-Screening (Decisions API)',
      model: decisionsResult.modelName,
      status: 'fallback',
      durationMs: decisionsResult.latencyMs,
      summary: decisionsResult.fallbackReason
        ? `Decisions API unavailable (${decisionsResult.fallbackReason}); preserved primary ${modelName} reasoning pipeline.`
        : `Decisions API skipped; preserved primary ${modelName} reasoning pipeline.`,
    });
  }

  // Fast-path non-road rejection when Gemini Decisions API has high calibrated confidence (>= 85%)
  if (
    decisionsResult.status === 'completed' &&
    !decisionsResult.escalatedToReasoning &&
    decisionsResult.isRoadImage === false
  ) {
    const confidencePct = Math.round((decisionsResult.isRoadConfidence ?? 0) * 100);
    traceStages.push({
      stage: 'Deep Multimodal Reasoning',
      model: modelName,
      status: 'skipped',
      durationMs: 0,
      summary: `Skipped ${modelName} reasoning call because ${decisionsResult.modelName} rejected non-road image with ${confidencePct}% calibrated confidence.`,
    });

    const decisionTrace: AiDecisionTrace = {
      modelsUsed,
      stages: traceStages,
      evidenceSources,
      assessmentReasons: [
        `${decisionsResult.modelName} classified is_road_image=false with ${confidencePct}% calibrated confidence (P(road)=${((decisionsResult.isRoadProbability ?? 0) * 100).toFixed(1)}%).`,
      ],
      escalationNotes: decisionsResult.escalationReasons,
      decisionsSummary: decisionsResult,
    };

    const nonRoadResult: RoadScanResult = {
      isRoadImage: false,
      rejectionReason: `Confirmed non-road photograph by ${decisionsResult.modelName} (${confidencePct}% calibrated confidence). Upload a clear exterior photograph of a road, street, lane, bridge, or highway.`,
      sceneSummary: `Pre-screened as a non-road scene by ${decisionsResult.modelName} (${confidencePct}% confidence); no vehicle ratings were generated.`,
      roadCharacter: 'Unrelated non-road scene',
      surfaceCondition: 'Not applicable',
      turningAndVisibility: 'Not applicable',
      confidence: 'high',
      imageCountAnalyzed: params.images.length,
      hazards: [],
      vehicleAssessments: [],
      ambulanceSafetyNotice: MANDATORY_AMBULANCE_NOTICE,
      limitationsNote: MANDATORY_LIMITATIONS_NOTE,
      decisionTrace,
    };

    return {
      result: nonRoadResult,
      modelName: decisionsResult.modelName,
      modelsUsed,
      promptVersion,
    };
  }

  // Stage 2: Primary Multimodal Reasoning (Gemini 4 Neon)
  const ai = createGeminiClient();
  modelsUsed.push(modelName);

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

  const decisionsContextLine =
    decisionsResult.status === 'completed'
      ? `Pre-screening signals from ${decisionsResult.modelName} (for cross-check only; verify directly from the pixels): is_road_image=${decisionsResult.isRoadImage} (conf=${decisionsResult.isRoadConfidence?.toFixed(2)}), has_visible_obstacles=${decisionsResult.hasVisibleObstacles} (conf=${decisionsResult.obstaclesConfidence?.toFixed(2)}), is_narrow_passage=${decisionsResult.isNarrowPassage} (conf=${decisionsResult.narrowPassageConfidence?.toFixed(2)}), road_condition=${decisionsResult.roadCondition} (conf=${decisionsResult.roadConditionConfidence?.toFixed(2)}), visual_uncertainty=${decisionsResult.visualUncertainty} (conf=${decisionsResult.visualUncertaintyConfidence?.toFixed(2)}).`
      : null;

  const contextLines = [
    modeDirective,
    params.roadLabel ? `User-supplied road label (unverified): ${params.roadLabel}` : null,
    params.areaContext ? `User-supplied area context (unverified): ${params.areaContext}` : null,
    decisionsContextLine,
    'Step 1: Decide whether this photograph genuinely shows a drivable road, street, lane, highway, bridge, or path. If it does NOT, set isRoadImage=false, explain what is visible in rejectionReason and sceneSummary, and return empty hazards and vehicleAssessments arrays.',
    'Step 2: If it IS a road, evaluate all 6 vehicles (bike=Motorcycle/Scooter motorized two-wheeler NOT bicycle, auto=Auto-rickshaw, car=Car/SUV, bus=Bus, truck=Truck, ambulance=Ambulance).',
    'Step 3: For each vehicle, separately assess physicalAccessibility, legalAccessibility (never assume highway bans without visible signs; mark Needs Verification / amber when unsigned), and operationalSafety, plus supportingEvidence, relevantHazards, missingInformation, and verificationRequirements.',
    'Do not reject vehicles solely because overhead wires, trees, or parked vehicles are visible. Never fabricate numeric measurements or GPS coordinates. Never guarantee ambulance safety from photographs alone.',
  ]
    .filter(Boolean)
    .join('\n');

  let lastError: unknown;
  const reasoningStartedAt = Date.now();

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
      const reasoningDurationMs = Date.now() - reasoningStartedAt;

      // Stage 3: Reconcile Decisions API signals with Gemini 4 Neon reasoning & build factual AI Decision Trace
      const reconciledDecisions = reconcileDecisionsWithReasoning(decisionsResult, validatedResult);

      traceStages.push({
        stage: 'Deep Multimodal Reasoning & Explainability',
        model: modelName,
        status: 'completed',
        durationMs: reasoningDurationMs,
        summary: validatedResult.isRoadImage
          ? `Classified all 6 vehicle categories across physical, legal, and operational dimensions with ${validatedResult.hazards.length} visible hazard finding(s).`
          : `Confirmed non-road photograph (${validatedResult.rejectionReason ?? 'unrelated scene'}).`,
      });

      traceStages.push({
        stage: 'Safety Guardrails & Uncertainty Reconciliation',
        model: 'routeright-policy-validator',
        status: reconciledDecisions.needsHumanVerification ? 'escalated' : 'completed',
        durationMs: 1,
        summary:
          reconciledDecisions.conflictsWithReasoning.length > 0
            ? `Flagged ${reconciledDecisions.conflictsWithReasoning.length} cross-model conflict(s) for human verification.`
            : reconciledDecisions.needsHumanVerification
              ? 'Applied vehicle & ambulance safety invariants and flagged for human verification due to visual uncertainty.'
              : 'Verified 6-vehicle schema, motorcycle/bicycle guardrail, legal non-assumption rule, and ambulance safety invariant.',
      });

      const assessmentReasons: string[] = [
        `Road character: ${validatedResult.roadCharacter}`,
        `Surface condition: ${validatedResult.surfaceCondition}`,
        `Turns & visibility: ${validatedResult.turningAndVisibility}`,
      ];

      const escalationNotes = [
        ...reconciledDecisions.escalationReasons,
        ...reconciledDecisions.conflictsWithReasoning,
      ];

      const finalResult: RoadScanResult = {
        ...validatedResult,
        decisionTrace: {
          modelsUsed,
          stages: traceStages,
          evidenceSources,
          assessmentReasons,
          escalationNotes,
          decisionsSummary: reconciledDecisions,
        },
      };

      logInfo('analyzeRoadImagesWithGemini', 'Phase 2 multimodal road scan succeeded', {
        modelName,
        modelsUsed,
        promptVersion,
        analysisMode: params.analysisMode,
        sha256Prefixes: params.images.map((img) => img.imageSha256.slice(0, 16)),
        durationMs: Date.now() - startedAt,
        isRoadImage: finalResult.isRoadImage,
        hazardCount: finalResult.hazards.length,
        confidence: finalResult.confidence,
        needsHumanVerification: reconciledDecisions.needsHumanVerification,
      });

      return { result: finalResult, modelName, modelsUsed, promptVersion };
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
