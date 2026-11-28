/**
 * Purpose: Global real-time Smart Emergency Corridor 2.0 alert listener and banner.
 * Use cases: Delivers predictive Stage 1 (Advance Warning) and Stage 2 (Proximity Alert)
 * ambulance notifications directly inside the normal Navigate experience (and other tabs)
 * without requiring drivers to open the Emergency Corridor tab, while preserving their
 * active navigation route and rendering in their own saved default language.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { BellOff, CheckCircle2, Siren, Volume2, X } from 'lucide-react';
import type {
  EmergencyNotificationPayload,
  EmergencySseEvent,
} from '../../../shared/emergencyTypes';
import { resolveLanguagePack } from '../../../shared/i18nCatalog';

interface GlobalEmergencyAlertBannerProps {
  /** Driver ID from URL (?driverId=...) or default active driver */
  driverId: string;
  /** User's own saved default language (independent of ambulance operator) */
  userLanguage: string | null;
  /** Suppress duplicate audio/banner when user is already inside the dedicated Emergency tab */
  suppressed?: boolean;
}

function playStageChime(stage: 'advance' | 'proximity'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (stage === 'proximity') {
      osc.frequency.setValueAtTime(780, ctx.currentTime);
      osc.frequency.setValueAtTime(1040, ctx.currentTime + 0.12);
      osc.frequency.setValueAtTime(780, ctx.currentTime + 0.24);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.44);
    } else {
      osc.frequency.setValueAtTime(620, ctx.currentTime);
      osc.frequency.setValueAtTime(840, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // Ignore autoplay restrictions cleanly
  }
}

export function GlobalEmergencyAlertBanner({
  driverId,
  userLanguage,
  suppressed = false,
}: GlobalEmergencyAlertBannerProps) {
  const [activeAlert, setActiveAlert] = useState<EmergencyNotificationPayload | null>(null);
  const [clearedMessage, setClearedMessage] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [dismissedAlertId, setDismissedAlertId] = useState<string | null>(null);
  const lastSpokenRef = useRef<string | null>(null);

  // Re-localize alert into the driver's own saved default language if set
  const localizeForUser = useCallback(
    (alert: EmergencyNotificationPayload) => {
      if (!userLanguage) {
        return {
          headline: alert.headline,
          giveWayInstruction: alert.giveWayInstruction,
          safetyDisclaimer: alert.safetyDisclaimer,
          spokenAnnouncement: alert.spokenAnnouncement,
          speechLocale: alert.speechLocale,
          dir: alert.dir,
          languageLabel: alert.resolvedLanguage.toUpperCase(),
        };
      }
      const resolved = resolveLanguagePack(userLanguage);
      const isProx = alert.stage === 'proximity';
      const headline = isProx
        ? (resolved.pack.emergencyProximityHeadline ?? resolved.pack.emergencyHeadline)
        : resolved.pack.emergencyHeadline;
      const giveWayInstruction = resolved.pack.emergencyGiveWayInstruction;
      const safetyDisclaimer = resolved.pack.emergencySafetyDisclaimer;
      const spokenAnnouncement = `${headline}. ${alert.distanceLabel}. ${alert.etaLabel}. ${giveWayInstruction}`;
      return {
        headline,
        giveWayInstruction,
        safetyDisclaimer,
        spokenAnnouncement,
        speechLocale: resolved.speechLocale,
        dir: resolved.dir,
        languageLabel: resolved.resolvedCode.toUpperCase(),
      };
    },
    [userLanguage],
  );

  const announceAlert = useCallback(
    (alert: EmergencyNotificationPayload) => {
      if (muted || suppressed) return;
      playStageChime(alert.stage === 'proximity' ? 'proximity' : 'advance');
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        const loc = localizeForUser(alert);
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(loc.spokenAnnouncement);
        utterance.lang = loc.speechLocale;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Visual alert remains active
      }
    },
    [localizeForUser, muted, suppressed],
  );

  useEffect(() => {
    if (suppressed) return;
    const url = `/api/emergency/events?role=driver&driverId=${encodeURIComponent(driverId)}`;
    const source = new EventSource(url);

    const handleSnapshot = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (!parsed.snapshot) return;
        const myEval = parsed.snapshot.targetEvaluations.find((t) => t.driverId === driverId);
        if (myEval?.activeAlert && myEval.shouldAlert) {
          setActiveAlert(myEval.activeAlert);
          setClearedMessage(null);
        } else {
          setActiveAlert((prev) => {
            if (prev) {
              setClearedMessage('Ambulance passed or emergency journey ended — Alert cleared.');
            }
            return null;
          });
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const handleDriverAlert = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (parsed.alert && parsed.alert.driverId === driverId) {
          setActiveAlert(parsed.alert);
          setClearedMessage(null);
          setDismissedAlertId(null);
          if (lastSpokenRef.current !== parsed.alert.alertId) {
            lastSpokenRef.current = parsed.alert.alertId;
            announceAlert(parsed.alert);
          }
        }
      } catch {
        // Ignore
      }
    };

    const handleAlertCleared = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (!parsed.driverId || parsed.driverId === driverId) {
          setActiveAlert(null);
          setClearedMessage(parsed.clearedReason ?? 'Emergency alert cleared.');
        }
      } catch {
        // Ignore
      }
    };

    source.addEventListener('snapshot', handleSnapshot as EventListener);
    source.addEventListener('journey_update', handleSnapshot as EventListener);
    source.addEventListener('driver_alert', handleDriverAlert as EventListener);
    source.addEventListener('alert_cleared', handleAlertCleared as EventListener);

    return () => {
      source.close();
    };
  }, [announceAlert, driverId, suppressed]);

  // Auto-hide cleared notice after 6 seconds
  useEffect(() => {
    if (!clearedMessage) return;
    const t = setTimeout(() => setClearedMessage(null), 6000);
    return () => clearTimeout(t);
  }, [clearedMessage]);

  if (suppressed) return null;

  if (!activeAlert && clearedMessage) {
    return (
      <div
        role="status"
        data-testid="global-emergency-cleared-banner"
        className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-3"
      >
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-4 py-2.5 text-xs text-emerald-100">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="font-medium">Stage 3 — Cleared:</span>
            <span>{clearedMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setClearedMessage(null)}
            className="text-emerald-300 hover:text-white"
            aria-label="Dismiss cleared notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  if (!activeAlert || dismissedAlertId === activeAlert.alertId) {
    return null;
  }

  const loc = localizeForUser(activeAlert);
  const isProximity = activeAlert.stage === 'proximity';

  return (
    <div
      role="alert"
      dir={loc.dir}
      data-testid="global-emergency-alert-banner"
      data-alert-stage={activeAlert.stage}
      className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-3"
    >
      <div
        className={`rounded-2xl border-2 px-4 py-3.5 shadow-lg transition-all ${
          isProximity
            ? 'border-red-400/85 bg-gradient-to-r from-red-950/95 via-rose-950/90 to-slate-950/95 text-red-50'
            : 'border-amber-400/80 bg-gradient-to-r from-amber-950/95 via-orange-950/90 to-slate-950/95 text-amber-50'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 rounded-xl p-2 ${
                isProximity ? 'bg-red-500/25 text-red-300 animate-pulse' : 'bg-amber-500/25 text-amber-300'
              }`}
            >
              <Siren className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    isProximity
                      ? 'bg-red-500 text-white'
                      : 'bg-amber-400 text-slate-950'
                  }`}
                >
                  {activeAlert.stageLabel}
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-medium">
                  SIMULATED DEMO · {loc.languageLabel}
                </span>
                <span className="text-xs font-semibold text-white">
                  {activeAlert.distanceLabel} · {activeAlert.etaLabel}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold text-white">{loc.headline}</p>
              <p className="text-xs sm:text-sm text-slate-100/95">{loc.giveWayInstruction}</p>
              <p className="text-[11px] text-slate-300/90">
                Corridor: <strong className="text-white">{activeAlert.segmentName}</strong> ·{' '}
                {loc.safetyDisclaimer}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => announceAlert(activeAlert)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/20"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Voice Alert
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-black/25 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-black/40"
              title={muted ? 'Unmute alerts' : 'Mute alerts'}
            >
              <BellOff className="h-3.5 w-3.5" />
              {muted ? 'Muted' : 'Mute'}
            </button>
            <button
              type="button"
              onClick={() => setDismissedAlertId(activeAlert.alertId)}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss alert banner"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
