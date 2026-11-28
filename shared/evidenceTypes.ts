/**
 * Purpose: Typed, validated Road Evidence Data Contract and deterministic Evidence Confidence
 * classifier for RouteRight AI (v2.4.0).
 * Use cases: Enforces honest provenance (distinguishing retrieval time from observation time,
 * never inventing unknown measurements, keeping nearby roads separate from exact matches),
 * and separates Evidence Confidence (VERIFIED / LIKELY / UNCERTAIN) from Traffic-Light
 * Accessibility Status (green / orange / red).
 */

import { z } from 'zod';
import type { LatLngPoint } from './navigationTypes';

export type EvidenceConfidence = 'VERIFIED' | 'LIKELY' | 'UNCERTAIN';

export type EvidenceMatchQuality =
  | 'exact_osm_way_id'
  | 'matched_route_edge'
  | 'corroborated_coordinates'
  | 'nearby_advisory_only'
  | 'unmatched';

export type EvidenceVerificationStatus =
  | 'verified_recorded'
  | 'human_verified'
  | 'ai_predicted'
  | 'unverified';

export interface RoadEvidenceRecord {
  evidenceId: string;
  roadSegmentId: string;
  osmWayId: number | null;
  source: 'valhalla_trace_attributes' | 'overpass_osm' | 'gemini_road_scan' | 'human_field_report' | 'curated_demo_graph';
  sourceReference: string;
  /** When the underlying road condition was actually observed/mapped (null if unknown). */
  observationTimestamp: string | null;
  /** When RouteRight AI retrieved this record from the provider. */
  retrievedAt: string;
  geographicGeometry: LatLngPoint[];
  matchQuality: EvidenceMatchQuality;
  roadClassification: string | null;
  surface: string | null;
  laneCount: number | null;
  recordedWidthMeters: number | null;
  recordedMaxWidthMeters: number | null;
  recordedMaxHeightMeters: number | null;
  recordedMaxWeightTonnes: number | null;
  accessRestrictions: string[];
  vehicleSpecificRestrictions: string[];
  bridge: boolean | null;
  tunnel: boolean | null;
  oneWay: boolean | null;
  operationalHazards: string[];
  verificationStatus: EvidenceVerificationStatus;
  missingFields: string[];
}

export const RoadEvidenceRecordSchema = z.object({
  evidenceId: z.string().min(1),
  roadSegmentId: z.string().min(1),
  osmWayId: z.number().int().positive().nullable(),
  source: z.enum([
    'valhalla_trace_attributes',
    'overpass_osm',
    'gemini_road_scan',
    'human_field_report',
    'curated_demo_graph',
  ]),
  sourceReference: z.string().min(1),
  observationTimestamp: z.string().nullable(),
  retrievedAt: z.string().min(1),
  geographicGeometry: z.array(z.object({ lat: z.number(), lng: z.number() })),
  matchQuality: z.enum([
    'exact_osm_way_id',
    'matched_route_edge',
    'corroborated_coordinates',
    'nearby_advisory_only',
    'unmatched',
  ]),
  roadClassification: z.string().nullable(),
  surface: z.string().nullable(),
  laneCount: z.number().positive().nullable(),
  recordedWidthMeters: z.number().positive().nullable(),
  recordedMaxWidthMeters: z.number().positive().nullable(),
  recordedMaxHeightMeters: z.number().positive().nullable(),
  recordedMaxWeightTonnes: z.number().positive().nullable(),
  accessRestrictions: z.array(z.string()),
  vehicleSpecificRestrictions: z.array(z.string()),
  bridge: z.boolean().nullable(),
  tunnel: z.boolean().nullable(),
  oneWay: z.boolean().nullable(),
  operationalHazards: z.array(z.string()),
  verificationStatus: z.enum([
    'verified_recorded',
    'human_verified',
    'ai_predicted',
    'unverified',
  ]),
  missingFields: z.array(z.string()),
});

/**
 * Only reliably matched evidence (exact OSM way ID, matched route edge, or corroborated
 * coordinates) may ever trigger a hard route exclusion. Nearby-only advisories cannot.
 */
export function canTriggerHardExclusion(matchQuality: EvidenceMatchQuality): boolean {
  return (
    matchQuality === 'exact_osm_way_id' ||
    matchQuality === 'matched_route_edge' ||
    matchQuality === 'corroborated_coordinates'
  );
}

/**
 * Deterministically derives Evidence Confidence (VERIFIED / LIKELY / UNCERTAIN)
 * independently from Traffic-Light Accessibility Status (green / orange / red).
 * Confidence applies to the specific evidence claim and never implies full physical verification.
 */
export function deriveEvidenceConfidence(input: {
  waysInspected: number;
  verifiedRestrictionsCount: number;
  evidenceCoveragePercent: number;
  hasDirectValidation?: boolean;
  hasConflictingOrStaleEvidence?: boolean;
}): {
  confidence: EvidenceConfidence;
  claimScopeNote: string;
} {
  if (input.hasConflictingOrStaleEvidence) {
    return {
      confidence: 'UNCERTAIN',
      claimScopeNote:
        'Evidence is stale or conflicting; local on-site verification is required.',
    };
  }

  if (input.verifiedRestrictionsCount > 0 || (input.hasDirectValidation && input.evidenceCoveragePercent >= 80)) {
    return {
      confidence: 'VERIFIED',
      claimScopeNote:
        'Reliably matched recorded restrictions or validated observations support this specific claim (does not imply full physical inspection of the entire corridor).',
    };
  }

  if (input.waysInspected > 0 && input.evidenceCoveragePercent >= 35) {
    return {
      confidence: 'LIKELY',
      claimScopeNote:
        'Multiple matched OpenStreetMap road indicators support this assessment, though direct physical clearance confirmation is incomplete.',
    };
  }

  return {
    confidence: 'UNCERTAIN',
    claimScopeNote:
      'Insufficient matched road attribute evidence; confirm local signage and clearances before proceeding.',
  };
}
