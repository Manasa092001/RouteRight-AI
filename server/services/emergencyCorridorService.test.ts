/**
 * Purpose: Comprehensive automated unit tests for Phase 4 Smart Emergency Corridor
 * and Personalized Multilingual Intelligence.
 * Covers: route-aware notification targeting, unrelated road exclusion, drivers behind
 * the ambulance, alert expiration (passed & stale location), journey cancellation,
 * unauthorized & live-emergency activation blocking, multiple independent driver languages
 * (including RTL), translation fallback without mutating saved preference, and live route switching.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveLanguagePack } from '../../shared/i18nCatalog';
import {
  EmergencyCorridorError,
  EmergencyCorridorService,
} from './emergencyCorridorService';
import { renderEmergencyNotificationForLanguage } from './i18nService';

test('blocks unauthorized emergency activation and disables real-world live emergency mode', () => {
  const service = new EmergencyCorridorService();

  // Missing operator token -> 401 UNAUTHORIZED_OPERATOR
  assert.throws(
    () =>
      service.activateJourney({
        mode: 'demonstration',
        originNodeId: 'central-hub',
        destinationNodeId: 'district-hospital',
      }),
    (err: unknown) =>
      err instanceof EmergencyCorridorError &&
      err.statusCode === 401 &&
      err.code === 'UNAUTHORIZED_OPERATOR',
  );

  // Attempting to authorize live_emergency -> 403 REAL_EMERGENCY_DISABLED
  assert.throws(
    () => service.authorizeDemoOperator('Real Dispatch', 'live_emergency'),
    (err: unknown) =>
      err instanceof EmergencyCorridorError &&
      err.statusCode === 403 &&
      err.code === 'REAL_EMERGENCY_DISABLED',
  );

  // Attempting to activate live_emergency even with a demo token -> 403 REAL_EMERGENCY_DISABLED
  const auth = service.authorizeDemoOperator('Demo Unit 01', 'demonstration');
  assert.throws(
    () =>
      service.activateJourney({
        operatorToken: auth.token,
        mode: 'live_emergency',
        originNodeId: 'central-hub',
        destinationNodeId: 'district-hospital',
      }),
    (err: unknown) =>
      err instanceof EmergencyCorridorError &&
      err.statusCode === 403 &&
      err.code === 'REAL_EMERGENCY_DISABLED',
  );
});

test('targets driver ahead on route, excludes unrelated roads and drivers behind ambulance', () => {
  const service = new EmergencyCorridorService();
  const auth = service.authorizeDemoOperator('Demo Unit 01', 'demonstration');
  const now = Date.now();

  const snapshot = service.activateJourney(
    {
      operatorToken: auth.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    now,
  );

  assert.ok(snapshot.activeJourney, 'Active demonstration journey should exist');
  assert.equal(snapshot.activeJourney.status, 'active');

  const ahead = snapshot.targetEvaluations.find((t) => t.driverId === 'driver-ahead')!;
  const unrelated = snapshot.targetEvaluations.find((t) => t.driverId === 'driver-unrelated')!;
  const behind = snapshot.targetEvaluations.find((t) => t.driverId === 'driver-behind')!;

  assert.equal(ahead.shouldAlert, true, 'Driver ahead on ambulance route MUST receive alert');
  assert.equal(ahead.reason, 'alerted_ahead');
  assert.ok(ahead.activeAlert, 'Driver ahead must have an active localized alert payload');
  assert.ok((ahead.distanceAheadKm ?? 0) > 0);
  assert.ok((ahead.etaSeconds ?? 0) > 0);

  assert.equal(unrelated.shouldAlert, false, 'Driver on unrelated road MUST NOT receive alert');
  assert.equal(unrelated.reason, 'unrelated_road');
  assert.equal(unrelated.activeAlert, null);

  assert.equal(behind.shouldAlert, false, 'Driver behind ambulance MUST NOT receive alert');
  assert.equal(behind.reason, 'behind_ambulance');
  assert.equal(behind.activeAlert, null);
});

test('expires alert automatically when ambulance passes driver or when driver location becomes stale', () => {
  const service = new EmergencyCorridorService();
  const auth = service.authorizeDemoOperator('Demo Unit 02', 'demonstration');
  const t0 = Date.now();

  const start = service.activateJourney(
    {
      operatorToken: auth.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    t0,
  );
  const journeyId = start.activeJourney!.journeyId;

  // Move ambulance past Driver A (located at 2.1 + 0.45*2.2 = 3.09 km)
  let current = start;
  for (let i = 1; i <= 6; i++) {
    current = service.advanceAmbulance(
      { operatorToken: auth.token, journeyId, stepKm: 0.55 },
      t0 + i * 5000,
    );
  }

  const aheadAfterPass = current.targetEvaluations.find((t) => t.driverId === 'driver-ahead')!;
  assert.equal(aheadAfterPass.shouldAlert, false, 'Alert must expire once ambulance passes driver');
  assert.equal(aheadAfterPass.reason, 'behind_ambulance');
  assert.equal(aheadAfterPass.activeAlert, null);

  // Test stale location expiration on a fresh journey
  const service2 = new EmergencyCorridorService();
  const auth2 = service2.authorizeDemoOperator('Demo Unit 03', 'demonstration');
  const s2 = service2.activateJourney(
    {
      operatorToken: auth2.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    t0,
  );
  assert.equal(
    s2.targetEvaluations.find((t) => t.driverId === 'driver-ahead')?.shouldAlert,
    true,
  );

  // Mark Driver A location 5 minutes stale and re-evaluate
  service2.setDriverTimestampForTest('driver-ahead', new Date(t0 - 300_000).toISOString());
  const staleSnap = service2.evaluateAndDispatch(t0 + 10_000, true);
  const staleDriver = staleSnap.targetEvaluations.find((t) => t.driverId === 'driver-ahead')!;
  assert.equal(staleDriver.shouldAlert, false, 'Stale driver location must expire alert');
  assert.equal(staleDriver.reason, 'stale_location');
  assert.equal(staleDriver.activeAlert, null);
});

test('cancels all active alerts when operator ends emergency journey', () => {
  const service = new EmergencyCorridorService();
  const auth = service.authorizeDemoOperator('Demo Unit 04', 'demonstration');
  const now = Date.now();

  const active = service.activateJourney(
    {
      operatorToken: auth.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    now,
  );
  assert.equal(active.activeJourney?.alertedDriverCount, 1);

  const ended = service.endJourney(
    { operatorToken: auth.token, journeyId: active.activeJourney!.journeyId },
    now + 5000,
  );
  assert.equal(ended.activeJourney?.status, 'ended');
  assert.equal(ended.activeJourney?.alertedDriverCount, 0);
  assert.ok(ended.targetEvaluations.every((t) => !t.shouldAlert && t.activeAlert === null));
});

test('recalculates alert corridor dynamically when ambulance switches routes', () => {
  const service = new EmergencyCorridorService();
  const auth = service.authorizeDemoOperator('Demo Unit 05', 'demonstration');
  const now = Date.now();

  // Place Driver B on Old Canal Bridge Avenue (an alternative ambulance route)
  service.registerDriver(
    {
      driverId: 'driver-unrelated',
      label: 'Driver B (Canal Bridge)',
      segmentId: 'seg-canal-bridge',
      segmentProgress: 0.5,
      direction: 'forward',
      preferredLanguage: 'ta',
      locationConsent: true,
    },
    now,
  );

  const initial = service.activateJourney(
    {
      operatorToken: auth.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    now,
  );

  // Initially on North Ring Arterial -> Driver A alerted, Driver B NOT alerted
  assert.equal(
    initial.targetEvaluations.find((t) => t.driverId === 'driver-ahead')?.shouldAlert,
    true,
  );
  assert.equal(
    initial.targetEvaluations.find((t) => t.driverId === 'driver-unrelated')?.shouldAlert,
    false,
  );

  // Find the alternative route containing seg-canal-bridge and switch to it
  const canalRoute = initial.activeJourney!.alternativeRoutes.find((r) =>
    r.segments.some((s) => s.segmentId === 'seg-canal-bridge'),
  );
  assert.ok(canalRoute, 'Alternative route via Old Canal Bridge Avenue should exist');

  const switched = service.switchRoute(
    {
      operatorToken: auth.token,
      journeyId: initial.activeJourney!.journeyId,
      routeId: canalRoute.routeId,
    },
    now + 6000,
  );

  // After switching: Driver A (North Ring) is cleared, Driver B (Canal Bridge) is now alerted in Tamil!
  assert.equal(
    switched.targetEvaluations.find((t) => t.driverId === 'driver-ahead')?.shouldAlert,
    false,
  );
  const driverBAfter = switched.targetEvaluations.find((t) => t.driverId === 'driver-unrelated')!;
  assert.equal(driverBAfter.shouldAlert, true);
  assert.equal(driverBAfter.activeAlert?.resolvedLanguage, 'ta');
  assert.match(driverBAfter.activeAlert?.headline ?? '', /ஆம்புலன்ஸ்/);
});

test('supports multiple independent user language preferences (including RTL) and transparent fallback', () => {
  const service = new EmergencyCorridorService();
  const auth = service.authorizeDemoOperator('Demo Unit 06', 'demonstration');
  const now = Date.now();

  // Add a second driver ahead on the SAME route with Arabic (RTL) while Driver A uses Hindi (LTR)
  service.registerDriver(
    {
      driverId: 'driver-ahead-ar',
      label: 'Driver D (Ahead — Arabic RTL)',
      segmentId: 'seg-north-ring-hospital',
      segmentProgress: 0.6,
      direction: 'forward',
      preferredLanguage: 'ar',
      locationConsent: true,
    },
    now,
  );

  const snap = service.activateJourney(
    {
      operatorToken: auth.token,
      mode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId: 'district-hospital',
    },
    now,
  );

  const hiAlert = snap.targetEvaluations.find((t) => t.driverId === 'driver-ahead')?.activeAlert;
  const arAlert = snap.targetEvaluations.find((t) => t.driverId === 'driver-ahead-ar')?.activeAlert;

  assert.ok(hiAlert && arAlert, 'Both drivers ahead must be alerted simultaneously');
  assert.equal(hiAlert.resolvedLanguage, 'hi');
  assert.equal(hiAlert.dir, 'ltr');
  assert.match(hiAlert.headline, /एम्बुलेंस/);

  assert.equal(arAlert.resolvedLanguage, 'ar');
  assert.equal(arAlert.dir, 'rtl');
  assert.match(arAlert.headline, /إسعاف/);

  // Test unsupported/requested language fallback without altering saved preference
  const customPack = resolveLanguagePack('Odia');
  assert.equal(customPack.requestedCode, 'Odia', 'Must preserve user requested language');
  assert.equal(customPack.fallbackUsed, true);
  assert.ok(customPack.fallbackNotice);

  const fallbackAlert = renderEmergencyNotificationForLanguage({
    languageCode: 'Odia',
    distanceAheadKm: 1.2,
    etaSeconds: 95,
    segmentName: 'North Ring Hospital Boulevard',
  });
  assert.equal(fallbackAlert.requestedLanguage, 'Odia');
  assert.equal(fallbackAlert.fallbackUsed, true);
  assert.equal(fallbackAlert.translationSource, 'fallback_english');
  assert.match(fallbackAlert.headline, /Ambulance Approaching/i);
});
