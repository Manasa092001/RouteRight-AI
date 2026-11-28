/**
 * Purpose: Regression tests for genuine vehicle-specific OSM road attribute evaluation,
 * verified restriction exclusion, identical valid route handling, cache key isolation,
 * and Valhalla polyline decoding.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearOverpassAttributeCache,
  evaluateOsmAttributesForVehicle,
  fetchOsmRoadAttributesForRoutesBatch,
  parseOsmNumericTag,
  seedOverpassSpatialCacheForTest,
  type OsmWayAttributeRecord,
} from './overpassAttributeService';
import {
  buildVehicleRouteCacheKey,
  decodeValhallaPolyline,
} from './valhallaRoutingProvider';

const MIDPOINT = { lat: 12.978, lng: 77.65 };

test('excludes routes with verified OSM restrictions (hgv=no, maxheight, bus=no, motorcycle=no) per vehicle', () => {
  const restrictedWays: OsmWayAttributeRecord[] = [
    {
      id: 101,
      name: 'Low Railway Underpass',
      highway: 'secondary',
      maxheight: '2.8',
      hgv: 'no',
      surface: 'asphalt',
    },
  ];

  const carEval = evaluateOsmAttributesForVehicle({
    vehicle: 'car',
    ways: restrictedWays,
    routeMidpoint: MIDPOINT,
    routeIndex: 0,
  });
  assert.equal(carEval.verifiedExclusions.length, 0, 'Car (1.9 m) should remain allowed under 2.8 m underpass');

  const truckEval = evaluateOsmAttributesForVehicle({
    vehicle: 'truck',
    ways: restrictedWays,
    routeMidpoint: MIDPOINT,
    routeIndex: 0,
  });
  assert.ok(
    truckEval.verifiedExclusions.some((e) => /hgv=no/i.test(e)),
    'Truck must be excluded on hgv=no',
  );
  assert.ok(
    truckEval.verifiedExclusions.some((e) => /maxheight=2\.8/i.test(e)),
    'Truck (4.0 m) must be excluded under maxheight=2.8 m',
  );

  const busEval = evaluateOsmAttributesForVehicle({
    vehicle: 'bus',
    ways: restrictedWays,
    routeMidpoint: MIDPOINT,
    routeIndex: 0,
  });
  assert.ok(
    busEval.verifiedExclusions.some((e) => /maxheight=2\.8/i.test(e)),
    'Bus (3.4 m) must be excluded under maxheight=2.8 m',
  );

  // Motorcycle-restricted expressway
  const noMotoWay: OsmWayAttributeRecord[] = [
    { id: 102, name: 'Restricted Expressway', highway: 'motorway', motorcycle: 'no' },
  ];
  const bikeEval = evaluateOsmAttributesForVehicle({
    vehicle: 'bike',
    ways: noMotoWay,
    routeMidpoint: MIDPOINT,
    routeIndex: 0,
  });
  assert.ok(bikeEval.verifiedExclusions.some((e) => /motorcycle=no/i.test(e)));
});

test('keeps identical valid arterial route compatible for all vehicles and reports unrecorded OSM tags honestly', () => {
  const arterialWays: OsmWayAttributeRecord[] = [
    {
      id: 201,
      name: '100 Feet Road',
      highway: 'primary',
      lanes: '2',
      surface: 'concrete',
      smoothness: 'good',
      oneway: 'yes',
    },
  ];

  for (const v of ['bike', 'auto', 'car', 'bus', 'truck', 'ambulance'] as const) {
    const res = evaluateOsmAttributesForVehicle({
      vehicle: v,
      ways: arterialWays,
      routeMidpoint: MIDPOINT,
      routeIndex: 0,
    });
    assert.equal(res.verifiedExclusions.length, 0, `${v} should not be artificially excluded on clean primary arterial`);
    if (v === 'bike') {
      assert.equal(
        res.missingAttributes.some((m) => /maxheight|maxweight|width/i.test(m)),
        false,
        'Motorcycle must NOT require truck width/height/weight tags',
      );
    } else {
      assert.ok(
        res.missingAttributes.some((m) => /width/i.test(m)),
        'Must transparently report missing OSM width tag rather than fabricating dimensions',
      );
    }
  }
});

test('isolates routing cache keys across vehicles and evidence versions and decodes Valhalla polylines', () => {
  const origin = { lat: 12.974185, lng: 77.612414 };
  const dest = { lat: 12.982585, lng: 77.691756 };

  const bikeKey = buildVehicleRouteCacheKey({
    vehicle: 'bike',
    origin,
    destination: dest,
    evidenceVersion: 'v1',
  });
  const truckKey = buildVehicleRouteCacheKey({
    vehicle: 'truck',
    origin,
    destination: dest,
    evidenceVersion: 'v1',
  });
  const truckKeyV2 = buildVehicleRouteCacheKey({
    vehicle: 'truck',
    origin,
    destination: dest,
    evidenceVersion: 'v2',
  });

  assert.notEqual(bikeKey, truckKey, 'Cache key must isolate vehicle types');
  assert.notEqual(truckKey, truckKeyV2, 'Cache key must isolate evidence versions');

  assert.equal(parseOsmNumericTag('3.5 m'), 3.5);
  assert.equal(parseOsmNumericTag('default'), null);
  assert.equal(parseOsmNumericTag(undefined), null);

  // Decode a valid precision-6 polyline
  const decoded = decodeValhallaPolyline('_p~iF~ps|U_ulLnnqC', 5);
  assert.equal(decoded.length, 2);
  assert.ok(Math.abs(decoded[0].lat - 38.5) < 0.01);
});

test('does not exclude a route based on restrictive OSM tags from a nearby unrelated side street', () => {
  const ways: OsmWayAttributeRecord[] = [
    {
      id: 301,
      name: 'Outer Ring Road',
      highway: 'primary',
      lanes: '4',
      surface: 'asphalt',
      center: { lat: 12.978, lng: 77.65 },
    },
    {
      id: 302,
      name: 'Unrelated Narrow Side Alley',
      highway: 'service',
      hgv: 'no',
      maxheight: '2.1',
      center: { lat: 12.9781, lng: 77.6501 }, // Nearby, but NOT on the route's streets!
    },
  ];

  const truckEval = evaluateOsmAttributesForVehicle({
    vehicle: 'truck',
    ways,
    routeMidpoint: MIDPOINT,
    routeIndex: 0,
    routeStreetNames: ['Outer Ring Road', 'NH44'],
    routeGeometry: [{ lat: 12.978, lng: 77.65 }],
  });

  assert.equal(
    truckEval.verifiedExclusions.length,
    0,
    'Nearby unrelated side alley must NOT cause false exclusion of Outer Ring Road',
  );
  assert.equal(truckEval.waysMatchedToRoute, 1);
});

test('reuses shared spatial OSM evidence cache across multiple vehicle routes sharing the same segments', async () => {
  clearOverpassAttributeCache();
  const sharedPt = { lat: 12.975, lng: 77.61 };
  seedOverpassSpatialCacheForTest(sharedPt, [
    { id: 401, name: 'MG Road', highway: 'primary', lanes: '4', surface: 'asphalt' },
  ]);

  const batchResult = await fetchOsmRoadAttributesForRoutesBatch([
    [sharedPt],
    [sharedPt],
  ]);
  assert.equal(batchResult.length, 2);
  assert.equal(batchResult[0][0].name, 'MG Road');
  assert.equal(batchResult[1][0].name, 'MG Road');
});

test('controlled 3-route demonstration produces exact Traffic Light matrix across all 6 motorized vehicles', async () => {
  const { DEMO_ROAD_NODES } = await import('./demoRoadNetwork');
  const { computeVehicleAwareRoutes } = await import('./vehicleRoutingEngine');
  const origin = DEMO_ROAD_NODES.find((n) => n.id === 'central-hub')!;
  const dest = DEMO_ROAD_NODES.find((n) => n.id === 'district-hospital')!;
  const emptyIntel = { aiObservations: [], humanFeedback: [], fieldReports: [] };

  const expectedMatrix = {
    bike: { A: 'green', B: 'green', C: 'green', rec: 'Route A' },
    auto: { A: 'orange', B: 'green', C: 'green', rec: 'Route B' },
    car: { A: 'red', B: 'green', C: 'green', rec: 'Route B' },
    bus: { A: 'red', B: 'orange', C: 'green', rec: 'Route C' },
    truck: { A: 'red', B: 'red', C: 'green', rec: 'Route C' },
    ambulance: { A: 'red', B: 'orange', C: 'green', rec: 'Route C' },
  } as const;

  for (const [vehicle, exp] of Object.entries(expectedMatrix)) {
    const res = computeVehicleAwareRoutes({
      vehicle: vehicle as keyof typeof expectedMatrix,
      originNode: origin,
      destinationNode: dest,
      intelligence: emptyIntel,
    });
    const all = [...res.candidateRoutes, ...res.excludedRoutes];
    assert.equal(all.length, 3, `${vehicle} must have exactly 3 clean demo routes`);
    const routeA = all.find((r) => r.corridorName.startsWith('Route A'))!;
    const routeB = all.find((r) => r.corridorName.startsWith('Route B'))!;
    const routeC = all.find((r) => r.corridorName.startsWith('Route C'))!;

    assert.equal(routeA.accessibilityStatus, exp.A, `${vehicle} Route A must be ${exp.A}`);
    assert.equal(routeB.accessibilityStatus, exp.B, `${vehicle} Route B must be ${exp.B}`);
    assert.equal(routeC.accessibilityStatus, exp.C, `${vehicle} Route C must be ${exp.C}`);
    assert.ok(
      res.recommendedRoute?.corridorName.startsWith(exp.rec),
      `${vehicle} recommended route must start with ${exp.rec}, got ${res.recommendedRoute?.corridorName}`,
    );
  }
});

test('real-world evaluator classifies clean paved arterial as GREEN for Motorcycle/Auto/Car even when truck height/width/weight tags are missing', async () => {
  const { evaluateRealWorldOsmRoutes } = await import('./osmRoutingProvider');
  const origin = { id: 'o', name: 'MG Road', area: 'BLR', kind: 'hub' as const, coordinates: { lat: 12.974, lng: 77.612 }, description: 'MG Road' };
  const dest = { id: 'd', name: 'Rio Park', area: 'BLR', kind: 'hub' as const, coordinates: { lat: 12.982, lng: 77.691 }, description: 'Rio Park' };
  const route = {
    distance: 11700,
    duration: 2100,
    geometry: { type: 'LineString' as const, coordinates: [[77.612, 12.974], [77.691, 12.982]] as [number, number][] },
    legs: [{ summary: 'Mahatma Gandhi Road, NH44', distance: 11700, duration: 2100, steps: [{ name: 'Mahatma Gandhi Road', distance: 6000, duration: 1000 }, { name: 'NH44', distance: 5700, duration: 1100 }] }],
  };
  const traceWays: OsmWayAttributeRecord[] = [
    { id: 1, name: 'Mahatma Gandhi Road', highway: 'primary', lanes: '2', surface: 'asphalt', exactRouteEdge: true },
    { id: 2, name: 'NH44', highway: 'trunk', lanes: '4', surface: 'asphalt', exactRouteEdge: true },
  ];

  for (const v of ['bike', 'auto', 'car', 'ambulance'] as const) {
    const res = evaluateRealWorldOsmRoutes({
      vehicle: v,
      originNode: origin,
      destinationNode: dest,
      osrmRoutes: [route],
      osmWaysByRoute: [traceWays],
      routingProfileUsed: `valhalla:${v === 'bike' ? 'motorcycle' : 'auto'}`,
      intelligence: { aiObservations: [], humanFeedback: [], fieldReports: [] },
    });
    assert.equal(res.recommendedRoute?.accessibilityStatus, 'green', `${v} on clean paved arterial must be GREEN, not orange`);
  }

  // Heavy vehicle (truck) entering service road with unrecorded clearance -> ORANGE
  const serviceWays: OsmWayAttributeRecord[] = [
    ...traceWays,
    { id: 3, name: 'Local Service Road', highway: 'service', surface: 'asphalt', exactRouteEdge: true },
  ];
  const truckRes = evaluateRealWorldOsmRoutes({
    vehicle: 'truck',
    originNode: origin,
    destinationNode: dest,
    osrmRoutes: [route],
    osmWaysByRoute: [serviceWays],
    routingProfileUsed: 'valhalla:truck',
    intelligence: { aiObservations: [], humanFeedback: [], fieldReports: [] },
  });
  assert.equal(truckRes.recommendedRoute?.accessibilityStatus, 'orange', 'Truck entering local service road with unrecorded clearance should be ORANGE');
});
