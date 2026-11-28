/**
 * Purpose: Unit tests for Intelligent Place Search normalization, progressive query fallback
 * (including the exact Rio Business Park address), SSRF-safe Google Maps link import,
 * coordinate parsing, and official Google Maps waypoint handoff URLs.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExternalNavigationLinks } from './osmRoutingProvider';
import {
  buildProgressiveSearchQueries,
  extractFromMapUrl,
  parseDirectCoordinates,
  validateAllowedMapUrl,
} from './placeSearchService';

test('normalizes complex Indian addresses like Rio Business Park with progressive fallback queries', () => {
  const rioAddress =
    'Rio Business Park, Mahadevapura Village, Krishnarajapuram Hobli, Bengaluru East, Karnataka 560037';
  const queries = buildProgressiveSearchQueries(rioAddress);

  assert.ok(queries.length >= 4, 'Should generate progressive normalized fallback queries');
  assert.equal(queries[0], rioAddress);
  assert.ok(
    queries.some((q) => /Rio Business Park, Mahadevapura, Bengaluru/i.test(q)),
    'Should strip Hobli/Village/East noise to produce "Rio Business Park, Mahadevapura, Bengaluru"',
  );
  assert.ok(
    queries.some((q) => /Mahadevapura, Bengaluru, 560037/i.test(q)),
    'Should include locality + city + postal code fallback',
  );
});

test('parses direct coordinates safely and rejects invalid coordinates', () => {
  assert.deepEqual(parseDirectCoordinates('12.9912, 77.6951'), { lat: 12.9912, lng: 77.6951 });
  assert.equal(parseDirectCoordinates('95.0, 77.0'), null);
  assert.equal(parseDirectCoordinates('Rio Business Park'), null);
});

test('enforces strict SSRF allowlist on map links and extracts coordinates & place names', () => {
  assert.throws(() => validateAllowedMapUrl('http://127.0.0.1:3000/admin'));
  assert.throws(() => validateAllowedMapUrl('http://169.254.169.254/latest/meta-data/'));
  assert.throws(() => validateAllowedMapUrl('https://evil.example.com/maps?q=12.9,77.6'));
  assert.doesNotThrow(() => validateAllowedMapUrl('https://maps.app.goo.gl/xyz123'));

  // Google Maps place URL with exact !3d...!4d... pin coordinates
  const placeUrl =
    'https://www.google.com/maps/place/Rio+Business+Park/@12.99124,77.69512,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d12.99155!4d77.69544!16s%2Fg%2F11test';
  const parsedPlace = extractFromMapUrl(placeUrl);
  assert.equal(parsedPlace.placeName, 'Rio Business Park');
  assert.deepEqual(parsedPlace.coordinates, { lat: 12.99155, lng: 77.69544 });

  // Coordinate-based Google Maps URL
  const coordUrl = 'https://maps.google.com/?q=12.9716,77.5946';
  const parsedCoord = extractFromMapUrl(coordUrl);
  assert.deepEqual(parsedCoord.coordinates, { lat: 12.9716, lng: 77.5946 });

  // Directions URL
  const dirUrl = 'https://www.google.com/maps/dir/MG+Road/Indiranagar/@12.978,77.64,14z';
  const parsedDir = extractFromMapUrl(dirUrl);
  assert.equal(parsedDir.placeName, 'Indiranagar');
  assert.deepEqual(parsedDir.coordinates, { lat: 12.978, lng: 77.64 });
});

test('builds official Google Maps handoff URL with travelmode, waypoints, and disclaimer', () => {
  const geom = [
    { lat: 12.9756, lng: 77.6066 },
    { lat: 12.978, lng: 77.62 },
    { lat: 12.982, lng: 77.64 },
    { lat: 12.985, lng: 77.66 },
    { lat: 12.988, lng: 77.68 },
    { lat: 12.9915, lng: 77.6954 },
  ];
  const bikeLinks = buildExternalNavigationLinks(geom[0], geom[5], 'bike', geom);
  assert.match(bikeLinks.externalMapsHandoffUrl, /travelmode=two-wheeler/);
  assert.match(bikeLinks.externalMapsHandoffUrl, /waypoints=/);
  assert.match(bikeLinks.googleMapsWarning, /may recalculate/i);

  const busLinks = buildExternalNavigationLinks(geom[0], geom[5], 'bus', geom);
  assert.match(busLinks.externalMapsHandoffUrl, /travelmode=driving/);
});
