/**
 * Purpose: Unit tests for Phase 3 Vehicle-Aware Routing Engine, Evidence Matching,
 * Restriction Handling, Vehicle Switching, Emergency Last-Mile Access, and Route Explanation.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AiRoadObservationRecord,
  FieldRoadReportRecord,
  HumanFeedbackRecord,
  RoadIntelligenceSnapshot,
} from '../../shared/roadTypes';
import { DEMO_ROAD_NODES } from './demoRoadNetwork';
import { buildDeterministicRouteExplanation } from './geminiRouteExplainer';
import {
  classifyEvidenceFreshness,
  computeVehicleAwareRoutes,
  resolveNetworkNode,
} from './vehicleRoutingEngine';

const EMPTY_INTELLIGENCE: RoadIntelligenceSnapshot = {
  aiObservations: [],
  humanFeedback: [],
  fieldReports: [],
};

const centralHub = DEMO_ROAD_NODES.find((n) => n.id === 'central-hub')!;
const districtHospital = DEMO_ROAD_NODES.find((n) => n.id === 'district-hospital')!;
const heritageClinic = DEMO_ROAD_NODES.find((n) => n.id === 'heritage-clinic')!;

test('vehicle switching dynamically recalculates routes for Motorcycle, Car, Bus, and Truck', () => {
  const bikeResult = computeVehicleAwareRoutes({
    vehicle: 'bike',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: EMPTY_INTELLIGENCE,
  });
  assert.ok(bikeResult.recommendedRoute, 'Motorcycle should have a recommended route');
  assert.match(
    bikeResult.recommendedRoute.corridorName,
    /Old Market Narrow Lane/i,
    'Motorcycle should dynamically pick the shorter compatible Old Market Narrow Lane route',
  );
  assert.equal(bikeResult.excludedRoutes.length, 0);

  const carResult = computeVehicleAwareRoutes({
    vehicle: 'car',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: EMPTY_INTELLIGENCE,
  });
  assert.ok(carResult.recommendedRoute, 'Car should have a recommended route');
  assert.match(
    carResult.recommendedRoute.corridorName,
    /Old Canal Bridge Avenue/i,
    'Car should dynamically exclude narrow lane and pick Old Canal Bridge Avenue',
  );
  assert.ok(
    carResult.excludedRoutes.some((r) => /Old Market Narrow Lane/i.test(r.corridorName)),
    'Old Market Narrow Lane must be excluded for Car',
  );

  const busResult = computeVehicleAwareRoutes({
    vehicle: 'bus',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: EMPTY_INTELLIGENCE,
  });
  assert.ok(busResult.recommendedRoute, 'Bus should have a recommended route');
  assert.match(
    busResult.recommendedRoute.corridorName,
    /Wider Bypass|North Ring/i,
    'Bus should dynamically recommend Wider Bypass (Green) over Narrow Road (Red) and Main Road (Orange)',
  );
  assert.equal(busResult.recommendedRoute.accessibilityStatus, 'green');
  const busMainRoad = busResult.candidateRoutes.find((r) => /Main Road/i.test(r.corridorName));
  assert.equal(busMainRoad?.accessibilityStatus, 'orange', 'Main Road must be Orange (caution) for Bus');

  const truckResult = computeVehicleAwareRoutes({
    vehicle: 'truck',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: EMPTY_INTELLIGENCE,
  });
  assert.ok(truckResult.recommendedRoute, 'Truck should have a recommended route');
  assert.match(truckResult.recommendedRoute.corridorName, /Wider Bypass|North Ring/i);
  assert.equal(truckResult.recommendedRoute.accessibilityStatus, 'green');
  assert.ok(
    truckResult.excludedRoutes.some((r) => /Main Road/i.test(r.corridorName)),
    'Main Road (Old Canal Bridge) must be Red/Excluded for Truck',
  );
});

test('new field road report dynamically triggers route re-ranking for Car', () => {
  const blockingReport: FieldRoadReportRecord = {
    id: 'rep-live-flood',
    createdAt: new Date().toISOString(),
    roadLabel: 'Old Canal Bridge Avenue',
    areaContext: 'Midtown Canal',
    reportedBy: 'Field Tester',
    observedHazards: ['surface_water', 'obstacles'],
    vehicleGuidance: {
      bike: 'amber',
      auto: 'red',
      car: 'red',
      bus: 'red',
      truck: 'red',
      ambulance: 'red',
    },
    fieldNotes: 'Temporary waterlogging and barricade blocking Old Canal Bridge Avenue.',
    temporaryCondition: true,
  };

  const result = computeVehicleAwareRoutes({
    vehicle: 'car',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: {
      aiObservations: [],
      humanFeedback: [],
      fieldReports: [blockingReport],
    },
  });

  assert.ok(result.recommendedRoute, 'Car should still find an alternative route');
  assert.match(
    result.recommendedRoute.corridorName,
    /North Ring/i,
    'Car should dynamically reroute to North Ring Arterial after Old Canal Bridge is blocked',
  );
  assert.ok(
    result.excludedRoutes.some((r) => /Old Canal Bridge Avenue/i.test(r.corridorName)),
    'Old Canal Bridge Avenue should now be excluded for Car',
  );
  assert.equal(result.matchedRecordsCount, 1);
});

test('coordinate-matched AI observation and human feedback override integrate cleanly without matching unrelated photos', () => {
  const matchedObservation: AiRoadObservationRecord = {
    id: 'scan-canal-01',
    createdAt: new Date().toISOString(),
    roadLabel: 'Old Canal Bridge Avenue',
    areaContext: 'Midtown Canal',
    imageHash: 'hash-1',
    modelName: 'gemini-4-neon',
    modelsUsed: ['gemini-decision-1', 'gemini-4-neon'],
    coordinates: {
      latitude: 12.9694,
      longitude: 77.6098,
      source: 'user_supplied',
    },
    cachedHit: false,
    images: [],
    aiResult: {
      isRoadImage: true,
      rejectionReason: null,
      sceneSummary: 'Bridge deck with temporary debris.',
      roadCharacter: 'Two-lane bridge',
      surfaceCondition: 'Wet pavement',
      turningAndVisibility: 'Clear',
      confidence: 'high',
      imageCountAnalyzed: 1,
      hazards: [
        {
          category: 'obstacles',
          title: 'Fallen branches on deck',
          severity: 'moderate',
          evidence: 'Branches occupy outer shoulder.',
          temporaryFactor: true,
        },
      ],
      vehicleAssessments: [
        { vehicle: 'bike', status: 'green', reason: 'Clear', driverWarning: 'Watch shoulder' },
        { vehicle: 'auto', status: 'green', reason: 'Clear', driverWarning: 'Watch shoulder' },
        { vehicle: 'car', status: 'amber', reason: 'Tight around branches', driverWarning: 'Slow down' },
        { vehicle: 'bus', status: 'red', reason: 'Restricted', driverWarning: 'Avoid' },
        { vehicle: 'truck', status: 'red', reason: 'Restricted', driverWarning: 'Avoid' },
        { vehicle: 'ambulance', status: 'amber', reason: 'Verify live clearance', driverWarning: 'Confirm' },
      ],
      ambulanceSafetyNotice: 'Verify live clearance.',
      limitationsNote: 'Visual guidance only.',
    },
  };

  const unrelatedObservation: AiRoadObservationRecord = {
    ...matchedObservation,
    id: 'scan-unrelated-99',
    roadLabel: 'Random Distant Highway',
    areaContext: 'Far Away City',
    coordinates: {
      latitude: 28.6139,
      longitude: 77.209,
      source: 'user_supplied',
    },
  };

  const humanCorrection: HumanFeedbackRecord = {
    id: 'fb-canal-01',
    observationId: 'scan-canal-01',
    createdAt: new Date().toISOString(),
    vehicle: 'car',
    originalAiStatus: 'amber',
    correctedStatus: 'red',
    supportingObservation: 'Fallen tree now completely blocks car lane on Old Canal Bridge Avenue.',
    contributorName: 'Local Driver',
    verificationContext: 'local_driver',
  };

  const result = computeVehicleAwareRoutes({
    vehicle: 'car',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: {
      aiObservations: [matchedObservation, unrelatedObservation],
      humanFeedback: [humanCorrection],
      fieldReports: [],
    },
  });

  // Unrelated distant photo must NOT match any segment; only human override on scan-canal-01 matches
  assert.equal(result.matchedRecordsCount, 1);
  assert.ok(
    result.excludedRoutes.some(
      (r) =>
        /Old Canal Bridge Avenue/i.test(r.corridorName) &&
        r.exclusionReasons.some((reason) => /Human field verification/i.test(reason)),
    ),
    'Human feedback override should exclude Old Canal Bridge Avenue for Car',
  );
});

test('inaccessible destination reports verificationRequired and identifies supported last-mile staging point for Ambulance', () => {
  const result = computeVehicleAwareRoutes({
    vehicle: 'ambulance',
    originNode: centralHub,
    destinationNode: heritageClinic,
    intelligence: EMPTY_INTELLIGENCE,
  });

  assert.equal(result.recommendedRoute, null, 'Must not recommend an unsafe route into narrow stone alley');
  assert.equal(result.verificationRequired, true);
  assert.ok(result.verificationReason, 'Must provide a clear verification reason');
  assert.ok(result.lastMileAccessPoints.length >= 1, 'Must identify supported last-mile staging point');
  assert.equal(result.lastMileAccessPoints[0].nodeId, 'civic-center');
  assert.equal(result.lastMileAccessPoints[0].remainingDistanceKm, 0.35);
  assert.ok(result.ambulanceGuidance, 'Must include ambulance-specific guidance');
  assert.match(
    result.ambulanceGuidance.mandatorySafetyNotice,
    /never|not|verify|confirm/i,
    'Ambulance guidance must never guarantee emergency safety',
  );

  const fallbackExplanation = buildDeterministicRouteExplanation({
    vehicle: 'ambulance',
    origin: centralHub,
    destination: heritageClinic,
    result,
  });
  assert.equal(fallbackExplanation.source, 'deterministic_fallback');
  assert.ok(fallbackExplanation.keyWarnings.length > 0);
});

test('reports evidence coverage and unverified segments transparently and classifies freshness', () => {
  const now = Date.now();
  assert.equal(classifyEvidenceFreshness(new Date(now - 2 * 3600_000).toISOString(), now), 'fresh');
  assert.equal(classifyEvidenceFreshness(new Date(now - 3 * 86400_000).toISOString(), now), 'recent');
  assert.equal(classifyEvidenceFreshness(new Date(now - 14 * 86400_000).toISOString(), now), 'aging');
  assert.equal(classifyEvidenceFreshness(new Date(now - 45 * 86400_000).toISOString(), now), 'stale');
  assert.equal(classifyEvidenceFreshness(undefined, now), 'unverified');

  const result = computeVehicleAwareRoutes({
    vehicle: 'car',
    originNode: centralHub,
    destinationNode: DEMO_ROAD_NODES.find((n) => n.id === 'south-depot')!,
    intelligence: EMPTY_INTELLIGENCE,
  });

  const routeWithUnverified = result.candidateRoutes.find((r) => r.unverifiedSegmentCount > 0);
  assert.ok(routeWithUnverified, 'At least one alternative route should transparently surface unverified segments');
  assert.ok(routeWithUnverified.evidenceCoveragePercent < 100);
  assert.ok(routeWithUnverified.unverifiedSegments.length > 0);

  // Manual text & coordinate node resolution
  assert.equal(resolveNetworkNode({ text: 'District General Hospital' })?.id, 'district-hospital');
  assert.equal(
    resolveNetworkNode({ coordinates: { lat: 12.9717, lng: 77.5947 } })?.id,
    'central-hub',
  );
});

test('proximity alone (without corroborated road identity) is treated as advisory and never hard-excludes a segment', () => {
  const uncorroboratedNearbyPhoto: AiRoadObservationRecord = {
    id: 'scan-proximity-only',
    createdAt: new Date().toISOString(),
    roadLabel: 'Unlabelled Nearby Photo',
    areaContext: 'Unknown Side Street',
    imageHash: 'hash-prox',
    modelName: 'gemini-4-neon',
    coordinates: {
      latitude: 12.9694,
      longitude: 77.6098, // Within 120 m of Old Canal Bridge Avenue, but no road-name corroboration
      source: 'user_supplied',
    },
    cachedHit: false,
    images: [],
    aiResult: {
      isRoadImage: true,
      rejectionReason: null,
      sceneSummary: 'Blocked side street.',
      roadCharacter: 'Narrow street',
      surfaceCondition: 'Blocked',
      turningAndVisibility: 'Poor',
      confidence: 'medium',
      imageCountAnalyzed: 1,
      hazards: [],
      vehicleAssessments: [
        { vehicle: 'bike', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
        { vehicle: 'auto', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
        { vehicle: 'car', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
        { vehicle: 'bus', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
        { vehicle: 'truck', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
        { vehicle: 'ambulance', status: 'red', reason: 'Blocked', driverWarning: 'Avoid' },
      ],
      ambulanceSafetyNotice: 'Verify live clearance.',
      limitationsNote: 'Visual guidance only.',
    },
  };

  const result = computeVehicleAwareRoutes({
    vehicle: 'car',
    originNode: centralHub,
    destinationNode: districtHospital,
    intelligence: {
      aiObservations: [uncorroboratedNearbyPhoto],
      humanFeedback: [],
      fieldReports: [],
    },
  });

  // Old Canal Bridge Avenue must NOT be hard-excluded solely from an uncorroborated proximity hit
  const canalRoute = result.candidateRoutes.find((r) => /Old Canal Bridge Avenue/i.test(r.corridorName));
  assert.ok(canalRoute, 'Proximity-only observation must not hard-exclude Old Canal Bridge Avenue');
  const canalSeg = canalRoute.segments.find((s) => s.segmentId === 'seg-canal-bridge')!;
  const advisory = canalSeg.matchedEvidence.find((e) => e.recordId === 'scan-proximity-only');
  assert.equal(advisory?.matchConfidence, 'proximity_advisory');
});
