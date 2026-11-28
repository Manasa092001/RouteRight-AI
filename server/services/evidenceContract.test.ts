/**
 * Purpose: Targeted regression tests for the Road Evidence Data Contract and
 * deterministic Evidence Confidence separation (v2.4.0).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canTriggerHardExclusion,
  deriveEvidenceConfidence,
  RoadEvidenceRecordSchema,
} from '../../shared/evidenceTypes';

test('validates RoadEvidenceRecord schema with explicit null unknown fields and separate observation vs retrieval timestamps', () => {
  const parsed = RoadEvidenceRecordSchema.parse({
    evidenceId: 'ev-osm-way-12345',
    roadSegmentId: 'seg-blr-mg-road',
    osmWayId: 123456789,
    source: 'valhalla_trace_attributes',
    sourceReference: 'https://valhalla1.openstreetmap.de/trace_attributes',
    observationTimestamp: null,
    retrievedAt: '2026-11-28T06:00:00.000Z',
    geographicGeometry: [
      { lat: 12.9756, lng: 77.6066 },
      { lat: 12.9762, lng: 77.6101 },
    ],
    matchQuality: 'exact_osm_way_id',
    roadClassification: 'primary',
    surface: 'asphalt',
    laneCount: 4,
    recordedWidthMeters: null,
    recordedMaxWidthMeters: null,
    recordedMaxHeightMeters: null,
    recordedMaxWeightTonnes: null,
    accessRestrictions: [],
    vehicleSpecificRestrictions: [],
    bridge: false,
    tunnel: false,
    oneWay: true,
    operationalHazards: [],
    verificationStatus: 'verified_recorded',
    missingFields: ['recordedWidthMeters', 'recordedMaxHeightMeters', 'recordedMaxWeightTonnes'],
  });

  assert.equal(parsed.osmWayId, 123456789);
  assert.equal(parsed.observationTimestamp, null);
  assert.equal(parsed.recordedWidthMeters, null);
  assert.ok(parsed.missingFields.includes('recordedWidthMeters'));
});

test('only reliably matched evidence can trigger hard exclusions; nearby advisory never triggers exclusion', () => {
  assert.equal(canTriggerHardExclusion('exact_osm_way_id'), true);
  assert.equal(canTriggerHardExclusion('matched_route_edge'), true);
  assert.equal(canTriggerHardExclusion('corroborated_coordinates'), true);
  assert.equal(canTriggerHardExclusion('nearby_advisory_only'), false);
  assert.equal(canTriggerHardExclusion('unmatched'), false);
});

test('separates Evidence Confidence (VERIFIED / LIKELY / UNCERTAIN) independently from accessibility colour', () => {
  const verified = deriveEvidenceConfidence({
    waysInspected: 5,
    verifiedRestrictionsCount: 1,
    evidenceCoveragePercent: 70,
  });
  assert.equal(verified.confidence, 'VERIFIED');
  assert.match(verified.claimScopeNote, /does not imply full physical inspection/i);

  const likely = deriveEvidenceConfidence({
    waysInspected: 4,
    verifiedRestrictionsCount: 0,
    evidenceCoveragePercent: 55,
  });
  assert.equal(likely.confidence, 'LIKELY');

  const uncertainMissing = deriveEvidenceConfidence({
    waysInspected: 0,
    verifiedRestrictionsCount: 0,
    evidenceCoveragePercent: 0,
  });
  assert.equal(uncertainMissing.confidence, 'UNCERTAIN');

  const uncertainStale = deriveEvidenceConfidence({
    waysInspected: 10,
    verifiedRestrictionsCount: 2,
    evidenceCoveragePercent: 95,
    hasConflictingOrStaleEvidence: true,
  });
  assert.equal(uncertainStale.confidence, 'UNCERTAIN');
});
