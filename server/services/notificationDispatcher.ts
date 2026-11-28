/**
 * Purpose: Universal Notification Architecture for Smart Emergency Corridor 2.0 (v2.4.0).
 * Use cases: Dispatches route-aware emergency notifications through modular channel adapters:
 *  - InAppNotificationAdapter (live SSE delivery)
 *  - BrowserVoiceAdapter (client-side Web Speech API metadata, autoplay-safe)
 *  - SimulatedSmsAdapter (clearly labelled simulated demo only — NO real SMS sent)
 *  - SimulatedVoiceCallAdapter (clearly labelled simulated demo only — NO real call placed)
 * Never discloses patient information and never sends real telecom messages or cell broadcasts.
 */

import type { EmergencyNotificationPayload } from '../../shared/emergencyTypes';

export type NotificationChannelId =
  | 'in_app_sse'
  | 'browser_voice'
  | 'simulated_sms'
  | 'simulated_voice_call';

export interface NotificationDeliveryReceipt {
  channel: NotificationChannelId;
  adapterName: string;
  driverId: string;
  alertId: string;
  status: 'delivered_live' | 'queued_client_voice' | 'simulated_only';
  isSimulated: boolean;
  language: string;
  messagePreview: string;
  disclaimer: string;
  dispatchedAt: string;
}

export interface NotificationChannelAdapter {
  readonly channelId: NotificationChannelId;
  readonly adapterName: string;
  readonly isSimulated: boolean;
  readonly description: string;
  dispatch(alert: EmergencyNotificationPayload): NotificationDeliveryReceipt;
}

export class InAppNotificationAdapter implements NotificationChannelAdapter {
  public readonly channelId: NotificationChannelId = 'in_app_sse';
  public readonly adapterName = 'InAppNotificationAdapter';
  public readonly isSimulated = false;
  public readonly description =
    'Delivers real-time Server-Sent Events (SSE) visual banners directly inside the RouteRight AI Navigate experience.';

  public dispatch(alert: EmergencyNotificationPayload): NotificationDeliveryReceipt {
    return {
      channel: this.channelId,
      adapterName: this.adapterName,
      driverId: alert.driverId,
      alertId: alert.alertId,
      status: 'delivered_live',
      isSimulated: false,
      language: alert.resolvedLanguage,
      messagePreview: `[${alert.stageLabel}] ${alert.headline} (${alert.distanceLabel})`,
      disclaimer: alert.safetyDisclaimer,
      dispatchedAt: new Date().toISOString(),
    };
  }
}

export class BrowserVoiceAdapter implements NotificationChannelAdapter {
  public readonly channelId: NotificationChannelId = 'browser_voice';
  public readonly adapterName = 'BrowserVoiceAdapter';
  public readonly isSimulated = false;
  public readonly description =
    'Provides localized Web Speech API spoken announcements respecting browser autoplay and mute permissions.';

  public dispatch(alert: EmergencyNotificationPayload): NotificationDeliveryReceipt {
    return {
      channel: this.channelId,
      adapterName: this.adapterName,
      driverId: alert.driverId,
      alertId: alert.alertId,
      status: 'queued_client_voice',
      isSimulated: false,
      language: alert.resolvedLanguage,
      messagePreview: `[Voice ${alert.speechLocale}] ${alert.spokenAnnouncement}`,
      disclaimer:
        'Browser speech synthesis respects user mute controls and autoplay permissions; visual alert always remains active.',
      dispatchedAt: new Date().toISOString(),
    };
  }
}

export class SimulatedSmsAdapter implements NotificationChannelAdapter {
  public readonly channelId: NotificationChannelId = 'simulated_sms';
  public readonly adapterName = 'SimulatedSmsAdapter';
  public readonly isSimulated = true;
  public readonly description =
    'SIMULATED DEMO ONLY: Formats localized SMS alert previews for feature-phone drivers. No real SMS is transmitted.';

  public dispatch(alert: EmergencyNotificationPayload): NotificationDeliveryReceipt {
    return {
      channel: this.channelId,
      adapterName: this.adapterName,
      driverId: alert.driverId,
      alertId: alert.alertId,
      status: 'simulated_only',
      isSimulated: true,
      language: alert.resolvedLanguage,
      messagePreview: `[SIMULATED SMS · ${alert.resolvedLanguage.toUpperCase()}] ${alert.headline} | ${alert.distanceLabel}, ${alert.etaLabel}. ${alert.giveWayInstruction}`,
      disclaimer:
        'SIMULATED TELECOM CHANNEL ONLY: No real SMS or cell broadcast was sent. Real telecom integration requires official carrier gateway agreements, explicit driver opt-in consent, and dispatch authority authorization.',
      dispatchedAt: new Date().toISOString(),
    };
  }
}

export class SimulatedVoiceCallAdapter implements NotificationChannelAdapter {
  public readonly channelId: NotificationChannelId = 'simulated_voice_call';
  public readonly adapterName = 'SimulatedVoiceCallAdapter';
  public readonly isSimulated = true;
  public readonly description =
    'SIMULATED DEMO ONLY: Generates localized automated voice-call scripts for hands-free accessibility preview. No real call is placed.';

  public dispatch(alert: EmergencyNotificationPayload): NotificationDeliveryReceipt {
    return {
      channel: this.channelId,
      adapterName: this.adapterName,
      driverId: alert.driverId,
      alertId: alert.alertId,
      status: 'simulated_only',
      isSimulated: true,
      language: alert.resolvedLanguage,
      messagePreview: `[SIMULATED VOICE CALL · ${alert.speechLocale}] ${alert.spokenAnnouncement}`,
      disclaimer:
        'SIMULATED TELECOM CHANNEL ONLY: No real automated voice call was placed. Real voice-call alerts require telecom licensing, consent management, and verified emergency authority dispatch.',
      dispatchedAt: new Date().toISOString(),
    };
  }
}

export class UniversalNotificationDispatcher {
  private readonly adapters = new Map<NotificationChannelId, NotificationChannelAdapter>();
  private readonly recentReceipts: NotificationDeliveryReceipt[] = [];

  constructor() {
    const defaults: NotificationChannelAdapter[] = [
      new InAppNotificationAdapter(),
      new BrowserVoiceAdapter(),
      new SimulatedSmsAdapter(),
      new SimulatedVoiceCallAdapter(),
    ];
    for (const adapter of defaults) {
      this.adapters.set(adapter.channelId, adapter);
    }
  }

  public listChannels(): Array<{
    channelId: NotificationChannelId;
    adapterName: string;
    isSimulated: boolean;
    description: string;
  }> {
    return Array.from(this.adapters.values()).map((a) => ({
      channelId: a.channelId,
      adapterName: a.adapterName,
      isSimulated: a.isSimulated,
      description: a.description,
    }));
  }

  public dispatchToChannels(
    alert: EmergencyNotificationPayload,
    channels: readonly NotificationChannelId[] = ['in_app_sse', 'browser_voice'],
  ): NotificationDeliveryReceipt[] {
    const receipts: NotificationDeliveryReceipt[] = [];
    for (const ch of channels) {
      const adapter = this.adapters.get(ch);
      if (!adapter) continue;
      const receipt = adapter.dispatch(alert);
      receipts.push(receipt);
      this.recentReceipts.unshift(receipt);
    }
    if (this.recentReceipts.length > 40) {
      this.recentReceipts.length = 40;
    }
    return receipts;
  }

  public getRecentReceipts(limit: number = 15): NotificationDeliveryReceipt[] {
    return this.recentReceipts.slice(0, Math.max(1, limit));
  }
}

export const universalNotificationDispatcher = new UniversalNotificationDispatcher();
