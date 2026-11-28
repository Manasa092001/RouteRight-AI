import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CheckCircle2,
  CornerUpLeft,
  CornerUpRight,
  Crosshair,
  ExternalLink,
  Flag,
  HelpCircle,
  Navigation,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  LiveGpsFix,
  RouteItem,
  SupportedLanguageCode,
  TrafficLight,
  VehicleId,
} from '../types';
import { getUiStrings } from '../data/translations';
import {
  getNavAnnouncementText,
  ManeuverKind,
  parseAndLocalizeManeuver,
  speechService,
} from '../services/speechService';
import { NavVehicleMarker, RouteMap } from './RouteMap';

interface Props {
  route: RouteItem;
  vehicle: VehicleId;
  destinationLabel: string;
  googleMapsUrl: string;
  language: SupportedLanguageCode;
  liveGps: LiveGpsFix | null;
  ambulancePosition?: [number, number] | null;
  onLiveGpsUpdate: (fix: LiveGpsFix) => void;
  onStopNavigation: () => void;
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function computeBearingDeg(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLng = toRad(b[1] - a[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function resolveLight(route: RouteItem): TrafficLight {
  if (route.traffic_light) return route.traffic_light;
  if (route.rating === 'Suitable') return 'green';
  if (route.rating === 'Unsuitable') return 'red';
  return 'orange';
}

function formatTurnDistance(km: number): string {
  if (km >= 1) return `${km.toFixed(1)} km`;
  const m = Math.max(50, Math.round((km * 1000) / 50) * 50);
  return `${m} m`;
}

function formatEtaClock(remainingMin: number): string {
  const arrival = new Date(Date.now() + remainingMin * 60_000);
  return arrival.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function ManeuverArrowIcon({ kind, size = 'lg' }: { kind: ManeuverKind; size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'h-9 w-9 shrink-0 text-white' : 'h-4 w-4 shrink-0 text-emerald-100';
  switch (kind) {
    case 'left':
      return <CornerUpLeft className={cls} />;
    case 'right':
      return <CornerUpRight className={cls} />;
    case 'slight_left':
      return <ArrowUpLeft className={cls} />;
    case 'slight_right':
    case 'exit':
      return <ArrowUpRight className={cls} />;
    case 'uturn':
      return <Undo2 className={cls} />;
    case 'roundabout':
      return <RefreshCw className={cls} />;
    case 'arrive':
      return <Flag className={cls} />;
    default:
      return <ArrowUp className={cls} />;
  }
}

/**
 * Map-First Google Maps-Inspired Active Navigation Interface:
 * - Full-viewport layout (minimal scrolling on desktop & mobile).
 * - Large green top turn-by-turn card with arrow, turn distance, road name & "Then" preview.
 * - Street-level Leaflet camera (zoom 17) keeping the moving vehicle SVG in lower-middle.
 * - Floating Back to Routes, Mute/Unmute, Replay Voice, Recenter, and Simulate controls.
 * - Compact bottom panel with ETA clock, remaining time/distance, destination, vehicle,
 *   accessibility status, Open in Google Maps, and End Navigation.
 * - Dedicated Arrival panel preserving street-level zoom around the destination.
 */
export const NavigationView: React.FC<Props> = ({
  route,
  vehicle,
  destinationLabel,
  googleMapsUrl,
  language,
  liveGps,
  ambulancePosition = null,
  onLiveGpsUpdate,
  onStopNavigation,
}) => {
  const t = getUiStrings(language);
  const watchIdRef = useRef<number | null>(null);
  const lastSpokenStepRef = useRef<string>('');
  const announcedStartRef = useRef<boolean>(false);

  const [mode, setMode] = useState<'live' | 'demo'>('live');
  const [simRunning, setSimRunning] = useState(false);
  const [simIndex, setSimIndex] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceWarning, setVoiceWarning] = useState<string | null>(null);
  const [followVehicle, setFollowVehicle] = useState(true);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);

  const coords = route.coordinates;
  const maneuvers = route.maneuvers ?? [];
  const light = resolveLight(route);

  useEffect(() => {
    speechService.cancelAll();
    lastSpokenStepRef.current = '';
    setVoiceWarning(null);
  }, [language]);

  useEffect(() => {
    return () => {
      speechService.cancelAll();
    };
  }, []);

  useEffect(() => {
    if (!announcedStartRef.current && voiceEnabled) {
      announcedStartRef.current = true;
      const startMsg = getNavAnnouncementText('start', language, destinationLabel);
      const res = speechService.speakNavEvent('start', startMsg, language);
      if (res.missingVoice) setVoiceWarning(res.reason || null);
    }
  }, [destinationLabel, language, voiceEnabled]);

  // Live GPS watchPosition (strictly separate from Demo mode)
  useEffect(() => {
    if (mode === 'demo') {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsStatusMsg(t.gpsUnavailable);
      return;
    }

    setGpsStatusMsg(null);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        onLiveGpsUpdate({
          lat,
          lng,
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0,
          timestamp: pos.timestamp || Date.now(),
          isWatching: true,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatusMsg(t.gpsPermissionDenied);
        } else if (err.code === err.TIMEOUT) {
          setGpsStatusMsg(t.gpsTimeout);
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
    watchIdRef.current = id;

    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [mode, onLiveGpsUpdate, t.gpsPermissionDenied, t.gpsTimeout, t.gpsUnavailable]);

  // Demo simulation timer along actual selected route geometry
  useEffect(() => {
    if (mode !== 'demo' || !simRunning || coords.length < 2) return;
    const stepSize = Math.max(1, Math.floor(coords.length / 24));
    const timer = window.setInterval(() => {
      setSimIndex((prev) => {
        const next = prev + stepSize;
        if (next >= coords.length - 1) {
          setSimRunning(false);
          return coords.length - 1;
        }
        return next;
      });
    }, 750);
    return () => window.clearInterval(timer);
  }, [mode, simRunning, coords.length]);

  const liveProjection = useMemo(() => {
    if (mode !== 'live' || !liveGps || coords.length < 2) {
      return { index: 0, offRouteKm: 0, isOffRoute: false };
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    const pt: [number, number] = [liveGps.lat, liveGps.lng];
    for (let i = 0; i < coords.length; i++) {
      const d = haversineKm(pt, coords[i]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const isOffRoute = bestDist > 0.35;
    return {
      index: isOffRoute ? 0 : bestIdx,
      offRouteKm: Number(bestDist.toFixed(1)),
      isOffRoute,
    };
  }, [mode, liveGps, coords]);

  const activeRouteIndex =
    mode === 'demo'
      ? Math.min(simIndex, Math.max(0, coords.length - 1))
      : liveProjection.index;

  const progressFraction =
    coords.length > 1 ? activeRouteIndex / (coords.length - 1) : 0;
  const arrived = progressFraction >= 0.99;

  const remainingKm = arrived
    ? 0
    : Math.max(0.1, Number((route.distance_km * (1 - progressFraction)).toFixed(1)));
  const remainingMin = arrived
    ? 0
    : Math.max(1, Math.round(route.duration_min * (1 - progressFraction)));
  const etaClock = formatEtaClock(remainingMin);

  // Active maneuver + "Then" next maneuver preview
  const { activeTurn, nextTurnPreview } = useMemo(() => {
    if (arrived) {
      return {
        activeTurn: {
          maneuverId: 'arrived',
          distKm: 0,
          parsed: parseAndLocalizeManeuver('Arrive at destination', 0, language),
        },
        nextTurnPreview: null,
      };
    }
    if (maneuvers.length === 0) {
      return {
        activeTurn: {
          maneuverId: 'straight-fallback',
          distKm: remainingKm,
          parsed: parseAndLocalizeManeuver(`Continue toward ${destinationLabel}`, remainingKm, language),
        },
        nextTurnPreview: null,
      };
    }
    const idx = maneuvers.findIndex((m) => (m.shape_index ?? 0) >= activeRouteIndex && m.instruction);
    const chosenIdx = idx >= 0 ? idx : maneuvers.length - 1;
    const man = maneuvers[chosenIdx];
    const distKm = Math.max(0.05, Number(man.distance_km || remainingKm));
    const nextMan = maneuvers[chosenIdx + 1];
    return {
      activeTurn: {
        maneuverId: `m-${chosenIdx}-${man.shape_index ?? 0}`,
        distKm,
        parsed: parseAndLocalizeManeuver(man.instruction, distKm, language),
      },
      nextTurnPreview: nextMan
        ? parseAndLocalizeManeuver(nextMan.instruction, Number(nextMan.distance_km || 0.2), language)
        : null,
    };
  }, [arrived, maneuvers, activeRouteIndex, remainingKm, destinationLabel, language]);

  // Spoken turn-by-turn audio (deduplicated; announces arrival once)
  useEffect(() => {
    if (!voiceEnabled) return;
    if (mode === 'live' && liveProjection.isOffRoute) {
      const key = `offroute:${language}`;
      if (lastSpokenStepRef.current !== key) {
        lastSpokenStepRef.current = key;
        const res = speechService.speak(
          getNavAnnouncementText('off_route', language),
          language,
          'navigation'
        );
        if (res.missingVoice) setVoiceWarning(res.reason || null);
      }
      return;
    }

    const stepKey = `${activeTurn.maneuverId}:${language}`;
    if (lastSpokenStepRef.current !== stepKey && (mode === 'demo' || activeRouteIndex > 0 || arrived)) {
      lastSpokenStepRef.current = stepKey;
      const res = speechService.speakNavManeuver(
        activeTurn.parsed.kind,
        activeTurn.parsed.localizedText,
        language
      );
      if (res.missingVoice) setVoiceWarning(res.reason || null);
    }
  }, [
    voiceEnabled,
    mode,
    liveProjection.isOffRoute,
    activeTurn.maneuverId,
    activeTurn.parsed.kind,
    activeTurn.parsed.localizedText,
    activeRouteIndex,
    arrived,
    language,
  ]);

  const completedCoords = useMemo(() => {
    if (activeRouteIndex < 1 || coords.length < 2) return [];
    return coords.slice(0, activeRouteIndex + 1);
  }, [coords, activeRouteIndex]);

  const navVehicle: NavVehicleMarker | null = useMemo(() => {
    if (coords.length < 2) return null;
    if (mode === 'demo') {
      const curr = coords[activeRouteIndex];
      const next = coords[Math.min(activeRouteIndex + 1, coords.length - 1)];
      const prev = coords[Math.max(activeRouteIndex - 1, 0)];
      const heading =
        activeRouteIndex < coords.length - 1
          ? computeBearingDeg(curr, next)
          : computeBearingDeg(prev, curr);
      return {
        vehicle,
        lat: curr[0],
        lng: curr[1],
        headingDeg: heading,
        isSimulated: true,
      };
    }
    if (liveGps && !liveProjection.isOffRoute) {
      const nextIdx = Math.min(activeRouteIndex + 1, coords.length - 1);
      const heading = computeBearingDeg(coords[activeRouteIndex], coords[nextIdx]);
      return {
        vehicle,
        lat: liveGps.lat,
        lng: liveGps.lng,
        headingDeg: heading,
        isSimulated: false,
      };
    }
    // Start vehicle marker cleanly at route start (never jump to unrelated distant GPS)
    return {
      vehicle,
      lat: coords[0][0],
      lng: coords[0][1],
      headingDeg: computeBearingDeg(coords[0], coords[1]),
      isSimulated: false,
    };
  }, [mode, coords, activeRouteIndex, liveGps, liveProjection.isOffRoute, vehicle]);

  const lightBadge =
    light === 'green'
      ? {
          text: t.greenSuitable,
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        }
      : light === 'red'
      ? {
          text: t.redIncompatible,
          cls: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
        }
      : {
          text: t.orangeCaution,
          cls: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        };

  const handleExitNavigation = () => {
    setSimRunning(false);
    speechService.cancelAll();
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    onStopNavigation();
  };

  return (
    <section
      data-testid="navigation-view"
      className="flex h-[calc(100vh-61px)] min-h-[540px] w-full flex-col overflow-hidden bg-slate-950"
    >
      {/* 1. Large Green Google Maps-Inspired Top Turn Banner */}
      <div
        data-testid="nav-turn-banner"
        className="z-20 shrink-0 bg-emerald-700 px-4 py-3 text-white shadow-md dark:bg-emerald-800"
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-900/50 sm:h-14 sm:w-14">
            <ManeuverArrowIcon kind={activeTurn.parsed.kind} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-100">
              {!arrived && (
                <span className="rounded-md bg-emerald-950/55 px-2 py-0.5 text-sm font-extrabold text-white">
                  {formatTurnDistance(activeTurn.distKm)}
                </span>
              )}
              <span className="truncate">
                {activeTurn.parsed.roadName || route.name}
              </span>
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                {mode === 'demo' ? t.simulatedDemoMode : t.liveGpsTracking}
              </span>
            </div>
            <h2
              data-testid="nav-next-instruction"
              className="mt-0.5 truncate text-base font-extrabold leading-snug sm:text-xl"
            >
              {activeTurn.parsed.localizedText}
            </h2>
          </div>
        </div>

        {/* Next Maneuver ("Then") Preview Strip */}
        {!arrived && nextTurnPreview && (
          <div className="mx-auto mt-2 flex max-w-5xl items-center gap-2 rounded-xl bg-emerald-900/45 px-3 py-1 text-xs font-semibold text-emerald-100">
            <span className="opacity-75">Then</span>
            <ManeuverArrowIcon kind={nextTurnPreview.kind} size="sm" />
            <span className="truncate">{nextTurnPreview.localizedText}</span>
          </div>
        )}
      </div>

      {/* 2. Large Interactive Full-Viewport Map with Floating Navigation Controls */}
      <div className="relative flex-1 overflow-hidden">
        <RouteMap
          routes={[route]}
          selectedRouteId={route.id}
          navVehicle={navVehicle}
          navigationMode={true}
          completedCoords={completedCoords}
          followVehicle={followVehicle}
          recenterNonce={recenterNonce}
          onUserMapInteract={() => setFollowVehicle(false)}
          ambulancePosition={ambulancePosition}
          onSelectRoute={() => {}}
        />

        {/* Top-Left Floating Back to Routes Pill */}
        <div className="pointer-events-none absolute left-3 top-3 z-[500] flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="back-to-routes-btn"
            onClick={handleExitNavigation}
            className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-slate-800 shadow-md backdrop-blur-xs transition hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.backToRoutes}
          </button>

          {!arrived && (
            <button
              type="button"
              data-testid="simulate-nav-btn"
              onClick={() => {
                if (mode === 'demo' && simRunning) {
                  setSimRunning(false);
                } else {
                  setMode('demo');
                  setFollowVehicle(true);
                  setSimIndex((prev) => (prev >= coords.length - 1 ? 0 : prev));
                  setSimRunning(true);
                }
              }}
              className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-xs font-bold text-amber-950 shadow-md backdrop-blur-xs transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-200"
            >
              {mode === 'demo' && simRunning ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {mode === 'demo' && simRunning ? t.stopSimulation : t.simulateNavigation}
            </button>
          )}
        </div>

        {/* Right Floating Navigation Action Buttons: Voice, Replay, Recenter */}
        <div className="pointer-events-none absolute right-3 top-3 z-[500] flex flex-col gap-2">
          <button
            type="button"
            data-testid="nav-mute-btn"
            aria-label={voiceEnabled ? 'Mute navigation voice' : 'Unmute navigation voice'}
            title={voiceEnabled ? 'Mute voice' : 'Unmute voice'}
            onClick={() => {
              if (voiceEnabled) speechService.cancelAll();
              setVoiceEnabled((prev) => !prev);
            }}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-800 shadow-md transition hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
          >
            {voiceEnabled ? (
              <Volume2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <VolumeX className="h-5 w-5 text-red-500" />
            )}
          </button>

          <button
            type="button"
            data-testid="nav-replay-voice-btn"
            aria-label="Replay voice instruction"
            title={t.replayVoice}
            onClick={() => {
              const res = speechService.speakNavManeuver(
                activeTurn.parsed.kind,
                activeTurn.parsed.localizedText,
                language
              );
              setVoiceWarning(res.missingVoice ? res.reason || null : null);
            }}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-md transition hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
          >
            <RefreshCw className="h-4 w-4 text-blue-600" />
          </button>

          <button
            type="button"
            data-testid="recenter-map-btn"
            aria-label="Recenter map on vehicle"
            title="Recenter"
            onClick={() => {
              setFollowVehicle(true);
              setRecenterNonce((n) => n + 1);
            }}
            className={[
              'pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border shadow-md transition',
              followVehicle
                ? 'border-slate-200 bg-white/95 text-blue-600 hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-blue-400'
                : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700',
            ].join(' ')}
          >
            <Crosshair className="h-5 w-5" />
          </button>
        </div>

        {/* Floating Notice Chip (Off-route / Voice Warning) */}
        {(voiceWarning || (mode === 'live' && liveProjection.isOffRoute) || (gpsStatusMsg && mode === 'live')) && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[500] flex justify-center">
            <div className="pointer-events-auto flex max-w-xl items-center gap-2 rounded-full border border-amber-300 bg-amber-50/95 px-3.5 py-1.5 text-xs font-semibold text-amber-950 shadow-md backdrop-blur-xs dark:border-amber-800 dark:bg-amber-950/90 dark:text-amber-100">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span className="truncate">
                {voiceWarning ||
                  (mode === 'live' && liveProjection.isOffRoute
                    ? `Live GPS is ${liveProjection.offRouteKm} km from route — tap ${t.simulateNavigation}`
                    : gpsStatusMsg)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 3. Compact Bottom Navigation Panel OR Destination Reached Panel */}
      <div className="z-20 shrink-0 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:border-slate-800 dark:bg-slate-900">
        {arrived ? (
          <div
            data-testid="arrival-panel"
            className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Flag className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                  {t.arrivedAtDestination}
                </h3>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span data-testid="nav-remaining-distance">0 km</span> · {destinationLabel} ·{' '}
                  {t.vehicles[vehicle]}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="arrival-back-btn"
                onClick={handleExitNavigation}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {t.backToRoutes}
              </button>
              <button
                type="button"
                data-testid="arrival-done-btn"
                onClick={handleExitNavigation}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            {/* ETA + Remaining Distance & Time */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-5">
              <div>
                <span
                  data-testid="nav-remaining-time"
                  className="block text-xl font-extrabold leading-none text-emerald-700 dark:text-emerald-400"
                >
                  {remainingMin} min
                </span>
                <span className="mt-0.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span data-testid="nav-remaining-distance">{remainingKm} km</span> · ETA{' '}
                  <span data-testid="nav-eta-clock">{etaClock}</span>
                </span>
              </div>

              <div className="hidden h-8 w-px bg-slate-200 sm:block dark:bg-slate-800" />

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <Navigation className="h-3.5 w-3.5 text-blue-600" />
                    {t.vehicles[vehicle]}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${lightBadge.cls}`}
                  >
                    {light === 'green' && <CheckCircle2 className="h-3 w-3" />}
                    {light === 'orange' && <HelpCircle className="h-3 w-3" />}
                    {light === 'red' && <ShieldAlert className="h-3 w-3" />}
                    {lightBadge.text}
                  </span>
                </div>
                <p className="mt-0.5 max-w-[220px] truncate text-xs text-slate-500 sm:max-w-[300px] dark:text-slate-400">
                  {destinationLabel}
                </p>
              </div>
            </div>

            {/* Compact Action Buttons */}
            <div className="flex items-center gap-2">
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t.googleMapsWarning}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className="hidden sm:inline">{t.openInGoogleMaps}</span>
                <span className="sm:hidden">Maps</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <button
                type="button"
                data-testid="stop-navigation-btn"
                onClick={handleExitNavigation}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-red-700"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                {t.stopNavigation}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
