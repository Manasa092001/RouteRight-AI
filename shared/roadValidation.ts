/**
 * Purpose: Runtime Zod schemas, safety invariant enforcement, and pure data helpers
 * for RouteRight AI road intelligence.
 * Use cases: Validates incoming API payloads, validates structured JSON returned by
 * Gemini multimodal analysis, enforces non-fabrication & ambulance safety rules,
 * and derives separate AI vs. human-corrected summaries for the UI.
 */

import { z } from 'zod';
import {
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type AiRoadObservationRecord,
  type HumanFeedbackRecord,
  type RoadScanResult,
  type VehicleAccessibilityAssessment,
  type VehicleAccessibilityDimensions,
  type VehicleType,
  type VerificationStatus,
} from './roadTypes';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export const MANDATORY_AMBULANCE_NOTICE =
  'Photographs alone cannot guarantee ambulance route safety. Live traffic, hidden bottlenecks, gate clearance, and turn radii must be verified before emergency dispatch.';

export const MANDATORY_LIMITATIONS_NOTE =
  'Assessment is based strictly on visible photographic cues without exact measurements, GPS coordinates, or live legal restriction checks.';

export const VehicleTypeSchema = z.enum(['bike', 'auto', 'car', 'bus', 'truck', 'ambulance']);

export const AccessibilityStatusSchema = z.enum(['green', 'amber', 'red']);

export const HazardCategorySchema = z.enum([
  'narrow_passage',
  'road_damage',
  'obstacles',
  'parked_vehicles',
  'sharp_turn',
  'visible_restriction',
  'overhead_wires',
  'surface_water',
]);

export const RoadHazardFindingSchema = z.object({
  category: HazardCategorySchema,
  title: z.string().trim().min(2).max(120),
  severity: z.enum(['low', 'moderate', 'high']),
  evidence: z.string().trim().min(4).max(320),
  temporaryFactor: z.boolean(),
});

export const AccessibilityDimensionSchema = z.object({
  status: AccessibilityStatusSchema,
  summary: z.string().trim().min(2).max(260),
});

export const VehicleDimensionsSchema = z.object({
  physicalAccessibility: AccessibilityDimensionSchema,
  legalAccessibility: AccessibilityDimensionSchema,
  operationalSafety: AccessibilityDimensionSchema,
});

export const VehicleAssessmentSchema = z.object({
  vehicle: VehicleTypeSchema,
  status: AccessibilityStatusSchema,
  reason: z.string().trim().min(4).max(360),
  driverWarning: z.string().trim().min(2).max(260),
  dimensions: VehicleDimensionsSchema.optional(),
  supportingEvidence: z.array(z.string().trim().min(2).max(220)).max(6).optional(),
  relevantHazards: z.array(z.string().trim().min(2).max(160)).max(6).optional(),
  missingInformation: z.array(z.string().trim().min(2).max(220)).max(6).optional(),
  verificationRequirements: z.array(z.string().trim().min(2).max(220)).max(6).optional(),
});

export const RawGeminiRoadScanSchema = z.object({
  isRoadImage: z.boolean(),
  rejectionReason: z.string().trim().max(320).nullable().optional(),
  sceneSummary: z.string().trim().min(4).max(500),
  roadCharacter: z.string().trim().max(260).default('Not applicable'),
  surfaceCondition: z.string().trim().max(260).default('Not applicable'),
  turningAndVisibility: z.string().trim().max(260).default('Not applicable'),
  confidence: z.enum(['low', 'medium', 'high']).default('medium'),
  hazards: z.array(RoadHazardFindingSchema).max(12).default([]),
  vehicleAssessments: z.array(VehicleAssessmentSchema).max(6).default([]),
  ambulanceSafetyNotice: z.string().trim().max(360).optional(),
  limitationsNote: z.string().trim().max(360).optional(),
});

export const ScanAnalysisModeSchema = z.enum(['independent', 'combined']);

export const OptionalCoordinatesSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});

export const AnalyzeRoadRequestSchema = z.object({
  images: z
    .array(
      z.object({
        dataUrl: z.string().min(32).max(12_000_000),
        thumbnailDataUrl: z.string().min(32).max(220_000).optional(),
        mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
        label: z.string().trim().min(1).max(120),
        source: z.enum(['upload', 'camera', 'online_url', 'sample']),
      }),
    )
    .min(1, 'At least one road photograph is required.')
    .max(5, 'Up to 5 road photographs can be analyzed in one scan.'),
  analysisMode: ScanAnalysisModeSchema.default('independent'),
  roadLabel: z.string().trim().max(120).optional(),
  areaContext: z.string().trim().max(180).optional(),
  coordinates: OptionalCoordinatesSchema.optional(),
});

export const CreateFeedbackRequestSchema = z.object({
  observationId: z.string().trim().min(3).max(80),
  vehicle: VehicleTypeSchema,
  correctedStatus: AccessibilityStatusSchema,
  supportingObservation: z
    .string()
    .trim()
    .min(5, 'Please share a brief observation explaining the correction.')
    .max(600),
  contributorName: z.string().trim().min(1).max(80).default('Field Contributor'),
  verificationContext: z
    .enum(['local_driver', 'resident', 'fleet_operator', 'emergency_responder', 'other'])
    .default('local_driver'),
});

export const CreateFieldReportRequestSchema = z.object({
  roadLabel: z.string().trim().min(2, 'Enter a road name or landmark.').max(120),
  areaContext: z.string().trim().min(2, 'Enter a neighbourhood or area description.').max(180),
  reportedBy: z.string().trim().min(1).max(80).default('Driver Report'),
  observedHazards: z.array(HazardCategorySchema).max(8),
  vehicleGuidance: z.object({
    bike: AccessibilityStatusSchema,
    auto: AccessibilityStatusSchema,
    car: AccessibilityStatusSchema,
    bus: AccessibilityStatusSchema,
    truck: AccessibilityStatusSchema,
    ambulance: AccessibilityStatusSchema,
  }),
  fieldNotes: z
    .string()
    .trim()
    .min(8, 'Describe the road condition in plain language (at least 8 characters).')
    .max(800),
  temporaryCondition: z.boolean().default(false),
  attachedPhotoPreview: z.string().max(1_500_000).optional(),
});

/**
 * Enforces RouteRight AI domain safety invariants on parsed Gemini outputs:
 * 1. Non-road images return empty vehicle assessments and an explicit rejection reason.
 * 2. Road images always contain all 6 vehicle types in canonical catalog order.
 * 3. Ambulance accessibility never claims guaranteed safety from photos alone; any
 *    "green" ambulance classification is tempered with an explicit verification reminder
 *    or downgraded to "amber" if wording implies certainty.
 */
export function enforceRoadSafetyInvariants(
  raw: z.infer<typeof RawGeminiRoadScanSchema>,
  imageCountAnalyzed: number,
): RoadScanResult {
  if (!raw.isRoadImage) {
    return {
      isRoadImage: false,
      rejectionReason:
        raw.rejectionReason && raw.rejectionReason.length > 0
          ? raw.rejectionReason
          : 'This photograph does not clearly depict a road, street, lane, or drivable path.',
      sceneSummary: raw.sceneSummary,
      roadCharacter: 'Unrelated non-road scene',
      surfaceCondition: 'Not applicable',
      turningAndVisibility: 'Not applicable',
      confidence: raw.confidence,
      imageCountAnalyzed,
      hazards: [],
      vehicleAssessments: [],
      ambulanceSafetyNotice: MANDATORY_AMBULANCE_NOTICE,
      limitationsNote: MANDATORY_LIMITATIONS_NOTE,
    };
  }

  const byVehicle = new Map<VehicleType, VehicleAccessibilityAssessment>();
  for (const item of raw.vehicleAssessments) {
    byVehicle.set(item.vehicle, item);
  }

  const hasStructuralBlocker = raw.hazards.some(
    (h) =>
      h.category === 'narrow_passage' ||
      h.category === 'visible_restriction' ||
      (h.category === 'road_damage' && h.severity === 'high') ||
      (h.category === 'obstacles' && h.severity === 'high' && !h.temporaryFactor) ||
      (h.category === 'surface_water' && h.severity === 'high'),
  );
  const onlyTemporaryOrOverheadHazards =
    raw.hazards.length > 0 &&
    !hasStructuralBlocker &&
    raw.hazards.every(
      (h) =>
        h.category === 'parked_vehicles' ||
        h.category === 'overhead_wires' ||
        h.temporaryFactor,
    );

  const normalizedVehicles: VehicleAccessibilityAssessment[] = VEHICLE_CATALOG.map((meta) => {
    const existing = byVehicle.get(meta.id);
    if (!existing) {
      const fallbackDimensions: VehicleAccessibilityDimensions = {
        physicalAccessibility: {
          status: 'amber',
          summary: `Insufficient photographic detail to confirm physical clearance for ${meta.label.toLowerCase()}.`,
        },
        legalAccessibility: {
          status: 'amber',
          summary: 'Needs verification: no legible traffic restriction sign is confirmed in this frame.',
        },
        operationalSafety: {
          status: 'amber',
          summary: 'Needs verification: live traffic, speed, and visibility ahead cannot be confirmed from a static photo.',
        },
      };
      return {
        vehicle: meta.id,
        status: 'amber',
        reason: `Insufficient photographic detail to confirm passage for ${meta.label.toLowerCase()}.`,
        driverWarning: 'Verify clearance and local conditions directly on site.',
        dimensions: fallbackDimensions,
        supportingEvidence: [raw.roadCharacter || 'Limited visible road context in frame.'],
        relevantHazards: raw.hazards.map((h) => h.title).slice(0, 3),
        missingInformation: ['Unobstructed ahead sightline', 'Official local traffic or vehicle restriction signage'],
        verificationRequirements: ['Verify live physical clearance and posted signs on site.'],
      };
    }

    let status: AccessibilityStatus = existing.status;
    let reason = existing.reason;
    let driverWarning = existing.driverWarning;

    // Guardrail: Never confuse Motorcycle / Scooter ('bike') with non-motorized bicycles
    if (meta.id === 'bike') {
      const bicycleConfusionPattern = /\b(bicycles?|pedal\s*bikes?|cyclists?|cycling\s*lanes?)\b/i;
      if (bicycleConfusionPattern.test(reason)) {
        reason = reason.replace(bicycleConfusionPattern, 'motorcycles/scooters (motorized two-wheelers)');
        if (status === 'red' && !hasStructuralBlocker) {
          status = 'amber';
        }
      }
      if (bicycleConfusionPattern.test(driverWarning)) {
        driverWarning = driverWarning.replace(bicycleConfusionPattern, 'motorcycles/scooters');
      }
    }

    // Guardrail: Do not blanket-reject smaller vehicles solely due to temporary parked vehicles or overhead wires
    if (
      onlyTemporaryOrOverheadHazards &&
      status === 'red' &&
      (meta.id === 'bike' || meta.id === 'auto' || meta.id === 'car')
    ) {
      status = 'amber';
      reason = `${reason} Marked Needs Verification rather than unsuitable because only temporary parked vehicles or overhead wires are visible.`;
    }

    // Normalize 3 separate accessibility dimensions (physical, legal, operational)
    const defaultLegalSummary = raw.hazards.some((h) => h.category === 'visible_restriction')
      ? 'Visible road signage or markings observed; verify exact local vehicle rules on site.'
      : 'Needs verification: no explicit vehicle restriction sign is legible in this photograph (restrictions are never assumed).';

    const dimensions: VehicleAccessibilityDimensions = {
      physicalAccessibility: existing.dimensions?.physicalAccessibility ?? {
        status,
        summary: reason,
      },
      legalAccessibility: existing.dimensions?.legalAccessibility ?? {
        status: raw.hazards.some((h) => h.category === 'visible_restriction') ? status : 'amber',
        summary: defaultLegalSummary,
      },
      operationalSafety: existing.dimensions?.operationalSafety ?? {
        status: meta.id === 'ambulance' && status === 'green' ? 'amber' : status,
        summary: driverWarning,
      },
    };

    // Never assume legal restriction red without a visible_restriction hazard
    if (
      dimensions.legalAccessibility.status === 'red' &&
      !raw.hazards.some((h) => h.category === 'visible_restriction')
    ) {
      dimensions.legalAccessibility = {
        status: 'amber',
        summary:
          'Needs verification: no legible restriction sign is visible in the photograph; legal access cannot be assumed.',
      };
    }

    const supportingEvidence =
      existing.supportingEvidence && existing.supportingEvidence.length > 0
        ? existing.supportingEvidence
        : [raw.roadCharacter || raw.sceneSummary].filter(Boolean);

    const relevantHazards =
      existing.relevantHazards && existing.relevantHazards.length > 0
        ? existing.relevantHazards
        : raw.hazards.map((h) => h.title).slice(0, 4);

    const missingInformation =
      existing.missingInformation && existing.missingInformation.length > 0
        ? existing.missingInformation
        : [
            'Exact numeric width, weight, and overhead height limits (not measured from photos)',
            'Conditions beyond the camera frame and live traffic flow',
          ];

    const verificationRequirements =
      existing.verificationRequirements && existing.verificationRequirements.length > 0
        ? existing.verificationRequirements
        : ['Verify posted traffic signs and live physical clearance before proceeding.'];

    if (meta.id === 'ambulance') {
      const loweredReason = reason.toLowerCase();
      const overconfidentPattern =
        /\b(guaranteed|100% safe|definitely safe|completely safe|certainly passable)\b/i;

      const safeStatus: AccessibilityStatus =
        status === 'green' && raw.hazards.some((h) => h.severity === 'high')
          ? 'amber'
          : status;

      const sanitizedReason = overconfidentPattern.test(loweredReason)
        ? `${reason.replace(overconfidentPattern, 'visually open in this frame')} — field confirmation still required for emergency dispatch.`
        : reason;

      const warningIncludesVerification = /verify|confirm|caution|photo|live/i.test(
        driverWarning,
      );

      if (dimensions.operationalSafety.status === 'green' && raw.hazards.some((h) => h.severity === 'high')) {
        dimensions.operationalSafety = {
          status: 'amber',
          summary: `${dimensions.operationalSafety.summary} High-severity visible hazards require live verification before emergency dispatch.`,
        };
      }

      return {
        vehicle: 'ambulance',
        status: safeStatus,
        reason: sanitizedReason,
        driverWarning: warningIncludesVerification
          ? driverWarning
          : `${driverWarning} Verify live clearance before emergency dispatch.`,
        dimensions,
        supportingEvidence,
        relevantHazards,
        missingInformation,
        verificationRequirements: verificationRequirements.some((r) => /emergency|ambulance|dispatch|live/i.test(r))
          ? verificationRequirements
          : [...verificationRequirements, 'Confirm unobstructed emergency clearance and ahead turns live before dispatch.'],
      };
    }

    return {
      vehicle: meta.id,
      status,
      reason,
      driverWarning,
      dimensions,
      supportingEvidence,
      relevantHazards,
      missingInformation,
      verificationRequirements,
    };
  });

  const ambulanceNotice =
    raw.ambulanceSafetyNotice && /cannot guarantee|verify|photographs alone/i.test(raw.ambulanceSafetyNotice)
      ? raw.ambulanceSafetyNotice
      : MANDATORY_AMBULANCE_NOTICE;

  const limitationsNote =
    raw.limitationsNote && raw.limitationsNote.length >= 20
      ? raw.limitationsNote
      : MANDATORY_LIMITATIONS_NOTE;

  return {
    isRoadImage: true,
    rejectionReason: null,
    sceneSummary: raw.sceneSummary,
    roadCharacter: raw.roadCharacter || 'Visible road corridor',
    surfaceCondition: raw.surfaceCondition || 'Visible road surface observed',
    turningAndVisibility: raw.turningAndVisibility || 'Standard daylight visual perspective',
    confidence: raw.confidence,
    imageCountAnalyzed,
    hazards: raw.hazards,
    vehicleAssessments: normalizedVehicles,
    ambulanceSafetyNotice: ambulanceNotice,
    limitationsNote,
  };
}

/**
 * Parses and validates raw JSON text returned by Gemini against RawGeminiRoadScanSchema
 * and enforces all RouteRight AI safety guardrails.
 */
export function parseAndValidateGeminiRoadResponse(
  rawJsonText: string,
  imageCountAnalyzed: number,
): RoadScanResult {
  const cleaned = rawJsonText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');

  const parsedJson: unknown = JSON.parse(cleaned);
  const validated = RawGeminiRoadScanSchema.parse(parsedJson);
  return enforceRoadSafetyInvariants(validated, imageCountAnalyzed);
}

/**
 * Returns the latest human feedback correction per vehicle for a given AI observation,
 * keeping AI predictions untouched while letting the UI display human overrides separately.
 */
export function getLatestHumanCorrectionsByVehicle(
  observationId: string,
  allFeedback: readonly HumanFeedbackRecord[],
): Partial<Record<VehicleType, HumanFeedbackRecord>> {
  const matching = allFeedback
    .filter((entry) => entry.observationId === observationId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const latestByVehicle: Partial<Record<VehicleType, HumanFeedbackRecord>> = {};
  for (const item of matching) {
    if (!latestByVehicle[item.vehicle]) {
      latestByVehicle[item.vehicle] = item;
    }
  }
  return latestByVehicle;
}

/**
 * Summarizes counts of Green / Amber / Red vehicles for an AI observation without
 * conflating human overrides into the AI counts.
 */
export function summarizeAiStatuses(
  observation: AiRoadObservationRecord,
): Record<AccessibilityStatus, number> {
  const counts: Record<AccessibilityStatus, number> = { green: 0, amber: 0, red: 0 };
  if (!observation.aiResult.isRoadImage) {
    return counts;
  }
  for (const assessment of observation.aiResult.vehicleAssessments) {
    counts[assessment.status] += 1;
  }
  return counts;
}

/**
 * Derives a clear verification status for a stored road observation from its AI decision
 * trace and any separately persisted human field feedback records.
 */
export function deriveVerificationStatus(
  observation: AiRoadObservationRecord,
  allFeedback: readonly HumanFeedbackRecord[],
): VerificationStatus {
  if (!observation.aiResult.isRoadImage) {
    return 'rejected_non_road';
  }

  const linkedFeedback = allFeedback.filter((fb) => fb.observationId === observation.id);
  if (linkedFeedback.length > 0) {
    const hasDisagreement = linkedFeedback.some(
      (fb) => fb.correctedStatus !== fb.originalAiStatus,
    );
    return hasDisagreement ? 'human_disputed' : 'human_verified';
  }

  const decisionsSummary = observation.aiResult.decisionTrace?.decisionsSummary;
  if (
    decisionsSummary?.needsHumanVerification ||
    observation.aiResult.confidence === 'low' ||
    observation.verificationStatus === 'needs_verification'
  ) {
    return 'needs_verification';
  }

  return 'ai_screened';
}
