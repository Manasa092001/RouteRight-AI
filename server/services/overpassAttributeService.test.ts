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
    assert.ok(
      res.missingAttributes.some((m) => /width/i.test(m)),
      'Must transparently report missing OSM width tag rather than fabricating dimensions',
    );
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

test('controlled demo gives Motorcycle 3+ compatible routes with shortest teal and alternatives blue (never greyed out)', async () => {
  const { DEMO_ROAD_NODES } = await import('./demoRoadNetwork');
  const { computeVehicleAwareRoutes } = await import('./vehicleRoutingEngine');
  const origin = DEMO_ROAD_NODES.find((n) => n.id === 'central-hub')!;
  const dest = DEMO_ROAD_NODES.find((n) => n.id === 'district-hospital')!;

  const bike = computeVehicleAwareRoutes({
    vehicle: 'bike',
    originNode: origin,
    destinationNode: dest,
    intelligence: { aiObservations: [], humanFeedback: [], fieldReports: [] },
  });

  assert.ok(bike.candidateRoutes.length >= 3, 'Motorcycle must have at least 3 compatible routes in controlled demo');
  assert.equal(bike.candidateRoutes[0].status, 'recommended');
  assert.equal(bike.candidateRoutes[0].mapColor, 'teal');
  assert.equal(bike.candidateRoutes[1].status, 'alternative');
  assert.equal(bike.candidateRoutes[1].mapColor, 'blue');
  assert.equal(bike.candidateRoutes[2].status, 'alternative');
  assert.equal(bike.candidateRoutes[2].mapColor, 'blue');
  assert.ok(
    bike.candidateRoutes[0].totalDistanceKm <= bike.candidateRoutes[1].totalDistanceKm,
    'Shortest compatible route must be recommended first for Motorcycle',
  );
});
