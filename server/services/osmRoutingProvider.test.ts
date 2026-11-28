/**
 * Purpose: Unit tests for the real-world OpenStreetMap (OSRM) Vehicle Accessibility
 * Intelligence Layer evaluator.
 * Covers: dynamic vehicle-dependent ranking on real-world OSRM candidate routes,
 * provenance separation (verifiedRestrictions vs aiPredictions vs unknownConditions),
 * turn-by-turn step generation, and external navigation handoff links.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import type { RoadNetworkNode } from '../../shared/navigationTypes';
import type { FieldRoadReportRecord, RoadIntelligenceSnapshot } from '../../shared/roadTypes';
import { evaluateRealWorldOsmRoutes, type OsrmRoute } from './osmRoutingProvider';

const origin: RoadNetworkNode = {
  id: 'osm-origin',
  name: 'MG Road',
  area: 'Bengaluru',
  kind: 'hub',
  coordinates: { lat: 12.9756, lng: 77.6066 },
  description: 'MG Road, Bengaluru',
};

const destination: RoadNetworkNode = {
  id: 'osm-dest',
  name: 'Indiranagar',
  area: 'Bengaluru',
  kind: 'hub',
  coordinates: { lat: 12.9784, lng: 77.6408 },
  description: 'Indiranagar, Bengaluru',
};

const SAMPLE_OSRM_ROUTES: OsrmRoute[] = [
  {
    distance: 4100, // Shorter 4.1 km route through narrow market lane & bridge
    duration: 600,
    geometry: {
      type: 'LineString',
      coordinates: [
        [77.6066, 12.9756],
        [77.624, 12.976],
        [77.6408, 12.9784],
      ],
    },
    legs: [
      {
        summary: 'Old Bazaar Lane & Canal Bridge',
        distance: 4100,
        duration: 600,
        steps: [
          {
            name: 'Old Bazaar Lane',
            distance: 1800,
            duration: 280,
            maneuver: { type: 'turn', modifier: 'sharp right', location: [77.615, 12.976] },
          },
          {
            name: 'Canal Underpass Bridge',
            distance: 2300,
            duration: 320,
            maneuver: { type: 'continue', location: [77.63, 12.977] },
          },
        ],
      },
    ],
  },
  {
    distance: 5200, // Longer 5.2 km route via wide arterial highway
    duration: 660,
    geometry: {
      type: 'LineString',
      coordinates: [
        [77.6066, 12.9756],
        [77.625, 12.985],
        [77.6408, 12.9784],
      ],
    },
    legs: [
      {
        summary: 'Outer Ring Road Highway',
        distance: 5200,
        duration: 660,
        steps: [
          {
            name: 'Outer Ring Road',
            ref: 'NH44',
            distance: 5200,
            duration: 660,
            maneuver: { type: 'depart', location: [77.6066, 12.9756] },
          },
        ],
      },
    ],
  },
];

const EMPTY_INTEL: RoadIntelligenceSnapshot = {
  aiObservations: [],
  humanFeedback: [],
  fieldReports: [],
};

test('OSRM real-world evaluator dynamically picks shorter route for Motorcycle and arterial highway for Bus/Truck', () => {
  const bike = evaluateRealWorldOsmRoutes({
    vehicle: 'bike',
    originNode: origin,
    destinationNode: destination,
    osrmRoutes: SAMPLE_OSRM_ROUTES,
    intelligence: EMPTY_INTEL,
  });
  assert.ok(bike.recommendedRoute);
  assert.match(bike.recommendedRoute.corridorName, /Old Bazaar Lane/i);
  assert.ok((bike.recommendedRoute.turnByTurnSteps?.length ?? 0) >= 2);
  assert.ok(bike.recommendedRoute.externalNavigationLinks?.openStreetMapUrl.includes('openstreetmap.org'));

  const bus = evaluateRealWorldOsmRoutes({
    vehicle: 'bus',
    originNode: origin,
    destinationNode: destination,
    osrmRoutes: SAMPLE_OSRM_ROUTES,
    intelligence: EMPTY_INTEL,
  });
  assert.ok(bus.recommendedRoute);
  assert.match(
    bus.recommendedRoute.corridorName,
    /Outer Ring Road/i,
    'Bus should dynamically prefer Outer Ring Road Highway over narrow bazaar lane & unverified bridge',
  );

  // Narrow lane route should surface unknownConditions without fabricating lane widths
  const bazaarAlt = bus.candidateRoutes.find((r) => /Old Bazaar Lane/i.test(r.corridorName));
  assert.ok(bazaarAlt);
  assert.ok((bazaarAlt.unknownConditions?.length ?? 0) > 0);
});

test('OSRM evaluator excludes route on corroborated community field report and separates verifiedRestrictions', () => {
  const blockingReport: FieldRoadReportRecord = {
    id: 'rep-osm-1',
    createdAt: new Date().toISOString(),
    roadLabel: 'Old Bazaar Lane',
    areaContext: 'Bengaluru',
    reportedBy: 'Local Commuter',
    observedHazards: ['obstacles'],
    vehicleGuidance: {
      bike: 'red',
      auto: 'red',
      car: 'red',
      bus: 'red',
      truck: 'red',
      ambulance: 'red',
    },
    fieldNotes: 'Road closed for water pipeline excavation.',
    temporaryCondition: true,
  };

  const result = evaluateRealWorldOsmRoutes({
    vehicle: 'car',
    originNode: origin,
    destinationNode: destination,
    osrmRoutes: SAMPLE_OSRM_ROUTES,
    intelligence: {
      aiObservations: [],
      humanFeedback: [],
      fieldReports: [blockingReport],
    },
  });

  assert.ok(result.recommendedRoute);
  assert.match(result.recommendedRoute.corridorName, /Outer Ring Road/i);
  assert.equal(result.excludedRoutes.length, 1);
  assert.ok((result.excludedRoutes[0].verifiedRestrictions?.length ?? 0) > 0);
});
