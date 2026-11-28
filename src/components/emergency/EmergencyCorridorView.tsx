/**
 * Purpose: Phase 4 Smart Emergency Corridor — Two-Tab Connected Hackathon Demonstration.
 * Use cases: Provides both the Ambulance Operator View (authorized demo dispatch,
 * ambulance-compatible route comparison, journey activation, movement simulation,
 * route switching, and corridor tracking) and the Driver View (independent language
 * selection, simulated location/direction, live SSE alerts, distance/ETA, and optional
 * sound/voice announcements) across separate browser tabs.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  Siren,
  Square,
  StepForward,
  Volume2,
} from 'lucide-react';
import type {
  DriverDirection,
  EmergencyCorridorSnapshot,
  EmergencyNotificationPayload,
  EmergencySseEvent,
} from '../../../shared/emergencyTypes';
import {
  LANGUAGE_CATALOG,
  resolveLanguagePack,
} from '../../../shared/i18nCatalog';
import type {
  NavigationNetworkResponse,
  NavigationRouteResponse,
} from '../../../shared/navigationTypes';
import {
  activateEmergencyJourney,
  advanceEmergencyJourney,
  authorizeDemoOperator,
  computeNavigationRoutes,
  endEmergencyJourney,
  fetchEmergencyState,
  fetchNavigationNetwork,
  registerEmergencyDriver,
  setEmergencyProgressKm,
  switchEmergencyRoute,
} from '../../services/apiClient';
import { EmergencyCorridorMap } from './EmergencyCorridorMap';

interface EmergencyCorridorViewProps {
  initialView?: 'operator' | 'driver';
  initialDriverId?: string;
  userLanguage: string | null;
}

/**
 * Plays a gentle two-tone attention chime via Web Audio API when sound is enabled.
 */
function playAlertChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restriction errors cleanly
  }
}

export function EmergencyCorridorView({
  initialView = 'operator',
  initialDriverId = 'driver-ahead',
  userLanguage,
}: EmergencyCorridorViewProps) {
  const [activeView, setActiveView] = useState<'operator' | 'driver'>(initialView);
  const [network, setNetwork] = useState<NavigationNetworkResponse | null>(null);
  const [snapshot, setSnapshot] = useState<EmergencyCorridorSnapshot | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  // Operator state
  const [operatorName, setOperatorName] = useState('Bengaluru 108 Demo Unit');
  const [operatorToken, setOperatorToken] = useState<string | null>(null);
  const [corridorPreset, setCorridorPreset] = useState<'bengaluru_banashankari' | 'default_metro'>(
    'bengaluru_banashankari',
  );
  const [destinationNodeId, setDestinationNodeId] = useState<string>('district-hospital');
  const [candidateRouting, setCandidateRouting] = useState<NavigationRouteResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('');
  const [autoDriving, setAutoDriving] = useState(false);
  const [operatorError, setOperatorError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Driver state
  const [selectedDriverId, setSelectedDriverId] = useState<string>(initialDriverId);
  const [driverAlert, setDriverAlert] = useState<EmergencyNotificationPayload | null>(null);
  const [clearedNotice, setClearedNotice] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceStatusNote, setVoiceStatusNote] = useState<string | null>(null);
  const [realLocationConsent, setRealLocationConsent] = useState(false);

  const lastSpokenAlertIdRef = useRef<string | null>(null);

  // Load road network and initial corridor snapshot
  useEffect(() => {
    let active = true;
    Promise.all([fetchNavigationNetwork(), fetchEmergencyState()])
      .then(([net, state]) => {
        if (!active) return;
        setNetwork(net);
        setSnapshot(state);
      })
      .catch(() => {
        // Handled cleanly in UI
      });
    return () => {
      active = false;
    };
  }, []);

  // Load ambulance-compatible candidate routes whenever destination changes
  useEffect(() => {
    let active = true;
    computeNavigationRoutes({
      vehicle: 'ambulance',
      routingMode: 'demonstration',
      originNodeId: 'central-hub',
      destinationNodeId,
      includeGeminiExplanation: false,
      language: userLanguage || undefined,
    })
      .then((res) => {
        if (!active) return;
        setCandidateRouting(res);
        setSelectedRouteId(res.recommendedRoute?.routeId ?? '');
      })
      .catch(() => {
        // Ignore
      });
    return () => {
      active = false;
    };
  }, [destinationNodeId, userLanguage]);

  const speakAlert = useCallback(
    (alert: EmergencyNotificationPayload) => {
      setVoiceStatusNote(null);
      if (soundEnabled) {
        playAlertChime();
      }
      if (!voiceEnabled) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceStatusNote(
          'Browser speech synthesis is unavailable on this device. Visual alert remains active.',
        );
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const voices = window.speechSynthesis.getVoices();
        const targetPrefix = alert.speechLocale.toLowerCase().split('-')[0];
        const matchingVoice = voices.find((v) =>
          v.lang.toLowerCase().startsWith(targetPrefix),
        );

        const utterance = new SpeechSynthesisUtterance(alert.spokenAnnouncement);
        utterance.lang = alert.speechLocale;
        if (matchingVoice) {
          utterance.voice = matchingVoice;
        } else if (voices.length > 0) {
          setVoiceStatusNote(
            `No native "${alert.speechLocale}" voice is installed in this browser; playing with system fallback voice while keeping your "${alert.requestedLanguage}" preference.`,
          );
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        setVoiceStatusNote('Unable to play spoken announcement; visual safety alert remains active.');
      }
    },
    [soundEnabled, voiceEnabled],
  );

  // Real-time Server-Sent Events (SSE) subscription for multi-tab live sync
  useEffect(() => {
    const query =
      activeView === 'driver'
        ? `/api/emergency/events?role=driver&driverId=${encodeURIComponent(selectedDriverId)}`
        : '/api/emergency/events?role=operator';

    const source = new EventSource(query);
    source.onopen = () => setSseConnected(true);
    source.onerror = () => setSseConnected(false);

    const handleSnapshot = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (parsed.snapshot) {
          setSnapshot(parsed.snapshot);
          if (activeView === 'driver') {
            const myEval = parsed.snapshot.targetEvaluations.find(
              (t) => t.driverId === selectedDriverId,
            );
            setDriverAlert(myEval?.activeAlert ?? null);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const handleDriverAlert = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (parsed.alert && parsed.alert.driverId === selectedDriverId) {
          setDriverAlert(parsed.alert);
          setClearedNotice(null);
          if (lastSpokenAlertIdRef.current !== parsed.alert.alertId) {
            lastSpokenAlertIdRef.current = parsed.alert.alertId;
            speakAlert(parsed.alert);
          }
        }
      } catch {
        // Ignore
      }
    };

    const handleAlertCleared = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data) as EmergencySseEvent;
        if (!parsed.driverId || parsed.driverId === selectedDriverId) {
          setDriverAlert(null);
          setClearedNotice(parsed.clearedReason ?? 'Emergency alert cleared.');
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
      setSseConnected(false);
    };
  }, [activeView, selectedDriverId, speakAlert]);

  // Auto-drive interval for Operator simulation
  useEffect(() => {
    if (!autoDriving || !operatorToken || !snapshot?.activeJourney || snapshot.activeJourney.status !== 'active') {
      return;
    }
    const journeyId = snapshot.activeJourney.journeyId;
    const timer = setInterval(() => {
      advanceEmergencyJourney(operatorToken, journeyId, 0.55)
        .then((next) => {
          setSnapshot(next);
          if (!next.activeJourney || next.activeJourney.status !== 'active') {
            setAutoDriving(false);
          }
        })
        .catch(() => setAutoDriving(false));
    }, 2400);
    return () => clearInterval(timer);
  }, [autoDriving, operatorToken, snapshot?.activeJourney]);

  async function handleAuthorizeOperator(): Promise<void> {
    setIsBusy(true);
    setOperatorError(null);
    try {
      const auth = await authorizeDemoOperator(operatorName, 'demonstration');
      setOperatorToken(auth.token);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Authorization failed.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleActivateJourney(): Promise<void> {
    if (!operatorToken) {
      setOperatorError('Authorize the demonstration operator session first.');
      return;
    }
    setIsBusy(true);
    setOperatorError(null);
    try {
      const next = await activateEmergencyJourney(operatorToken, {
        mode: 'demonstration',
        corridorPreset,
        originNodeId:
          corridorPreset === 'bengaluru_banashankari' ? 'banashankari-ttmc' : 'central-hub',
        destinationNodeId:
          corridorPreset === 'bengaluru_banashankari' ? 'sri-jayadeva-hospital' : destinationNodeId,
        routeId: corridorPreset === 'default_metro' ? selectedRouteId || undefined : undefined,
      });
      setSnapshot(next);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Failed to activate journey.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSliderProgress(distanceKm: number): Promise<void> {
    if (!operatorToken || !snapshot?.activeJourney) return;
    try {
      const next = await setEmergencyProgressKm(
        operatorToken,
        snapshot.activeJourney.journeyId,
        distanceKm,
      );
      setSnapshot(next);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Failed to update ambulance progress.');
    }
  }

  async function handleStepAmbulance(): Promise<void> {
    if (!operatorToken || !snapshot?.activeJourney) return;
    setIsBusy(true);
    try {
      const next = await advanceEmergencyJourney(
        operatorToken,
        snapshot.activeJourney.journeyId,
        0.55,
      );
      setSnapshot(next);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Failed to advance ambulance.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSwitchRoute(nextRouteId: string): Promise<void> {
    if (!operatorToken || !snapshot?.activeJourney) return;
    setIsBusy(true);
    try {
      const next = await switchEmergencyRoute(
        operatorToken,
        snapshot.activeJourney.journeyId,
        nextRouteId,
      );
      setSnapshot(next);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Failed to switch route.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleEndJourney(): Promise<void> {
    if (!operatorToken || !snapshot?.activeJourney) return;
    setAutoDriving(false);
    setIsBusy(true);
    try {
      const next = await endEmergencyJourney(operatorToken, snapshot.activeJourney.journeyId);
      setSnapshot(next);
    } catch (err) {
      setOperatorError(err instanceof Error ? err.message : 'Failed to end journey.');
    } finally {
      setIsBusy(false);
    }
  }

  const currentDriver = snapshot?.drivers.find((d) => d.driverId === selectedDriverId) ?? null;
  const currentDriverEval =
    snapshot?.targetEvaluations.find((e) => e.driverId === selectedDriverId) ?? null;
  const driverResolvedLang = resolveLanguagePack(currentDriver?.preferredLanguage ?? userLanguage);

  async function handleUpdateDriver(updates: {
    segmentId?: string;
    segmentProgress?: number;
    direction?: DriverDirection;
    preferredLanguage?: string;
  }): Promise<void> {
    if (!currentDriver) return;
    try {
      const res = await registerEmergencyDriver({
        driverId: currentDriver.driverId,
        label: currentDriver.label,
        segmentId: updates.segmentId ?? currentDriver.segmentId,
        segmentProgress: updates.segmentProgress ?? currentDriver.segmentProgress,
        direction: updates.direction ?? currentDriver.direction,
        preferredLanguage: updates.preferredLanguage ?? currentDriver.preferredLanguage,
        locationConsent: true,
        isRealLocation: false,
      });
      setSnapshot(res.snapshot);
      const updatedEval = res.snapshot.targetEvaluations.find(
        (t) => t.driverId === currentDriver.driverId,
      );
      setDriverAlert(updatedEval?.activeAlert ?? null);
    } catch {
      // Ignore
    }
  }

  const activeJourney = snapshot?.activeJourney;
  const isJourneyActive = activeJourney?.status === 'active';

  return (
    <div className="space-y-6">
      {/* Header + View Switcher + Multi-Tab Launchers */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-rose-400">
            <Siren className="w-4 h-4" aria-hidden="true" />
            <span>Phase 4 · Smart Emergency Corridor</span>
            <span className="text-slate-600">·</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-mono ${
                sseConnected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <Radio className="w-3 h-3" />
              {sseConnected ? 'Real-Time SSE Connected' : 'Connecting SSE...'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
            {activeView === 'operator'
              ? 'Ambulance Operator View (Simulated Demo)'
              : 'Participating Driver View (Simulated Demo)'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 bg-[#0D1B2A] p-1">
            <button
              type="button"
              onClick={() => setActiveView('operator')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'operator'
                  ? 'bg-rose-500 text-white'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              Ambulance Operator
            </button>
            <button
              type="button"
              onClick={() => setActiveView('driver')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeView === 'driver'
                  ? 'bg-teal-500 text-[#04131C]'
                  : 'text-slate-300 hover:text-slate-100'
              }`}
            >
              Driver View
            </button>
          </div>

          <a
            href={`/?tab=navigate&driverId=${encodeURIComponent(
              corridorPreset === 'bengaluru_banashankari' ? 'blr-driver-jayanagar' : selectedDriverId,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/20"
          >
            Open Driver Navigate Tab
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={`/?tab=emergency&view=driver&driverId=${encodeURIComponent(selectedDriverId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-2 text-xs font-medium text-teal-300 hover:bg-teal-500/20"
          >
            Open Driver Tab
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href="/?tab=emergency&view=operator"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            Open Operator Tab
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Mandatory Security & Simulation Safety Boundary Banner */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.07] px-4 py-3.5 text-xs text-amber-100 leading-relaxed"
      >
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong>Simulated Demonstration Mode Only:</strong>{' '}
          {snapshot?.realEmergencyDisabledNotice ??
            'Real-world emergency activation is disabled until official dispatch authority verification is integrated.'}{' '}
          No patient data is collected or exposed, traffic signals are never controlled, and road
          clearance is never guaranteed.
        </div>
      </div>

      {/* ===================== AMBULANCE OPERATOR VIEW ===================== */}
      {activeView === 'operator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            {/* Step 1: Operator Demo Authorization */}
            <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-teal-400" />
                  1. Operator Authorization (Demo Only)
                </h2>
                {operatorToken && (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] text-emerald-300">
                    Authorized Demo
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs text-slate-100"
                  placeholder="Demo operator callsign"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleAuthorizeOperator()}
                  className="rounded-lg bg-teal-500 px-3.5 py-2 text-xs font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-50 whitespace-nowrap"
                >
                  {operatorToken ? 'Re-Authorize' : 'Authorize Demo'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Unauthenticated activation and real-world live dispatch mode are blocked at the API layer.
              </p>
            </section>

            {/* Step 2: Hospital Destination & Route Confirmation */}
            <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-5 space-y-3.5">
              <h2 className="text-sm font-semibold text-slate-100">
                2. Simulated Corridor & Hospital Route
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isJourneyActive}
                  onClick={() => setCorridorPreset('bengaluru_banashankari')}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                    corridorPreset === 'bengaluru_banashankari'
                      ? 'border-rose-400 bg-rose-500/15 text-rose-100'
                      : 'border-slate-700 bg-[#081423] text-slate-300'
                  }`}
                >
                  Bengaluru Corridor
                  <span className="block text-[10px] font-normal text-slate-400">
                    Banashankari → Jayadeva (2 km / 300 m)
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isJourneyActive}
                  onClick={() => setCorridorPreset('default_metro')}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                    corridorPreset === 'default_metro'
                      ? 'border-teal-400 bg-teal-500/15 text-teal-100'
                      : 'border-slate-700 bg-[#081423] text-slate-300'
                  }`}
                >
                  Metro Demo Graph
                  <span className="block text-[10px] font-normal text-slate-400">
                    Central Hub → District Hospital
                  </span>
                </button>
              </div>
              {corridorPreset === 'default_metro' && (
                <select
                  value={destinationNodeId}
                  disabled={isJourneyActive}
                  onChange={(e) => setDestinationNodeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#081423] px-3 py-2.5 text-sm text-slate-100 disabled:opacity-60"
                >
                  <option value="district-hospital">District General Hospital (Medical Quarter)</option>
                  <option value="civic-center">Civic Center Square (Staging Hub)</option>
                </select>
              )}

              {candidateRouting && (
                <div className="space-y-2">
                  {candidateRouting.candidateRoutes.map((route) => {
                    const isPicked = selectedRouteId === route.routeId;
                    return (
                      <button
                        key={route.routeId}
                        type="button"
                        disabled={isJourneyActive}
                        onClick={() => setSelectedRouteId(route.routeId)}
                        className={`w-full text-left rounded-lg border p-3 text-xs transition-colors ${
                          isPicked
                            ? 'border-rose-400 bg-rose-500/10 text-slate-100'
                            : 'border-slate-700/70 bg-[#081423] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span>{route.corridorName}</span>
                          <span className="font-mono text-teal-300">
                            {route.totalDistanceKm} km (demo)
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Suitability {route.scoreBreakdown.suitabilityScore}/100 · Evidence{' '}
                          {route.evidenceCoveragePercent}% · {route.bottlenecks.length} bottleneck(s)
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {operatorError && (
                <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {operatorError}
                </div>
              )}

              {!isJourneyActive ? (
                <button
                  type="button"
                  disabled={isBusy || !operatorToken}
                  onClick={() => void handleActivateJourney()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-45 transition-colors"
                >
                  <Siren className="w-4 h-4" />
                  Activate Simulated Emergency Journey
                </button>
              ) : (
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 font-medium">Ambulance Progress Slider</span>
                      <span className="font-mono text-rose-300">
                        {activeJourney.ambulanceDistanceKm.toFixed(2)} /{' '}
                        {activeJourney.confirmedRoute.totalDistanceKm.toFixed(1)} km
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Ambulance corridor progress slider"
                      min={0}
                      max={activeJourney.confirmedRoute.totalDistanceKm}
                      step={0.05}
                      value={activeJourney.ambulanceDistanceKm}
                      onChange={(e) => void handleSliderProgress(Number(e.target.value))}
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStepAmbulance()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-500 px-3 py-2 text-xs font-semibold text-[#04131C] hover:bg-teal-400"
                    >
                      <StepForward className="w-4 h-4" />
                      Step Forward (+0.55 km)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoDriving((prev) => !prev)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-400/50 bg-teal-500/10 px-3 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/20"
                    >
                      {autoDriving ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {autoDriving ? 'Pause Auto-Move' : 'Auto-Simulate'}
                    </button>
                  </div>

                  {activeJourney.alternativeRoutes.length > 0 && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSwitchRoute(activeJourney.alternativeRoutes[0].routeId)}
                      className="w-full rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                    >
                      Switch Route → {activeJourney.alternativeRoutes[0].corridorName} (Recalculates Corridor)
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleEndJourney()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    <Square className="w-3.5 h-3.5" />
                    End Emergency Journey (Cancel All Alerts)
                  </button>
                </div>
              )}
            </section>

            {/* Live Corridor Metrics */}
            {activeJourney && (
              <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">
                    Journey Status:{' '}
                    <span className={isJourneyActive ? 'text-rose-400' : 'text-slate-400'}>
                      {activeJourney.status.toUpperCase()}
                    </span>
                  </span>
                  <span className="font-mono text-amber-300">
                    Alerted Drivers: {activeJourney.alertedDriverCount}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all"
                    style={{ width: `${Math.round(activeJourney.progressFraction * 100)}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-400 flex justify-between">
                  <span>Current: {activeJourney.currentSegmentName}</span>
                  <span className="font-mono">
                    {activeJourney.ambulanceDistanceKm} / {activeJourney.confirmedRoute.totalDistanceKm} km (demo)
                  </span>
                </div>
              </section>
            )}
          </div>

          {/* Right: Map + Participating Drivers Targeting Matrix */}
          <div className="lg:col-span-7 space-y-4">
            <EmergencyCorridorMap
              segments={network?.segments ?? []}
              snapshot={snapshot}
            />

            <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Participating Simulated Drivers ({snapshot?.targetEvaluations.length ?? 0})
                </h3>
                <span className="text-xs font-mono text-amber-300">
                  {snapshot?.targetEvaluations.filter((t) => t.shouldAlert).length ?? 0} actively alerted
                </span>
              </div>
              <div className="divide-y divide-slate-800/80">
                {(snapshot?.targetEvaluations ?? []).map((ev) => (
                  <div
                    key={ev.driverId}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-100 flex items-center gap-2">
                        <span>{ev.label}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-teal-300">
                          lang: {ev.preferredLanguage}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {ev.segmentName} · direction: {ev.direction}
                      </div>
                    </div>
                    <div className="text-right">
                      {ev.shouldAlert ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            ev.alertStage === 'proximity'
                              ? 'bg-red-500/25 border-red-400/60 text-red-100'
                              : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          }`}
                        >
                          <Bell className="w-3 h-3" />
                          {ev.alertStage === 'proximity' ? 'Stage 2 Proximity' : 'Stage 1 Advance'} (
                          {(ev.distanceAheadKm ?? 0) < 1
                            ? `${Math.round((ev.distanceAheadKm ?? 0) * 1000)} m`
                            : `${ev.distanceAheadKm} km`}{' '}
                          ahead)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-400">
                          <BellOff className="w-3 h-3" />
                          No Alert ({ev.reason.replace(/_/g, ' ')})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ===================== PARTICIPATING DRIVER VIEW ===================== */}
      {activeView === 'driver' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Driver Controls */}
          <div className="lg:col-span-5 space-y-4">
            <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">
                1. Select Simulated Driver Profile
              </h2>
              <div className="space-y-2">
                {(snapshot?.drivers ?? []).map((drv) => {
                  const isCurrent = drv.driverId === selectedDriverId;
                  return (
                    <button
                      key={drv.driverId}
                      type="button"
                      onClick={() => {
                        setSelectedDriverId(drv.driverId);
                        setClearedNotice(null);
                      }}
                      className={`w-full text-left rounded-lg border p-3 text-xs transition-colors ${
                        isCurrent
                          ? 'border-teal-400 bg-teal-500/12 text-slate-100'
                          : 'border-slate-700/70 bg-[#081423] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>{drv.label}</span>
                        <span className="font-mono text-teal-300">{drv.preferredLanguage}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {drv.segmentName} · {Math.round(drv.segmentProgress * 100)}% · {drv.direction}
                      </div>
                    </button>
                  );
                })}
              </div>

              {currentDriver && (
                <div className="border-t border-slate-800 pt-4 space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-teal-400" />
                      Driver’s Independent Preferred Language
                    </label>
                    <select
                      value={currentDriver.preferredLanguage}
                      onChange={(e) =>
                        void handleUpdateDriver({ preferredLanguage: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs text-slate-100"
                    >
                      {LANGUAGE_CATALOG.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.nativeName} — {lang.englishName} ({lang.region}
                          {lang.dir === 'rtl' ? ', RTL' : ''})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-300">
                      Simulated Road Segment
                    </label>
                    <select
                      value={currentDriver.segmentId}
                      onChange={(e) => void handleUpdateDriver({ segmentId: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs text-slate-100"
                    >
                      {(network?.segments ?? []).map((seg) => (
                        <option key={seg.id} value={seg.id}>
                          {seg.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-300">Direction</label>
                      <select
                        value={currentDriver.direction}
                        onChange={(e) =>
                          void handleUpdateDriver({
                            direction: e.target.value as DriverDirection,
                          })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#081423] px-2.5 py-2 text-xs text-slate-100"
                      >
                        <option value="forward">Forward (with corridor)</option>
                        <option value="reverse">Reverse (opposite)</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-300">
                        Position ({Math.round(currentDriver.segmentProgress * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0.05}
                        max={0.95}
                        step={0.05}
                        value={currentDriver.segmentProgress}
                        onChange={(e) =>
                          void handleUpdateDriver({
                            segmentProgress: Number(e.target.value),
                          })
                        }
                        className="w-full accent-teal-400 mt-2"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={soundEnabled}
                        onChange={(e) => setSoundEnabled(e.target.checked)}
                        className="accent-teal-400"
                      />
                      Alert Chime
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={voiceEnabled}
                        onChange={(e) => setVoiceEnabled(e.target.checked)}
                        className="accent-teal-400"
                      />
                      Voice Announcement
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={realLocationConsent}
                        onChange={(e) => setRealLocationConsent(e.target.checked)}
                        className="accent-teal-400"
                      />
                      Consent for Real GPS (Demo uses simulated)
                    </label>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right: Live Localized Notification Display + Map */}
          <div className="lg:col-span-7 space-y-4">
            {/* Active Localized Emergency Notification */}
            {driverAlert ? (
              <section
                role="alert"
                dir={driverAlert.dir}
                className="rounded-2xl border-2 border-amber-400 bg-rose-950/70 p-6 space-y-4 shadow-xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                    <Siren className="w-4 h-4" />
                    {driverResolvedLang.pack.emergencyDemoTag}
                  </span>
                  <span className="text-xs font-mono text-amber-200">
                    Language: {driverAlert.requestedLanguage} ({driverAlert.dir.toUpperCase()})
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  {driverAlert.headline}
                </h2>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#07111E]/80 border border-amber-400/30 p-3.5">
                    <div className="text-xs text-amber-200">{driverAlert.distanceLabel}</div>
                  </div>
                  <div className="rounded-xl bg-[#07111E]/80 border border-amber-400/30 p-3.5">
                    <div className="text-xs text-amber-200">{driverAlert.etaLabel}</div>
                  </div>
                </div>

                <p className="text-sm text-amber-50 leading-relaxed font-medium">
                  {driverAlert.giveWayInstruction}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => speakAlert(driverAlert)}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-[#04131C] hover:bg-amber-300"
                  >
                    <Volume2 className="w-4 h-4" />
                    {driverResolvedLang.pack.emergencyVoiceButton}
                  </button>
                  <span className="text-[11px] text-amber-200/80">
                    {driverAlert.safetyDisclaimer}
                  </span>
                </div>

                {driverAlert.fallbackNotice && (
                  <div className="rounded-lg border border-amber-400/30 bg-[#081423] p-2.5 text-[11px] text-amber-200">
                    {driverAlert.fallbackNotice}
                  </div>
                )}
                {voiceStatusNote && (
                  <div className="rounded-lg border border-slate-700 bg-[#081423] p-2.5 text-[11px] text-slate-300">
                    {voiceStatusNote}
                  </div>
                )}
              </section>
            ) : (
              <section
                dir={driverResolvedLang.dir}
                className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-6 space-y-2"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-teal-300">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{driverResolvedLang.pack.emergencyNoAlertNotice}</span>
                </div>
                {clearedNotice && (
                  <p className="text-xs text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{clearedNotice}</span>
                  </p>
                )}
                {currentDriverEval && (
                  <p className="text-xs text-slate-400">
                    Targeting status for <strong>{currentDriverEval.label}</strong>:{' '}
                    <span className="font-mono text-slate-200">
                      {currentDriverEval.reason.replace(/_/g, ' ')}
                    </span>
                  </p>
                )}
              </section>
            )}

            <EmergencyCorridorMap
              segments={network?.segments ?? []}
              snapshot={snapshot}
              highlightDriverId={selectedDriverId}
            />
          </div>
        </div>
      )}
    </div>
  );
}
