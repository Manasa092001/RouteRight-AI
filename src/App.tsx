import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Eye,
  Globe,
  HelpCircle,
  Info,
  Link2,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  Route as RouteIcon,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import {
  ConfidenceLevel,
  DriverPlacement,
  EmergencyCorridorSnapshot,
  LiveGpsFix,
  PlaceSuggestion,
  RouteItem,
  RoutesResponse,
  SupportedLanguageCode,
  TrafficLight,
  VEHICLE_OPTIONS,
  VehicleId,
} from './types';
import { GOOGLE_ANANTA_PLACE, GOOGLE_BAGMANE_PLACE } from './data/indianPlaces';
import {
  getLanguageMeta,
  loadSavedLanguage,
  saveLanguage,
  SUPPORTED_LANGUAGES,
} from './data/languages';
import { getUiStrings } from './data/translations';
import { speechService } from './services/speechService';
import { PlaceAutocompleteInput } from './components/PlaceAutocompleteInput';
import { VehicleIllustration } from './components/VehicleIllustration';
import { RouteMap } from './components/RouteMap';
import { ExplainDrawer } from './components/ExplainDrawer';
import { GlobalEmergencyBanner } from './components/GlobalEmergencyBanner';
import { EmergencyCorridorPanel } from './components/EmergencyCorridorPanel';
import { RoadPhotoModal } from './components/RoadPhotoModal';
import { NavigationView } from './components/NavigationView';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

const CONFIDENCE_BADGE: Record<ConfidenceLevel, string> = {
  Verified:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  Likely:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Uncertain:
    'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800',
};

function resolveTrafficLight(route: RouteItem): TrafficLight {
  if (route.traffic_light) return route.traffic_light;
  if (route.rating === 'Suitable') return 'green';
  if (route.rating === 'Unsuitable') return 'red';
  return 'orange';
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

function isWithinIndia(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 6.5 &&
    lat <= 37.6 &&
    lng >= 68.0 &&
    lng <= 97.5
  );
}

function buildGoogleMapsHandoffUrl(
  origin: [number, number] | null | undefined,
  dest: [number, number] | null | undefined,
  startLabel: string,
  destLabel: string
): string {
  const oParam = origin ? `${origin[0]},${origin[1]}` : startLabel;
  const dParam = dest ? `${dest[0]},${dest[1]}` : destLabel;
  const params = new URLSearchParams({
    api: '1',
    origin: oParam,
    destination: dParam,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export default function App() {
  const [vehicle, setVehicle] = useState<VehicleId>('car');
  const [startText, setStartText] = useState('');
  const [destText, setDestText] = useState('');
  const [startPlace, setStartPlace] = useState<PlaceSuggestion | null>(null);
  const [destPlace, setDestPlace] = useState<PlaceSuggestion | null>(null);

  // Separated location states: actual GPS fix vs manual/demo/map-pin origin
  const [liveGps, setLiveGps] = useState<LiveGpsFix | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [focusGpsNonce, setFocusGpsNonce] = useState(0);
  const gpsSeqRef = useRef(0);
  const gpsRefineWatchRef = useRef<number | null>(null);
  const gpsRefineTimerRef = useRef<number | null>(null);

  // Active Navigation screen + Orange caution confirmation + Demo GPS isolation
  const [navigating, setNavigating] = useState(false);
  const [orangeConfirmOpen, setOrangeConfirmOpen] = useState(false);
  const [hideLiveGpsOnMap, setHideLiveGpsOnMap] = useState(false);
  const [corridorSessionId] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('corridor_session')?.trim();
      if (fromUrl) return fromUrl.slice(0, 32);
      const saved = sessionStorage.getItem('routeright_corridor_session');
      if (saved) return saved;
      const fresh = `sess-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem('routeright_corridor_session', fresh);
      return fresh;
    } catch {
      return 'default';
    }
  });

  // Google Maps link import & map-pin fallback state ('start' | 'dest' | null)
  const [mapsLinkOpen, setMapsLinkOpen] = useState(false);
  const [mapsLinkInput, setMapsLinkInput] = useState('');
  const [mapsLinkLoading, setMapsLinkLoading] = useState(false);
  const [mapsLinkError, setMapsLinkError] = useState<string | null>(null);
  const [pinPickTarget, setPinPickTarget] = useState<'start' | 'dest' | null>(null);

  // Routing & results state
  const [loading, setLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [results, setResults] = useState<RoutesResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [explainedRoute, setExplainedRoute] = useState<RouteItem | null>(null);

  // Header & secondary states
  const [darkMode, setDarkMode] = useState(false);
  const [language, setLanguage] = useState<SupportedLanguageCode>(() => loadSavedLanguage());
  const [demoEmergencyLang, setDemoEmergencyLang] = useState<SupportedLanguageCode | null>(null);
  const [driverPlacement, setDriverPlacement] = useState<DriverPlacement>('ahead');
  const [corridorSnapshot, setCorridorSnapshot] = useState<EmergencyCorridorSnapshot | null>(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);

  const requestSeqRef = useRef(0);
  const t = getUiStrings(language);
  const langMeta = getLanguageMeta(language);

  const enterNavigation = useCallback(() => {
    setOrangeConfirmOpen(false);
    setNavigating(true);
    try {
      window.history.pushState({ routerightNav: true }, '');
    } catch {
      // Ignore history API errors in restricted environments
    }
  }, []);

  const exitNavigation = useCallback(() => {
    setNavigating(false);
    try {
      if (window.history.state && (window.history.state as { routerightNav?: boolean }).routerightNav) {
        window.history.back();
      }
    } catch {
      // Ignore
    }
  }, []);

  // Browser Back button safely returns from Active Navigation to Vehicle Awareness screen
  useEffect(() => {
    const onPopState = () => {
      setNavigating((prev) => (prev ? false : prev));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const handleLanguageChange = (nextLang: SupportedLanguageCode) => {
    speechService.cancelAll();
    setLanguage(nextLang);
    saveLanguage(nextLang);
  };

  const stopGpsRefinement = useCallback(() => {
    if (gpsRefineWatchRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(gpsRefineWatchRef.current);
      gpsRefineWatchRef.current = null;
    }
    if (gpsRefineTimerRef.current !== null) {
      window.clearTimeout(gpsRefineTimerRef.current);
      gpsRefineTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopGpsRefinement();
  }, [stopGpsRefinement]);

  /**
   * Reliable multi-stage browser GPS acquisition:
   * 1. Exits demo mode immediately and clears stale demo routes so map centers on live GPS.
   * 2. Verifies secure context (HTTPS or localhost) and geolocation availability.
   * 3. Stage 1: fresh high-accuracy fix (10 s); Stage 2: standard accuracy fallback (15 s, up to 60 s OS cache).
   * 4. Immediately stores & accepts valid lat/lng without waiting for reverse geocoding.
   * 5. Runs a brief 5 s watchPosition refinement if initial accuracy > 80 m to obtain a tighter fix.
   * 6. Uses gpsSeqRef so stale async requests NEVER overwrite newer fixes or manual selections.
   */
  const handleUseCurrentLocation = useCallback(() => {
    stopGpsRefinement();
    setGpsError(null);
    setPinPickTarget(null);
    setHideLiveGpsOnMap(false);

    // Exit demo mode cleanly if demo routes were showing
    if (
      results?.data_source === 'pilot_bundle' ||
      startPlace?.source === 'confirmed_campus'
    ) {
      setResults(null);
      setSelectedRouteId(null);
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError(
        'Browser geolocation requires HTTPS (or localhost). Open over HTTPS or select your starting location on the map.'
      );
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsError(t.gpsUnavailable);
      return;
    }

    const seq = ++gpsSeqRef.current;
    setGpsLoading(true);

    const applyPosition = async (pos: GeolocationPosition, isRefinement = false) => {
      if (seq !== gpsSeqRef.current) return;
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0;
      const ts = pos.timestamp || Date.now();

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        if (!isRefinement) {
          setGpsLoading(false);
          setLiveGps(null);
          setGpsError(t.gpsUnavailable);
        }
        return;
      }

      if (!isWithinIndia(lat, lng)) {
        if (!isRefinement) {
          setGpsLoading(false);
          setLiveGps(null);
          setGpsError(`${t.gpsOutsideIndia} (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        }
        return;
      }

      const fix: LiveGpsFix = {
        lat,
        lng,
        accuracyMeters: accuracy,
        timestamp: ts,
        isWatching: false,
      };
      setLiveGps(fix);
      setHideLiveGpsOnMap(false);
      setFocusGpsNonce((n) => n + 1);

      // Immediately accept & populate valid GPS coordinates (never wait for reverse geocoding)
      const immediatePlace: PlaceSuggestion = {
        id: `gps-${lat}-${lng}`,
        label: `Current GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        full_address: `Live GPS (${lat.toFixed(5)}, ${lng.toFixed(5)}), India`,
        area: 'Live GPS',
        city: '',
        state: 'India',
        lat,
        lng,
        source: 'gps_live',
      };
      setStartPlace(immediatePlace);
      setStartText(immediatePlace.label);
      if (!isRefinement) {
        setGpsLoading(false);
      }

      // Brief 5-second watchPosition refinement if initial desktop fix is coarse (> 80 m)
      if (!isRefinement && accuracy > 80 && 'geolocation' in navigator) {
        let bestAcc = accuracy;
        const wid = navigator.geolocation.watchPosition(
          (betterPos) => {
            if (seq !== gpsSeqRef.current) return;
            const bAcc = Number.isFinite(betterPos.coords.accuracy)
              ? betterPos.coords.accuracy
              : 9999;
            if (bAcc + 15 < bestAcc) {
              bestAcc = bAcc;
              void applyPosition(betterPos, true);
            }
          },
          () => {
            // Ignore refinement errors — we already have a valid fix
          },
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
        );
        gpsRefineWatchRef.current = wid;
        gpsRefineTimerRef.current = window.setTimeout(() => {
          stopGpsRefinement();
        }, 5000);
      }

      // Background reverse-geocode for readable address while strictly preserving exact GPS lat/lng
      try {
        const resp = await fetch(
          `${API_BASE}/api/places/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
        );
        if (seq !== gpsSeqRef.current) return;
        if (resp.ok) {
          const place: PlaceSuggestion = await resp.json();
          if (seq !== gpsSeqRef.current) return;
          const exactPlace: PlaceSuggestion = {
            ...place,
            lat,
            lng,
            source: 'gps_live',
          };
          setStartPlace(exactPlace);
          setStartText(exactPlace.label);
        }
      } catch {
        // Keep immediatePlace with exact valid GPS coordinates for routing
      }
    };

    const onFinalError = (err: GeolocationPositionError) => {
      if (seq !== gpsSeqRef.current) return;
      setGpsLoading(false);
      setLiveGps(null); // Do not display a stale/invalid GPS status on failure
      const detail = err.message ? ` (${err.message})` : '';
      if (err.code === err.PERMISSION_DENIED) {
        setGpsError(`${t.gpsPermissionDenied}${detail}`);
      } else if (err.code === err.TIMEOUT) {
        setGpsError(
          `${t.gpsTimeout}${detail} Ensure Windows Location Services are enabled, or select your starting point on the map.`
        );
      } else {
        setGpsError(
          `${t.gpsUnavailable}${detail} Check Windows Location Services or select your starting point on the map.`
        );
      }
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => void applyPosition(pos, false),
      (err) => {
        if (seq !== gpsSeqRef.current) return;
        if (err.code === err.PERMISSION_DENIED) {
          onFinalError(err);
          return;
        }
        // Stage 2 fallback: standard accuracy with 15s timeout & 60s OS cache for Windows desktop Wi-Fi
        navigator.geolocation.getCurrentPosition(
          (pos) => void applyPosition(pos, false),
          onFinalError,
          {
            enableHighAccuracy: false,
            timeout: 15000,
            maximumAge: 60000,
          }
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  }, [
    results?.data_source,
    startPlace?.source,
    stopGpsRefinement,
    t.gpsOutsideIndia,
    t.gpsPermissionDenied,
    t.gpsTimeout,
    t.gpsUnavailable,
  ]);

  /** Allow picking a starting or destination pin directly on the map. */
  const handlePickMapPoint = useCallback(
    async (lat: number, lng: number) => {
      const target = pinPickTarget;
      setPinPickTarget(null);
      if (!target) return;
      if (!isWithinIndia(lat, lng)) {
        setRouteError(t.gpsOutsideIndia);
        return;
      }
      setRouteError(null);
      if (target === 'start') {
        stopGpsRefinement();
        gpsSeqRef.current += 1;
        setGpsError(null);
      }

      let resolved: PlaceSuggestion = {
        id: `pin-${lat}-${lng}`,
        label: `Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        full_address: `Pinned Location (${lat.toFixed(5)}, ${lng.toFixed(5)}), India`,
        area: 'Map Pin',
        city: '',
        state: 'India',
        lat,
        lng,
        source: 'map_pin',
      };
      try {
        const resp = await fetch(
          `${API_BASE}/api/places/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
        );
        if (resp.ok) {
          const place: PlaceSuggestion = await resp.json();
          resolved = { ...place, lat, lng, source: 'map_pin' };
        }
      } catch {
        // Keep raw pinned coordinates
      }

      if (target === 'start') {
        setStartPlace(resolved);
        setStartText(resolved.label);
      } else {
        setDestPlace(resolved);
        setDestText(resolved.label);
      }
    },
    [pinPickTarget, stopGpsRefinement, t.gpsOutsideIndia]
  );

  /** Import a shared Google Maps link into Destination (SSRF-safe & India-only). */
  const handleImportMapsLink = async () => {
    const trimmed = mapsLinkInput.trim();
    if (!trimmed) return;
    setMapsLinkLoading(true);
    setMapsLinkError(null);
    try {
      const resp = await fetch(`${API_BASE}/api/places/import-maps-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body?.detail || `HTTP ${resp.status}`);
      }
      const imported: PlaceSuggestion = body.place;
      setDestPlace(imported);
      setDestText(imported.label);
      setMapsLinkInput('');
      setMapsLinkOpen(false);
    } catch (err) {
      setMapsLinkError(err instanceof Error ? err.message : t.routeErrorFallback);
    } finally {
      setMapsLinkLoading(false);
    }
  };

  /** Fetch genuine routes using exact origin & destination coordinates (never re-geocoding GPS). */
  const fetchRoutes = useCallback(
    async (
      targetVehicle: VehicleId,
      originPlace: PlaceSuggestion | null,
      destinationPlace: PlaceSuggestion | null,
      useControlledDemo = false
    ) => {
      if (!useControlledDemo && (!originPlace || !destinationPlace)) return;

      const reqId = ++requestSeqRef.current;
      setLoading(true);
      setRouteError(null);
      setOrangeConfirmOpen(false);

      try {
        const resp = await fetch(`${API_BASE}/api/routes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicle: targetVehicle,
            start: originPlace?.full_address || startText,
            destination: destinationPlace?.full_address || destText,
            start_lat: originPlace?.lat ?? null,
            start_lng: originPlace?.lng ?? null,
            dest_lat: destinationPlace?.lat ?? null,
            dest_lng: destinationPlace?.lng ?? null,
            bias_lat: liveGps?.lat ?? null,
            bias_lng: liveGps?.lng ?? null,
            use_demo_trip: useControlledDemo,
          }),
        });
        const body = await resp.json();
        if (reqId !== requestSeqRef.current) return;
        if (!resp.ok) {
          throw new Error(body?.detail || `HTTP ${resp.status}`);
        }
        const data = body as RoutesResponse;
        setResults(data);
        setSelectedRouteId(data.routes[0]?.id ?? null);
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        setRouteError(err instanceof Error ? err.message : t.routeErrorFallback);
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [startText, destText, liveGps, t.routeErrorFallback]
  );

  const handleVehicleSwitch = (nextVehicle: VehicleId) => {
    setVehicle(nextVehicle);
    setOrangeConfirmOpen(false);
    if (results?.data_source === 'pilot_bundle') {
      void fetchRoutes(nextVehicle, null, null, true);
    } else if (startPlace && destPlace && results) {
      void fetchRoutes(nextVehicle, startPlace, destPlace, false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startPlace || !destPlace) return;
    setHideLiveGpsOnMap(false);
    void fetchRoutes(vehicle, startPlace, destPlace, false);
  };

  /** Confirmed Google Campus Demo: Google Ananta -> Google Office, Bagmane Tech Park (genuine routes). */
  const handleGoogleCampusDemo = () => {
    gpsSeqRef.current += 1; // Cancel any pending GPS reverse-geocode so it doesn't overwrite demo origin
    setHideLiveGpsOnMap(true); // Hide unrelated distant live GPS marker so map fits cleanly to demo route
    setStartPlace(GOOGLE_ANANTA_PLACE);
    setStartText(GOOGLE_ANANTA_PLACE.label);
    setDestPlace(GOOGLE_BAGMANE_PLACE);
    setDestText(GOOGLE_BAGMANE_PLACE.label);
    void fetchRoutes(vehicle, GOOGLE_ANANTA_PLACE, GOOGLE_BAGMANE_PLACE, false);
  };

  /** Controlled 3-route simulated restriction demo (clearly labelled simulation, never mixed with live routes). */
  const handleControlledRestrictionDemo = () => {
    gpsSeqRef.current += 1;
    setHideLiveGpsOnMap(true);
    setStartText('Indiranagar 100ft Rd (Controlled Simulation)');
    setDestText('Ulsoor Lake (Controlled Simulation)');
    setStartPlace(null);
    setDestPlace(null);
    void fetchRoutes(vehicle, null, null, true);
  };

  const isEmergencyHeader = Boolean(corridorSnapshot?.active);
  const selectedRoute =
    results?.routes.find((r) => r.id === selectedRouteId) ?? results?.routes[0] ?? null;
  const canFindRoutes = Boolean(startPlace && destPlace && !loading);

  const activeGmapsUrl = results
    ? buildGoogleMapsHandoffUrl(
        results.origin_coords,
        results.destination_coords,
        results.start_label,
        results.destination_label
      )
    : 'https://www.google.com/maps';

  const trafficLightMeta = (light: TrafficLight) =>
    light === 'green'
      ? {
          label: t.greenSuitable,
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        }
      : light === 'red'
      ? {
          label: t.redIncompatible,
          cls: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
        }
      : {
          label: t.orangeCaution,
          cls: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
        };

  return (
    <div
      dir={langMeta.rtl ? 'rtl' : 'ltr'}
      className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Minimal Header (resets emergency styling cleanly when corridor ends/completes) */}
      <header
        data-testid="app-header"
        className={[
          'sticky top-0 z-20 border-b backdrop-blur-md transition-colors',
          isEmergencyHeader
            ? 'border-red-300 bg-red-50/95 dark:border-red-900/70 dark:bg-red-950/85'
            : 'border-slate-200 bg-white/90 dark:border-slate-800 dark:bg-slate-950/90',
        ].join(' ')}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              className={[
                'flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-sm',
                isEmergencyHeader ? 'bg-red-600' : 'bg-blue-600',
              ].join(' ')}
            >
              <Compass className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                RouteRight AI
              </span>
              <span
                data-testid="app-subtitle"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                {t.appSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="relative inline-flex items-center">
              <Globe className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <select
                aria-label="Interface and alert language"
                data-testid="language-select"
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguageCode)}
                className="h-9 max-w-[120px] rounded-xl border border-slate-200 bg-white pl-7 pr-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 focus:border-blue-500 focus:outline-none sm:max-w-none sm:pl-8 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setPhotoModalOpen(true)}
              data-testid="open-photo-scan-btn"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span className="hidden sm:inline">{t.roadScan}</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle dark mode"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Selective Route-Aware Emergency Corridor Banner (session-isolated, visible during navigation too) */}
      <GlobalEmergencyBanner
        language={vehicle === 'ambulance' && demoEmergencyLang ? demoEmergencyLang : language}
        placement={driverPlacement}
        sessionId={corridorSessionId}
        onSnapshotChange={setCorridorSnapshot}
      />

      {/* Active Navigation Guidance Screen OR Single Primary Route Planner */}
      {navigating && selectedRoute ? (
        <NavigationView
          route={selectedRoute}
          vehicle={vehicle}
          destinationLabel={results?.destination_label || destText}
          googleMapsUrl={activeGmapsUrl}
          language={language}
          liveGps={liveGps}
          ambulancePosition={corridorSnapshot?.active ? corridorSnapshot.ambulance_position : null}
          onLiveGpsUpdate={setLiveGps}
          onStopNavigation={exitNavigation}
        />
      ) : (
        <main className="mx-auto max-w-6xl px-4 py-5 sm:py-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* LEFT COLUMN: Controls */}
            <section className="space-y-4 lg:col-span-5">
              <form
                onSubmit={handleFormSubmit}
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                {/* 1. Starting Location + Use Current Location */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {t.startingLocation}
                    </span>
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={handleUseCurrentLocation}
                      data-testid="use-current-location-btn"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                    >
                      {gpsLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Crosshair className="h-3.5 w-3.5" />
                      )}
                      {liveGps ? t.refreshLocation : t.useCurrentLocation}
                    </button>
                  </div>

                  <PlaceAutocompleteInput
                    id="start-input"
                    label=""
                    placeholder={t.startPlaceholder}
                    icon={<MapPin className="h-5 w-5 text-emerald-600" />}
                    value={startText}
                    selectedPlace={startPlace}
                    biasCenter={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
                    language={language}
                    fieldRole="start"
                    onInputChange={(val) => {
                      gpsSeqRef.current += 1;
                      setStartText(val);
                    }}
                    onSelectPlace={setStartPlace}
                  />

                  {liveGps && (
                    <div
                      data-testid="gps-status-chip"
                      className="mt-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 font-semibold">
                        <span>
                          Live GPS: {liveGps.lat.toFixed(5)}, {liveGps.lng.toFixed(5)}
                        </span>
                        <span>
                          ±{Math.round(liveGps.accuracyMeters)} m ·{' '}
                          {new Date(liveGps.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      {liveGps.accuracyMeters > 150 && (
                        <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                          {t.gpsApproxNote}
                        </p>
                      )}
                    </div>
                  )}

                  {gpsError && (
                    <div
                      role="alert"
                      data-testid="gps-error-msg"
                      className="mt-2 space-y-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                    >
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{gpsError}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
                        >
                          Retry GPS
                        </button>
                        <button
                          type="button"
                          data-testid="pick-start-on-map-btn"
                          onClick={() => setPinPickTarget('start')}
                          className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-slate-900 dark:text-red-200"
                        >
                          Select Location on Map
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Destination Search + Map Pin + Google Maps Link */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {t.destinationIndia}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPinPickTarget((prev) => (prev === 'dest' ? null : 'dest'))
                        }
                        data-testid="toggle-map-pin-btn"
                        className={[
                          'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition',
                          pinPickTarget === 'dest'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
                        ].join(' ')}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {pinPickTarget === 'dest' ? t.clickMap : t.mapPin}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMapsLinkOpen((prev) => !prev);
                          setMapsLinkError(null);
                        }}
                        data-testid="toggle-maps-link-btn"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Link2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        {t.importMapsLink}
                      </button>
                    </div>
                  </div>

                  <PlaceAutocompleteInput
                    id="dest-input"
                    label=""
                    placeholder={t.destPlaceholder}
                    icon={<Navigation className="h-5 w-5 text-blue-600" />}
                    value={destText}
                    selectedPlace={destPlace}
                    biasCenter={liveGps ? { lat: liveGps.lat, lng: liveGps.lng } : null}
                    language={language}
                    fieldRole="dest"
                    onInputChange={setDestText}
                    onSelectPlace={setDestPlace}
                  />

                  {mapsLinkOpen && (
                    <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={mapsLinkInput}
                          onChange={(e) => setMapsLinkInput(e.target.value)}
                          placeholder={t.mapsLinkPlaceholder}
                          data-testid="maps-link-input"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-600 dark:bg-slate-900 dark:text-white"
                        />
                        <button
                          type="button"
                          disabled={mapsLinkLoading || !mapsLinkInput.trim()}
                          onClick={() => void handleImportMapsLink()}
                          data-testid="import-maps-link-submit"
                          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          {mapsLinkLoading ? t.importing : t.importBtn}
                        </button>
                      </div>
                      {mapsLinkError && (
                        <p
                          role="alert"
                          data-testid="maps-link-error"
                          className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                        >
                          {mapsLinkError}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* 4. Six Vehicle Categories */}
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {t.vehicleCategory}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {VEHICLE_OPTIONS.map((opt) => {
                      const active = opt.id === vehicle;
                      const amb = opt.id === 'ambulance';
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleVehicleSwitch(opt.id)}
                          data-testid={`vehicle-btn-${opt.id}`}
                          className={[
                            'flex flex-col items-center justify-center rounded-xl border-2 px-2 py-2.5 text-center transition',
                            active
                              ? amb
                                ? 'border-red-600 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100'
                                : 'border-blue-600 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-100'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-slate-700',
                          ].join(' ')}
                        >
                          <VehicleIllustration vehicle={opt.id} className="h-8 w-11" />
                          <span className="mt-1 text-xs font-bold leading-tight">
                            {t.vehicles[opt.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Find Suitable Routes + Try Google Campus Demo */}
                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={!canFindRoutes}
                    data-testid="find-route-btn"
                    className={[
                      'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50',
                      vehicle === 'ambulance'
                        ? 'bg-red-600 hover:bg-red-700'
                        : 'bg-blue-600 hover:bg-blue-700',
                    ].join(' ')}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t.evaluatingRoutes}
                      </>
                    ) : (
                      t.findSuitableRoutes
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleCampusDemo}
                    data-testid="google-campus-demo-btn"
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    {t.tryGoogleCampusDemo}
                  </button>
                </div>

                {routeError && (
                  <div
                    role="alert"
                    data-testid="route-error-banner"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{routeError}</span>
                  </div>
                )}
              </form>

              {/* Opt-in Emergency Corridor panel (Ambulance only, never auto-activated) */}
              {vehicle === 'ambulance' && (
                <EmergencyCorridorPanel
                  selectedRoute={selectedRoute}
                  corridor={corridorSnapshot}
                  language={language}
                  demoAudioLang={demoEmergencyLang ?? undefined}
                  onDemoAudioLangChange={setDemoEmergencyLang}
                  sessionId={corridorSessionId}
                />
              )}
            </section>

            {/* RIGHT COLUMN: Map + Route Recommendations */}
            <section className="space-y-4 lg:col-span-7">
              <RouteMap
                routes={results?.routes ?? []}
                selectedRouteId={selectedRouteId}
                liveGps={hideLiveGpsOnMap ? null : liveGps}
                focusGpsNonce={focusGpsNonce}
                ambulancePosition={
                  corridorSnapshot?.active ? corridorSnapshot.ambulance_position : null
                }
                pinPickMode={pinPickTarget !== null}
                onPickMapDestination={handlePickMapPoint}
                onSelectRoute={(id) => {
                  setSelectedRouteId(id);
                  setOrangeConfirmOpen(false);
                }}
              />

              {results ? (
                <div className="space-y-3">
                  {/* Prominent Start Navigation CTA (disabled on RED; caution confirmation on ORANGE) */}
                  {selectedRoute && (() => {
                    const selLight = resolveTrafficLight(selectedRoute);
                    const isRed = selLight === 'red';
                    const isOrange = selLight === 'orange';
                    return (
                      <div className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-900/70 dark:bg-blue-950/30">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-blue-900 dark:text-blue-200">
                              {selectedRoute.name}
                            </p>
                            <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
                              {selectedRoute.distance_km} km · {formatDuration(selectedRoute.duration_min)}{' '}
                              · {t.vehicles[vehicle]}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isRed}
                            data-testid="start-navigation-btn"
                            onClick={() => {
                              if (isRed) return;
                              if (isOrange && !orangeConfirmOpen) {
                                setOrangeConfirmOpen(true);
                                return;
                              }
                              enterNavigation();
                            }}
                            className={[
                              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50',
                              isRed
                                ? 'bg-red-600'
                                : isOrange
                                ? 'bg-amber-600 hover:bg-amber-700'
                                : 'bg-blue-600 hover:bg-blue-700',
                            ].join(' ')}
                          >
                            <Navigation className="h-4 w-4" />
                            {isRed ? t.redIncompatible : t.startNavigation}
                          </button>
                        </div>

                        {isRed && (
                          <p
                            data-testid="red-nav-blocked-msg"
                            className="text-xs font-semibold text-red-700 dark:text-red-300"
                          >
                            Navigation is disabled for this incompatible (RED) route. Choose a suitable alternative or inspect the restriction in Explain rating.
                          </p>
                        )}

                        {orangeConfirmOpen && isOrange && (
                          <div
                            data-testid="orange-caution-confirm"
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
                          >
                            <span className="flex-1 font-medium">
                              <strong>Caution:</strong> This route has uncertain or tight clearance ({selectedRoute.reason}). Verify clearance in person.
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setOrangeConfirmOpen(false)}
                                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                data-testid="orange-proceed-btn"
                                onClick={enterNavigation}
                                className="rounded-lg bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700"
                              >
                                Proceed with Caution
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {results.routing_disclosure && (
                    <div
                      role="status"
                      data-testid="routing-disclosure-banner"
                      className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                      <span>
                        <strong>{results.routes.length}</strong> · {results.routing_disclosure}
                      </span>
                    </div>
                  )}

                  {results.has_unsuitable && (
                    <div
                      role="alert"
                      data-testid="unsuitable-warning-banner"
                      className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <span>{results.warning_message}</span>
                    </div>
                  )}

                  {/* Route Recommendation Cards */}
                  {results.routes.map((route) => {
                    const isSelected = route.id === selectedRouteId;
                    const light = resolveTrafficLight(route);
                    const lightMeta = trafficLightMeta(light);

                    return (
                      <article
                        key={route.id}
                        onClick={() => setSelectedRouteId(route.id)}
                        data-testid={`route-card-${route.id}`}
                        className={[
                          'cursor-pointer rounded-2xl border-2 bg-white p-4 transition-all dark:bg-slate-900',
                          isSelected
                            ? 'border-blue-600 shadow-md ring-2 ring-blue-500/15'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
                        ].join(' ')}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {route.recommended && route.rating !== 'Uncertain' && (
                              <span
                                data-testid="recommended-badge"
                                className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-bold text-white"
                              >
                                <Star className="h-3 w-3 fill-current" />
                                {t.recommended}
                              </span>
                            )}
                            <span
                              data-testid={`traffic-light-${light}`}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${lightMeta.cls}`}
                            >
                              {light === 'green' && <CheckCircle2 className="h-3.5 w-3.5" />}
                              {light === 'orange' && <HelpCircle className="h-3.5 w-3.5" />}
                              {light === 'red' && <ShieldAlert className="h-3.5 w-3.5" />}
                              {lightMeta.label}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${CONFIDENCE_BADGE[route.confidence]}`}
                            >
                              {t.confidenceLabel}: {t.confidence[route.confidence]}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              {formatDuration(route.duration_min)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <RouteIcon className="h-3.5 w-3.5 text-slate-400" />
                              {route.distance_km} km
                            </span>
                          </div>
                        </div>

                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {route.name}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {route.reason}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <button
                            type="button"
                            data-testid={`explain-btn-${route.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExplainedRoute(route);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            {t.explainRating}
                          </button>

                          <a
                            href={activeGmapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            data-testid={`gmaps-handoff-${route.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {t.openInGoogleMaps}
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </article>
                    );
                  })}

                  <p className="rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                    {t.googleMapsWarning}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                  {t.emptyPrompt}
                </div>
              )}
            </section>
          </div>

          {/* Minimal Two-Tab Corridor Role Switcher */}
          <details className="mt-6 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-slate-600 dark:text-slate-300">
              <span>{t.twoTabTitle}</span>
              <ChevronDown className="h-4 w-4" />
            </summary>

            <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.twoTabDesc}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'ahead', label: t.placementAhead },
                    { id: 'behind', label: t.placementBehind },
                    { id: 'unrelated', label: t.placementUnrelated },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`placement-btn-${opt.id}`}
                    onClick={() => setDriverPlacement(opt.id)}
                    className={[
                      'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                      driverPlacement === opt.id
                        ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))}
                <a
                  href={`/?corridor_session=${encodeURIComponent(corridorSessionId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-driver-tab-link"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  Open Driver Tab (Session {corridorSessionId.slice(-4)})
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  data-testid="controlled-demo-btn"
                  onClick={handleControlledRestrictionDemo}
                  className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Controlled 3-Route Restriction Demo (Simulated)
                </button>
              </div>
              {corridorSnapshot?.active && corridorSnapshot.targeted === false && (
                <p
                  data-testid="corridor-excluded-note"
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  Active corridor ignored for this tab (backend exclusion reason:{' '}
                  {corridorSnapshot.exclusion_reason}).
                </p>
              )}
            </div>
          </details>
        </main>
      )}

      <ExplainDrawer
        route={explainedRoute}
        vehicle={vehicle}
        dataSource={results?.data_source}
        originCoords={results?.origin_coords}
        vehicleProfileNote={results?.vehicle_profile_note}
        onClose={() => setExplainedRoute(null)}
      />

      <RoadPhotoModal
        open={photoModalOpen}
        currentVehicle={vehicle}
        onClose={() => setPhotoModalOpen(false)}
      />
    </div>
  );
}
