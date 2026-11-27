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
    label: 'Bike / Scooter',
    shortLabel: 'Bike',
    plainDescription: 'Two-wheelers and scooters needing narrow lane clearance.',
  },
  {
    id: 'auto',
    label: 'Auto-rickshaw',
    shortLabel: 'Auto',
    plainDescription: 'Three-wheelers with tight turning radius for compact streets.',
  },
  {
    id: 'car',
    label: 'Car / Compact Van',
    shortLabel: 'Car',
    plainDescription: 'Standard passenger cars and taxis requiring steady width.',
  },
  {
    id: 'bus',
    label: 'Bus / Coach',
    shortLabel: 'Bus',
    plainDescription: 'Passenger buses needing wide lanes, tall clearance, and gentle turns.',
  },
  {
    id: 'truck',
    label: 'Truck / Heavy Goods',
    shortLabel: 'Truck',
    plainDescription: 'Commercial cargo vehicles sensitive to tight turns and soft edges.',
  },
  {
    id: 'ambulance',
    label: 'Ambulance',
    shortLabel: 'Ambulance',
    plainDescription: 'Emergency response vans requiring unobstructed passage and verification.',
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

export interface VehicleAccessibilityAssessment {
  vehicle: VehicleType;
  status: AccessibilityStatus;
  reason: string;
  driverWarning: string;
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
