import React, { useEffect, useState } from 'react';
import {
  Globe,
  Pause,
  Play,
  ShieldAlert,
  Siren,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EmergencyCorridorSnapshot,
  RouteItem,
  SupportedLanguageCode,
} from '../types';
import { SUPPORTED_LANGUAGES } from '../data/languages';
import { getUiStrings } from '../data/translations';
import {
  EMERGENCY_AUDIO_TEMPLATES,
  speechService,
} from '../services/speechService';

interface Props {
  selectedRoute: RouteItem | null;
  corridor: EmergencyCorridorSnapshot | null;
  language?: SupportedLanguageCode;
  demoAudioLang?: SupportedLanguageCode;
  onDemoAudioLangChange?: (lang: SupportedLanguageCode) => void;
  sessionId?: string;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

/**
 * Opt-in Smart Emergency Corridor control panel (Ambulance only).
 * Features a dedicated Emergency Announcement Language dropdown (P0/P1)
 * with live translated preview, Preview Voice, Mute/Unmute, Replay,
 * and Start Ambulance Demo — independently of the main app language.
 */
export const EmergencyCorridorPanel: React.FC<Props> = ({
  selectedRoute,
  corridor,
  language = 'en',
  demoAudioLang,
  onDemoAudioLangChange,
  sessionId = 'default',
}) => {
  const t = getUiStrings(language);
  const [localAudioLang, setLocalAudioLang] = useState<SupportedLanguageCode>(
    demoAudioLang ?? language
  );
  const activeAudioLang = demoAudioLang ?? localAudioLang;

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceWarning, setVoiceWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoMove, setAutoMove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isActive = Boolean(corridor?.active);
  const progress = corridor?.progress ?? 0.05;

  // Sync default if parent app language changes and user didn't override externally
  useEffect(() => {
    if (!demoAudioLang) {
      setLocalAudioLang(language);
    }
  }, [language, demoAudioLang]);

  useEffect(() => {
    if (!isActive && autoMove) {
      setAutoMove(false);
    }
  }, [isActive, autoMove]);

  useEffect(() => {
    if (!autoMove || !isActive) return;
    const timer = window.setInterval(() => {
      const next = Math.min(1.0, (corridor?.progress ?? 0.05) + 0.12);
      void updateProgress(next);
      if (next >= 0.99) {
        setAutoMove(false);
      }
    }, 1400);
    return () => window.clearInterval(timer);
  }, [autoMove, isActive, corridor?.progress]);

  const handleAudioLangSelect = (next: SupportedLanguageCode) => {
    speechService.cancelAll();
    setVoiceWarning(null);
    setLocalAudioLang(next);
    onDemoAudioLangChange?.(next);
  };

  const previewStage =
    corridor?.active && corridor.stage === 'proximity_alert'
      ? 'proximity_alert'
      : corridor?.active && corridor.stage === 'cleared'
      ? 'passed'
      : 'advance_warning';

  const previewMessage = EMERGENCY_AUDIO_TEMPLATES[activeAudioLang][previewStage];

  const handlePreviewVoice = () => {
    if (!voiceEnabled) return;
    const res = speechService.speakEmergencyStage(previewStage, activeAudioLang, previewMessage);
    setVoiceWarning(res.missingVoice ? res.reason || 'Voice unavailable on this device.' : null);
  };

  const handleStart = async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch(`${API_BASE}/api/emergency/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'demo',
          route_name: selectedRoute?.name || 'Google Ananta → Google Bagmane Tech Park',
          coordinates: selectedRoute?.coordinates || [],
          session_id: sessionId,
        }),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      if (voiceEnabled) {
        const res = speechService.speakEmergencyStage('advance_warning', activeAudioLang);
        setVoiceWarning(res.missingVoice ? res.reason || null : null);
      }
    } catch {
      setError('Could not start demo corridor. Ensure backend is running.');
    } finally {
      setBusy(false);
    }
  };

  const updateProgress = async (nextProgress: number) => {
    try {
      await fetch(`${API_BASE}/api/emergency/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ progress: nextProgress, session_id: sessionId }),
      });
    } catch {
      // Ignore transient network errors during slider drag
    }
  };

  const handleEnd = async () => {
    setAutoMove(false);
    setBusy(true);
    speechService.cancelAll();
    try {
      await fetch(`${API_BASE}/api/emergency/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="emergency-corridor-panel"
      className="mb-5 rounded-2xl border-2 border-red-200 bg-red-50/70 p-4 dark:border-red-900/70 dark:bg-red-950/30"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
            <Siren className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-red-950 dark:text-red-100">
                {t.emergencyTitle}
              </h3>
              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800 dark:bg-red-900/80 dark:text-red-200">
                {t.emergencyOptIn}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-red-900/80 dark:text-red-200/80">
              {t.emergencyNote}
            </p>
          </div>
        </div>

        {!isActive ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleStart}
            data-testid="start-corridor-btn"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-red-700 disabled:opacity-50"
          >
            <Siren className="h-4 w-4" />
            {t.startDemoCorridor}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={handleEnd}
            data-testid="end-corridor-btn"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            {t.endCorridor}
          </button>
        )}
      </div>

      {/* Dedicated Emergency Announcement Language Selector (P0/P1) */}
      <div className="mt-3.5 space-y-2.5 rounded-xl border border-red-200/90 bg-white/85 p-3 dark:border-red-900/60 dark:bg-slate-900/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-xs font-bold text-red-950 dark:text-red-100">
            <Globe className="h-3.5 w-3.5 text-red-600" />
            <span>Emergency Announcement Language</span>
          </label>
          <select
            aria-label="Emergency Announcement Language"
            data-testid="emergency-lang-select"
            value={activeAudioLang}
            onChange={(e) => handleAudioLangSelect(e.target.value as SupportedLanguageCode)}
            className="h-8 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-red-500 focus:outline-none dark:border-red-800 dark:bg-slate-950 dark:text-slate-100"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        {/* Live Translated Emergency Message Preview */}
        <p
          dir={activeAudioLang === 'ar' ? 'rtl' : 'ltr'}
          data-testid="emergency-preview-text"
          className="rounded-lg bg-red-50/80 px-3 py-2 text-xs font-semibold leading-relaxed text-red-950 dark:bg-red-950/50 dark:text-red-100"
        >
          {previewMessage}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!voiceEnabled}
            onClick={handlePreviewVoice}
            data-testid="preview-emergency-voice-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-45"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Preview Voice
          </button>

          <button
            type="button"
            onClick={() => {
              if (voiceEnabled) speechService.cancelAll();
              setVoiceEnabled((prev) => !prev);
            }}
            data-testid="toggle-emergency-panel-voice-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-800 transition hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-200"
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceEnabled ? 'Voice On' : 'Muted'}
          </button>
        </div>

        {voiceWarning && (
          <p
            data-testid="emergency-voice-warning"
            className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
          >
            {voiceWarning}
          </p>
        )}
      </div>

      {isActive && corridor && (
        <div className="mt-4 space-y-3 border-t border-red-200/80 pt-3 dark:border-red-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-red-950 dark:text-red-100">
            <span>
              {t.ambulanceProgress} ({corridor.route_name}):{' '}
              <strong>{Math.round(progress * 100)}%</strong>
            </span>
            <button
              type="button"
              onClick={() => setAutoMove((prev) => !prev)}
              data-testid="automove-corridor-btn"
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              {autoMove ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {autoMove ? t.pauseMovement : t.autoMoveAmbulance}
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(progress * 100)}
            onChange={(e) => void updateProgress(Number(e.target.value) / 100)}
            aria-label="Simulated ambulance progress along corridor"
            data-testid="corridor-progress-slider"
            className="h-2 w-full cursor-pointer accent-red-600"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-red-900/75 dark:text-red-200/75">
            <span>Stage 1: Advance (≤ 2.0 km)</span>
            <span>Stage 2: Proximity (≤ 300 m)</span>
            <span>100%: Auto-completes &amp; clears</span>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          {error}
        </p>
      )}
    </div>
  );
};
