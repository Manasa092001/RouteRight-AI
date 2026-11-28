import React, { useEffect, useRef, useState } from 'react';
import { BellRing, CheckCircle2, Siren, Volume2, VolumeX } from 'lucide-react';
import {
  DriverPlacement,
  EmergencyCorridorSnapshot,
  SupportedLanguageCode,
} from '../types';
import { getLanguageMeta } from '../data/languages';
import { getUiStrings } from '../data/translations';
import {
  EMERGENCY_AUDIO_TEMPLATES,
  speechService,
} from '../services/speechService';

interface Props {
  language: SupportedLanguageCode;
  placement?: DriverPlacement;
  sessionId?: string;
  onSnapshotChange?: (snapshot: EmergencyCorridorSnapshot | null) => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

/**
 * Global real-time SSE Emergency Corridor alert banner.
 * Visible during normal navigation on any screen/vehicle whenever a demo
 * ambulance corridor is active, rendered and spoken in the driver's chosen language.
 */
export const GlobalEmergencyBanner: React.FC<Props> = ({
  language,
  placement = 'ahead',
  sessionId = 'default',
  onSnapshotChange,
}) => {
  const [snapshot, setSnapshot] = useState<EmergencyCorridorSnapshot | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceWarning, setVoiceWarning] = useState<string | null>(null);
  const lastSpokenKeyRef = useRef<string>('');
  const wasActiveRef = useRef<boolean>(false);

  const langMeta = getLanguageMeta(language);
  const t = getUiStrings(language);

  useEffect(() => {
    let es: EventSource | null = null;
    try {
      const qs = new URLSearchParams({ placement, session_id: sessionId });
      es = new EventSource(`${API_BASE}/api/emergency/stream?${qs.toString()}`);
      es.onmessage = (event) => {
        try {
          const parsed: EmergencyCorridorSnapshot = JSON.parse(event.data);
          setSnapshot(parsed);
          onSnapshotChange?.(parsed);
        } catch {
          // Ignore malformed keep-alive or partial payload
        }
      };
    } catch {
      // Ignore if SSE unavailable
    }

    return () => {
      es?.close();
    };
  }, [placement, sessionId, onSnapshotChange]);

  const localizedMessage =
    snapshot?.messages_by_language?.[language] ||
    snapshot?.messages_by_language?.en ||
    snapshot?.message ||
    '';

  const speakAlert = (stage: 'advance_warning' | 'proximity_alert' | 'passed' | 'cleared', text: string) => {
    const res = speechService.speakEmergencyStage(stage, language, text);
    setVoiceWarning(res.missingVoice ? res.reason || null : null);
  };

  useEffect(() => {
    if (!snapshot?.active || snapshot.targeted === false || snapshot.stage === 'inactive') {
      // If corridor just completed/cleared, announce clearance once via hybrid audio
      if (wasActiveRef.current && snapshot && !snapshot.active && voiceEnabled) {
        speechService.speakEmergencyStage('cleared', language);
      } else {
        speechService.cancelAll();
      }
      wasActiveRef.current = false;
      lastSpokenKeyRef.current = '';
      return;
    }

    wasActiveRef.current = true;
    if (!voiceEnabled || !localizedMessage) {
      return;
    }
    const key = `${snapshot.corridor_id}:${snapshot.stage}:${language}`;
    if (lastSpokenKeyRef.current !== key) {
      lastSpokenKeyRef.current = key;
      const audioStage =
        snapshot.stage === 'proximity_alert'
          ? 'proximity_alert'
          : snapshot.stage === 'cleared'
          ? 'passed'
          : 'advance_warning';
      speakAlert(audioStage, localizedMessage);
    }
  }, [snapshot?.corridor_id, snapshot?.active, snapshot?.targeted, snapshot?.stage, language, voiceEnabled, localizedMessage]);

  if (!snapshot?.active || snapshot.targeted === false || snapshot.stage === 'inactive') {
    return null;
  }

  const isProximity = snapshot.stage === 'proximity_alert';
  const isCleared = snapshot.stage === 'cleared';

  return (
    <div
      role="alert"
      dir={langMeta.rtl ? 'rtl' : 'ltr'}
      data-testid="global-emergency-banner"
      className={[
        'border-b px-4 py-3 transition-colors',
        isCleared
          ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-100'
          : isProximity
          ? 'border-red-400 bg-red-600 text-white dark:border-red-700 dark:bg-red-900'
          : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100',
      ].join(' ')}
    >
      <div className="mx-auto flex max-w-3xl flex-wrap items-start justify-between gap-3">
        <div className="flex flex-1 items-start gap-2.5">
          {isCleared ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : isProximity ? (
            <Siren className="mt-0.5 h-5 w-5 shrink-0 animate-pulse text-white" />
          ) : (
            <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide">
              <span>
                {isCleared
                  ? 'Stage 3 · Cleared (Demo)'
                  : isProximity
                  ? 'Stage 2 · Proximity Alert (Demo)'
                  : 'Stage 1 · Advance Warning (Demo)'}
              </span>
              {!isCleared && snapshot.distance_label && (
                <span
                  className={[
                    'rounded-full px-2 py-0.5 text-[11px] font-bold',
                    isProximity
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-200/80 text-amber-950 dark:bg-amber-900 dark:text-amber-100',
                  ].join(' ')}
                >
                  {snapshot.distance_label} · ~{snapshot.eta_min} min
                </span>
              )}
              <span className="opacity-75">· {langMeta.label}</span>
            </div>

            <p className="text-sm font-semibold leading-snug">{localizedMessage}</p>
            <p className="text-[11px] opacity-80">{snapshot.safety_notice}</p>
            {voiceWarning && (
              <p className="text-[11px] font-medium underline opacity-90">{voiceWarning}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              speakAlert(
                isCleared ? 'passed' : isProximity ? 'proximity_alert' : 'advance_warning',
                localizedMessage
              )
            }
            data-testid="replay-voice-btn"
            className={[
              'rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
              isProximity
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'border border-current/20 bg-white/70 hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900',
            ].join(' ')}
          >
            {t.replayVoice}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voiceEnabled) {
                speechService.cancelAll();
              }
              setVoiceEnabled((prev) => !prev);
            }}
            aria-label={voiceEnabled ? 'Mute voice alerts' : 'Unmute voice alerts'}
            data-testid="toggle-voice-btn"
            className={[
              'flex h-8 w-8 items-center justify-center rounded-lg transition',
              isProximity
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'border border-current/20 bg-white/70 hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900',
            ].join(' ')}
          >
            {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
