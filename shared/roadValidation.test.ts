/**
 * Purpose: Deterministic unit tests for RouteRight AI schema validation,
 * non-road image rejection, ambulance safety invariants, and AI vs. human
 * feedback separation.
 * Use cases: Run via `npx --yes tsx --test shared/roadValidation.test.ts`
 * before visual verification and after logic changes.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MANDATORY_AMBULANCE_NOTICE,
  deriveVerificationStatus,
  getLatestHumanCorrectionsByVehicle,
  parseAndValidateGeminiRoadResponse,
  summarizeAiStatuses,
} from './roadValidation';
import type { AiRoadObservationRecord, HumanFeedbackRecord } from './roadTypes';

test('parses valid road response and orders all 6 vehicle assessments', () => {
  const raw = JSON.stringify({
    isRoadImage: true,
    rejectionReason: null,
    sceneSummary: 'Narrow paved residential lane with two scooters parked on the left side.',
    roadCharacter: 'Single-lane older urban street between concrete walls.',
    surfaceCondition: 'Intact asphalt with minor patched edges.',
    turningAndVisibility: 'Slight bend ahead limits long-range visibility.',
    confidence: 'high',
    hazards: [
      {
        category: 'parked_vehicles',
        title: 'Parked two-wheelers along left curb',
        severity: 'moderate',
        evidence: 'Two scooters occupy the left edge of the lane.',
        temporaryFactor: true,
      },
    ],
    vehicleAssessments: [
      {
        vehicle: 'car',
        status: 'amber',
        reason: 'Tight width near parked scooters.',
        driverWarning: 'Fold mirrors and proceed slowly.',
      },
      {
        vehicle: 'bike',
        status: 'green',
        reason: 'Clear central path for two-wheelers.',
        driverWarning: 'Watch for pedestrians stepping from doorways.',
      },
      {
        vehicle: 'auto',
        status: 'green',
        reason: 'Enough clearance along the central asphalt strip.',
        driverWarning: 'Slow down near the parked scooters.',
      },
      {
        vehicle: 'bus',
        status: 'red',
        reason: 'Buildings and walls make the corridor too narrow for buses.',
        driverWarning: 'Use an alternate main road.',
      },
      {
        vehicle: 'truck',
        status: 'red',
        reason: 'Tight lane width and low overhead wires block heavy trucks.',
        driverWarning: 'Avoid entering with heavy commercial vehicles.',
      },
      {
        vehicle: 'ambulance',
        status: 'amber',
        reason: 'Tight clearance beside parked scooters; may slow emergency passage.',
        driverWarning: 'Verify live clearance ahead before dispatch.',
      },
    ],
  });

  const result = parseAndValidateGeminiRoadResponse(raw, 1);
  assert.equal(result.isRoadImage, true);
  assert.equal(result.vehicleAssessments.length, 6);
  assert.deepEqual(
    result.vehicleAssessments.map((v) => v.vehicle),
    ['bike', 'auto', 'car', 'bus', 'truck', 'ambulance'],
  );
  assert.equal(result.ambulanceSafetyNotice, MANDATORY_AMBULANCE_NOTICE);
});

test('handles non-road image rejection cleanly without fabricating vehicle scores', () => {
  const raw = JSON.stringify({
    isRoadImage: false,
    rejectionReason: 'The image shows an indoor coffee cup and pastry on a wooden table, not a road.',
    sceneSummary: 'Indoor cafe table with a cappuccino and croissant.',
    confidence: 'high',
    hazards: [],
    vehicleAssessments: [
      {
        vehicle: 'car',
        status: 'green',
        reason: 'Should be stripped for non-road images.',
        driverWarning: 'None',
      },
    ],
  });

  const result = parseAndValidateGeminiRoadResponse(raw, 1);
  assert.equal(result.isRoadImage, false);
  assert.equal(result.vehicleAssessments.length, 0);
  assert.equal(result.hazards.length, 0);
  assert.match(result.rejectionReason ?? '', /coffee cup/i);
});

test('enforces ambulance safety guardrail when high-severity hazard exists or text is overconfident', () => {
  const raw = JSON.stringify({
    isRoadImage: true,
    sceneSummary: 'Road partially blocked by deep flooded pothole and construction cones.',
    confidence: 'medium',
    hazards: [
      {
        category: 'road_damage',
        title: 'Deep water-filled pothole',
        severity: 'high',
        evidence: 'Broken tarmac spans half the carriageway.',
        temporaryFactor: false,
      },
    ],
    vehicleAssessments: [
      {
        vehicle: 'ambulance',
        status: 'green',
        reason: 'Guaranteed safe for an ambulance to pass quickly.',
        driverWarning: 'Drive normally.',
      },
    ],
  });

  const result = parseAndValidateGeminiRoadResponse(raw, 1);
  const ambulance = result.vehicleAssessments.find((v) => v.vehicle === 'ambulance');
  assert.ok(ambulance);
  assert.equal(ambulance.status, 'amber');
  assert.doesNotMatch(ambulance.reason, /guaranteed/i);
  assert.match(ambulance.driverWarning, /verify/i);
});

test('keeps AI observations separate from latest human feedback overrides', () => {
  const feedback: HumanFeedbackRecord[] = [
    {
      id: 'fb-1',
      observationId: 'obs-1',
      createdAt: '2026-11-20T09:00:00.000Z',
      vehicle: 'car',
      originalAiStatus: 'amber',
      correctedStatus: 'green',
      supportingObservation: 'Small hatchback passed cleanly yesterday morning.',
      contributorName: 'Ravi',
      verificationContext: 'local_driver',
    },
    {
      id: 'fb-2',
      observationId: 'obs-1',
      createdAt: '2026-11-25T14:30:00.000Z',
      vehicle: 'car',
      originalAiStatus: 'amber',
      correctedStatus: 'red',
      supportingObservation: 'Temporary pipe trench opened near the corner today.',
      contributorName: 'Meera',
      verificationContext: 'resident',
    },
  ];

  const latest = getLatestHumanCorrectionsByVehicle('obs-1', feedback);
  assert.equal(latest.car?.id, 'fb-2');
  assert.equal(latest.car?.correctedStatus, 'red');
  assert.equal(latest.car?.originalAiStatus, 'amber');

  const obs: AiRoadObservationRecord = {
    id: 'obs-1',
    createdAt: '2026-11-20T08:00:00.000Z',
    roadLabel: 'Market Cross Lane',
    areaContext: 'Old Town',
    imageHash: 'abc123',
    modelName: 'gemini-4-hydrogen',
    cachedHit: false,
    images: [],
    aiResult: parseAndValidateGeminiRoadResponse(
      JSON.stringify({
        isRoadImage: true,
        sceneSummary: 'Narrow market street.',
        vehicleAssessments: [
          { vehicle: 'bike', status: 'green', reason: 'Clear', driverWarning: 'Slow down' },
          { vehicle: 'auto', status: 'green', reason: 'Clear', driverWarning: 'Slow down' },
          { vehicle: 'car', status: 'amber', reason: 'Tight', driverWarning: 'Watch mirrors' },
          { vehicle: 'bus', status: 'red', reason: 'Too narrow', driverWarning: 'Avoid' },
          { vehicle: 'truck', status: 'red', reason: 'Too narrow', driverWarning: 'Avoid' },
          { vehicle: 'ambulance', status: 'amber', reason: 'Tight turn', driverWarning: 'Verify live access' },
        ],
      }),
      1,
    ),
  };

  const counts = summarizeAiStatuses(obs);
  assert.deepEqual(counts, { green: 2, amber: 2, red: 2 });
});

test('prevents confusing motorcycles/scooters with bicycles and never assumes unsigned highway bans', () => {
  const raw = JSON.stringify({
    isRoadImage: true,
    sceneSummary: 'Wide multilane divided asphalt highway with clear markings and no restriction signs.',
    roadCharacter: 'Multi-lane divided highway',
    surfaceCondition: 'Smooth asphalt',
    turningAndVisibility: 'Clear long-range straight sightline',
    confidence: 'high',
    hazards: [],
    vehicleAssessments: [
      {
        vehicle: 'bike',
        status: 'red',
        reason: 'Bicycles are not allowed on fast multilane highways.',
        driverWarning: 'Cyclists should use side paths.',
        dimensions: {
          physicalAccessibility: { status: 'green', summary: 'Wide smooth lanes.' },
          legalAccessibility: { status: 'red', summary: 'Assumed highway ban for bikes.' },
          operationalSafety: { status: 'amber', summary: 'High-speed traffic.' },
        },
      },
    ],
  });

  const result = parseAndValidateGeminiRoadResponse(raw, 1);
  const motorcycle = result.vehicleAssessments.find((v) => v.vehicle === 'bike');
  assert.ok(motorcycle);
  assert.notEqual(motorcycle.status, 'red');
  assert.doesNotMatch(motorcycle.reason, /\bbicycles?\b/i);
  assert.equal(motorcycle.dimensions?.legalAccessibility.status, 'amber');
  assert.ok((motorcycle.supportingEvidence?.length ?? 0) > 0);
  assert.ok((motorcycle.missingInformation?.length ?? 0) > 0);
  assert.ok((motorcycle.verificationRequirements?.length ?? 0) > 0);
});

test('does not blanket-reject smaller vehicles solely due to parked vehicles or overhead wires', () => {
  const raw = JSON.stringify({
    isRoadImage: true,
    sceneSummary: 'Two-lane neighborhood street with parked cars along one curb and overhead utility wires.',
    roadCharacter: 'Neighborhood street',
    surfaceCondition: 'Paved asphalt',
    turningAndVisibility: 'Straight street with moderate sightline',
    confidence: 'medium',
    hazards: [
      {
        category: 'parked_vehicles',
        title: 'Parked cars along right edge',
        severity: 'moderate',
        evidence: 'Three cars parked parallel on the right curb.',
        temporaryFactor: true,
      },
      {
        category: 'overhead_wires',
        title: 'Overhead utility cables',
        severity: 'low',
        evidence: 'Utility lines cross high above the street.',
        temporaryFactor: false,
      },
    ],
    vehicleAssessments: [
      {
        vehicle: 'car',
        status: 'red',
        reason: 'Parked vehicles and overhead wires are present.',
        driverWarning: 'Avoid street.',
      },
    ],
  });

  const result = parseAndValidateGeminiRoadResponse(raw, 1);
  const car = result.vehicleAssessments.find((v) => v.vehicle === 'car');
  assert.ok(car);
  assert.equal(car.status, 'amber');
  assert.match(car.reason, /Needs Verification/i);
});

test('derives verification status cleanly while keeping AI and human records separate', () => {
  const baseObs: AiRoadObservationRecord = {
    id: 'scan-v2-1',
    createdAt: '2026-11-27T18:00:00.000Z',
    roadLabel: 'Highway 44',
    areaContext: 'Outer Ring',
    imageHash: 'deadbeef1234',
    modelName: 'gemini-4-neon',
    modelsUsed: ['gemini-decision-1', 'gemini-4-neon'],
    cachedHit: false,
    images: [],
    aiResult: parseAndValidateGeminiRoadResponse(
      JSON.stringify({
        isRoadImage: true,
        sceneSummary: 'Wide highway.',
        confidence: 'high',
        vehicleAssessments: [],
      }),
      1,
    ),
  };

  assert.equal(deriveVerificationStatus(baseObs, []), 'ai_screened');

  const feedback: HumanFeedbackRecord[] = [
    {
      id: 'fb-10',
      observationId: 'scan-v2-1',
      createdAt: '2026-11-27T19:00:00.000Z',
      vehicle: 'car',
      originalAiStatus: 'amber',
      correctedStatus: 'green',
      supportingObservation: 'Confirmed clear passage.',
      contributorName: 'Driver A',
      verificationContext: 'local_driver',
    },
  ];

  assert.equal(deriveVerificationStatus(baseObs, feedback), 'human_disputed');
});
