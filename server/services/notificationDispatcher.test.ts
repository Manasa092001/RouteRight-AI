/**
 * Purpose: Targeted regression tests for Universal Notification Architecture &
 * simulated telecom channel adapters (v2.4.0).
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import type { EmergencyNotificationPayload } from '../../shared/emergencyTypes';
import { UniversalNotificationDispatcher } from './notificationDispatcher';

const SAMPLE_ALERT: EmergencyNotificationPayload = {
  alertId: 'alert-demo-1',
  journeyId: 'demo-emg-blr-001',
  driverId: 'blr-driver-jayanagar',
  isSimulatedDemo: true,
  status: 'active',
  stage: 'proximity',
  stageLabel: 'Stage 2 — Proximity Alert (≤ 300 m)',
  segmentId: 'blr-seg-banashankari',
  segmentName: 'Kanakapura Main Road (Banashankari TTMC → Sangam Circle)',
  distanceAheadKm: 0.23,
  etaSeconds: 20,
  requestedLanguage: 'hi',
  resolvedLanguage: 'hi',
  dir: 'ltr',
  speechLocale: 'hi-IN',
  headline: 'निकटता चेतावनी: एम्बुलेंस पास में है',
  giveWayInstruction: 'सुरक्षित और वैध होने पर रास्ता खाली रखें।',
  safetyDisclaimer: 'केवल डेमो अलर्ट।',
  distanceLabel: 'अनुमानित दूरी (डेमो): 230 m',
  etaLabel: 'अनुमानित समय (डेमो): 20 s',
  spokenAnnouncement: 'निकटता चेतावनी: एम्बुलेंस पास में है। 230 m।',
  translationSource: 'validated_cache',
  fallbackUsed: false,
  issuedAt: '2026-11-28T06:00:00.000Z',
  expiresAt: '2026-11-28T06:00:45.000Z',
};

test('lists all 4 required notification adapters and marks SMS & Voice Call strictly as simulated', () => {
  const dispatcher = new UniversalNotificationDispatcher();
  const channels = dispatcher.listChannels();
  const ids = channels.map((c) => c.channelId);

  assert.deepEqual(ids, ['in_app_sse', 'browser_voice', 'simulated_sms', 'simulated_voice_call']);
  assert.equal(channels.find((c) => c.channelId === 'in_app_sse')?.isSimulated, false);
  assert.equal(channels.find((c) => c.channelId === 'browser_voice')?.isSimulated, false);
  assert.equal(channels.find((c) => c.channelId === 'simulated_sms')?.isSimulated, true);
  assert.equal(channels.find((c) => c.channelId === 'simulated_voice_call')?.isSimulated, true);
});

test('dispatches selected channels cleanly with simulated-only disclaimers and zero patient info', () => {
  const dispatcher = new UniversalNotificationDispatcher();
  const receipts = dispatcher.dispatchToChannels(SAMPLE_ALERT, [
    'in_app_sse',
    'simulated_sms',
    'simulated_voice_call',
  ]);

  assert.equal(receipts.length, 3);
  const sms = receipts.find((r) => r.channel === 'simulated_sms')!;
  const call = receipts.find((r) => r.channel === 'simulated_voice_call')!;

  assert.equal(sms.status, 'simulated_only');
  assert.equal(sms.isSimulated, true);
  assert.match(sms.disclaimer, /No real SMS/i);
  assert.match(sms.messagePreview, /SIMULATED SMS/i);

  assert.equal(call.status, 'simulated_only');
  assert.equal(call.isSimulated, true);
  assert.match(call.disclaimer, /No real automated voice call/i);
  assert.equal(dispatcher.getRecentReceipts(5).length, 3);
});
