/**
 * Purpose: Centralized TypeScript domain types and vehicle metadata for RouteRight AI.
 * Use cases: Shared across the Express backend API, Gemini schema validation,
 * persistence store, and React frontend views so AI predictions and human field
 * observations remain strictly typed and separated.
 */

export type VehicleType = 'bike' | 'auto' | 'car' | 'bus' | 'truck' | 'ambulance';

export type AccessibilityStatus = 'green' | 'amber' | 'red';

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export type HazardCategory =
  | 'narrow_passage'
  | 'road_damage'
  | 'obstacles'
  | 'parked_vehicles'
  | 'sharp_turn'
  | 'visible_restriction'
  | 'overhead_wires'
  | 'surface_water';

export type HazardSeverity = 'low' | 'moderate' | 'high';

export type ImageSourceType = 'upload' | 'camera' | 'online_url' | 'sample';

export type ScanAnalysisMode = 'independent' | 'combined';

export interface VehicleMeta {
  id: VehicleType;
  label: string;
  shortLabel: string;
  plainDescription: string;
  isEmergency?: boolean;
}

export const VEHICLE_CATALOG: readonly VehicleMeta[] = [
  {
    id: 'bike',
    label: 'Motorcycle / Scooter',
    shortLabel: 'Motorcycle',
    plainDescription: 'Motorized two-wheelers (motorcycles and scooters) — not bicycles.',
  },
  {
    id: 'auto',
    label: 'Auto-rickshaw',
    shortLabel: 'Auto',
    plainDescription: 'Motorized three-wheel passenger vehicle.',
  },
  {
    id: 'car',
    label: 'Car / SUV',
    shortLabel: 'Car',
    plainDescription: 'Passenger car or SUV.',
  },
  {
    id: 'bus',
    label: 'Bus',
    shortLabel: 'Bus',
    plainDescription: 'Passenger bus.',
  },
  {
    id: 'truck',
    label: 'Truck',
    shortLabel: 'Truck',
    plainDescription: 'Commercial goods vehicle.',
  },
  {
    id: 'ambulance',
    label: 'Ambulance',
    shortLabel: 'Ambulance',
    plainDescription: 'Emergency medical vehicle requiring unobstructed passage and live verification.',
    isEmergency: true,
  },
] as const;

export const ACCESSIBILITY_META: Record<
  AccessibilityStatus,
  { label: string; shortLabel: string; meaning: string }
> = {
  green: {
    label: 'Potentially suitable',
    shortLabel: 'Suitable',
    meaning: 'Appears passable from the photo; confirm live traffic and local signs.',
  },
  amber: {
    label: 'Needs verification',
    shortLabel: 'Verify',
    meaning: 'Tight clearance, temporary obstacles, or unclear spots require caution.',
  },
  red: {
    label: 'Likely unsuitable',
    shortLabel: 'Unsuitable',
    meaning: 'Visible constraints make passage risky or impractical for this vehicle.',
  },
};

export interface RoadHazardFinding {
  category: HazardCategory;
  title: string;
  severity: HazardSeverity;
  evidence: string;
  temporaryFactor: boolean;
}

export interface AccessibilityDimensionAssessment {
  status: AccessibilityStatus;
  summary: string;
}

export interface VehicleAccessibilityDimensions {
  physicalAccessibility: AccessibilityDimensionAssessment;
  legalAccessibility: AccessibilityDimensionAssessment;
  operationalSafety: AccessibilityDimensionAssessment;
}

export interface VehicleAccessibilityAssessment {
  vehicle: VehicleType;
  status: AccessibilityStatus;
  reason: string;
  driverWarning: string;
  dimensions?: VehicleAccessibilityDimensions;
  supportingEvidence?: string[];
  relevantHazards?: string[];
  missingInformation?: string[];
  verificationRequirements?: string[];
}

export interface DecisionSignal {
  questionId: string;
  type: 'noul' | 'choice';
  outcome: string;
  probability?: number;
  confidence: number;
  probabilities?: Record<string, number>;
  lowConfidence: boolean;
}

export interface DecisionsScreeningResult {
  status: 'completed' | 'unavailable' | 'error';
  modelName: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  isRoadImage?: boolean;
  isRoadProbability?: number;
  isRoadConfidence?: number;
  hasVisibleObstacles?: boolean;
  obstaclesConfidence?: number;
  isNarrowPassage?: boolean;
  narrowPassageConfidence?: number;
  roadCondition?: 'good' | 'moderate' | 'poor' | 'unpaved' | 'not_applicable';
  roadConditionConfidence?: number;
  visualUncertainty?: 'low' | 'moderate' | 'high';
  visualUncertaintyConfidence?: number;
  signals: DecisionSignal[];
  lowConfidenceSignals: string[];
  conflictsWithReasoning: string[];
  escalatedToReasoning: boolean;
  escalationReasons: string[];
  needsHumanVerification: boolean;
  fallbackReason?: string;
}

export interface DecisionTraceStage {
  stage: string;
  model: string;
  status: 'completed' | 'skipped' | 'fallback' | 'escalated';
  durationMs: number;
  summary: string;
  confidence?: number;
}

export interface AiDecisionTrace {
  modelsUsed: string[];
  stages: DecisionTraceStage[];
  evidenceSources: string[];
  assessmentReasons: string[];
  escalationNotes: string[];
  decisionsSummary?: DecisionsScreeningResult;
}

export interface RoadScanResult {
  isRoadImage: boolean;
  rejectionReason: string | null;
  sceneSummary: string;
  roadCharacter: string;
  surfaceCondition: string;
  turningAndVisibility: string;
  confidence: ConfidenceLevel;
  imageCountAnalyzed: number;
  hazards: RoadHazardFinding[];
  vehicleAssessments: VehicleAccessibilityAssessment[];
  ambulanceSafetyNotice: string;
  limitationsNote: string;
  decisionTrace?: AiDecisionTrace;
}

export type VerificationStatus =
  | 'ai_screened'
  | 'needs_verification'
  | 'human_verified'
  | 'human_disputed'
  | 'rejected_non_road';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  source: 'user_supplied';
}

export interface StoredImageSummary {
  id: string;
  label: string;
  source: ImageSourceType;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  byteLength?: number;
  imageSha256?: string;
  previewUrl?: string;
}

/**
 * Stored AI observation record. Kept strictly separate from human feedback records
 * so model outputs are never overwritten by user corrections.
 */
export interface AiRoadObservationRecord {
  id: string;
  createdAt: string;
  roadLabel: string;
  areaContext: string;
  sourceFilename?: string;
  analysisMode?: ScanAnalysisMode;
  promptVersion?: string;
  imageHash: string;
  modelName: string;
  modelsUsed?: string[];
  verificationStatus?: VerificationStatus;
  coordinates?: GeoCoordinates;
  cachedHit: boolean;
  isSampleReference?: boolean;
  images: StoredImageSummary[];
  aiResult: RoadScanResult;
}

/**
 * Stored human correction / field verification tied to an AI observation.
 * Never mutates the original AI prediction.
 */
export interface HumanFeedbackRecord {
  id: string;
  observationId: string;
  createdAt: string;
  vehicle: VehicleType;
  originalAiStatus: AccessibilityStatus;
  correctedStatus: AccessibilityStatus;
  supportingObservation: string;
  contributorName: string;
  verificationContext: 'local_driver' | 'resident' | 'fleet_operator' | 'emergency_responder' | 'other';
}

/**
 * Standalone driver/field road report submitted from the Report Road tab.
 * Represents human field input, kept distinct from AI image predictions.
 */
export interface FieldRoadReportRecord {
  id: string;
  createdAt: string;
  roadLabel: string;
  areaContext: string;
  reportedBy: string;
  observedHazards: HazardCategory[];
  vehicleGuidance: Record<VehicleType, AccessibilityStatus>;
  fieldNotes: string;
  temporaryCondition: boolean;
  attachedPhotoPreview?: string;
}

export interface RoadIntelligenceSnapshot {
  aiObservations: AiRoadObservationRecord[];
  humanFeedback: HumanFeedbackRecord[];
  fieldReports: FieldRoadReportRecord[];
}

export interface AnalyzeRoadRequestImage {
  dataUrl: string;
  thumbnailDataUrl?: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  label: string;
  source: ImageSourceType;
}

export interface AnalyzeRoadRequestPayload {
  images: AnalyzeRoadRequestImage[];
  analysisMode?: ScanAnalysisMode;
  roadLabel?: string;
  areaContext?: string;
  coordinates?: {
    latitude: number;
    longitude: number;
  };
}

export interface AnalyzeRoadApiResponse {
  analysisMode: ScanAnalysisMode;
  observations: AiRoadObservationRecord[];
  observation: AiRoadObservationRecord;
  cached: boolean;
  cacheSummary: {
    hits: number;
    misses: number;
  };
  modelName: string;
  promptVersion: string;
}

export interface ApiErrorPayload {
  error: string;
  code:
    | 'INVALID_INPUT'
    | 'MISSING_API_KEY'
    | 'PERMISSION_DENIED'
    | 'QUOTA_EXHAUSTED'
    | 'MODEL_NOT_FOUND'
    | 'UPSTREAM_ERROR'
    | 'SCHEMA_VALIDATION_FAILED'
    | 'URL_BLOCKED'
    | 'NOT_FOUND';
  retryable: boolean;
  guidance?: string;
}
