/**
 * Purpose: Primary Google Maps-like navigation experience enhanced with RouteRight AI's
 * Vehicle Accessibility Intelligence Layer.
 * Use cases: Supports intelligent multi-candidate place search (full addresses, business parks,
 * partial names, postal codes, GPS), secure Google Maps link import, map-pin confirmation,
 * Share Location & Share Route (plus PWA share-target), turn-by-turn route progress,
 * official Google Maps handoff with waypoints & warnings, and a clearly separated
 * Controlled Demonstration Graph drawer.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Crosshair,
  ExternalLink,
  Info,
  Link2,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  CandidateRouteEvaluation,
  DemoScenarioPreset,
  LatLngPoint,
  NavigationNetworkResponse,
  NavigationRouteResponse,
  PlaceCandidate,
} from '../../../shared/navigationTypes';
import {
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type AiRoadObservationRecord,
  type FieldRoadReportRecord,
  type HazardCategory,
  type HumanFeedbackRecord,
  type VehicleType,
} from '../../../shared/roadTypes';
import {
  computeNavigationRoutes,
  fetchNavigationNetwork,
  importSharedMapLinkApi,
  searchNavigationPlaces,
} from '../../services/apiClient';
import { VehicleIcon } from '../common/VehicleIcon';
import { NavigateAmbulanceCorridorPanel } from '../emergency/NavigateAmbulanceCorridorPanel';
import { NavigationMap } from './NavigationMap';

interface NavigateViewProps {
  preferredLanguage?: string | null;
  aiObservations: readonly AiRoadObservationRecord[];
  humanFeedback: readonly HumanFeedbackRecord[];
  fieldReports: readonly FieldRoadReportRecord[];
  onGoToScan: () => void;
  onInspectObservation: (observation: AiRoadObservationRecord) => void;
  onSubmitFieldReport: (input: {
    roadLabel: string;
    areaContext: string;
    reportedBy: string;
    observedHazards: HazardCategory[];
    vehicleGuidance: Record<VehicleType, AccessibilityStatus>;
    fieldNotes: string;
    temporaryCondition: boolean;
  }) => Promise<void>;
}

const REAL_WORLD_QUICK_TRIPS = [
  {
    label: 'Bengaluru: MG Road → Rio Business Park, Mahadevapura',
    origin: 'MG Road, Bengaluru',
    destination:
      'Rio Business Park, Mahadevapura Village, Krishnarajapuram Hobli, Bengaluru East, Karnataka 560037',
  },
  {
    label: 'Delhi: Connaught Place → AIIMS Hospital',
    origin: 'Connaught Place, New Delhi',
    destination: 'AIIMS Hospital, New Delhi',
  },
  {
    label: 'Mumbai: Dadar Station → Lilavati Hospital',
    origin: 'Dadar Station, Mumbai',
    destination: 'Lilavati Hospital, Bandra West, Mumbai',
  },
] as const;

export function NavigateView({
  preferredLanguage,
  aiObservations,
  humanFeedback,
  fieldReports,
  onGoToScan,
  onSubmitFieldReport,
}: NavigateViewProps) {
  const [network, setNetwork] = useState<NavigationNetworkResponse | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleType>('car');

  // Origin & Destination state (supports text, confirmed candidate, GPS, or dropped pin)
  const [originInput, setOriginInput] = useState<string>('');
  const [originCoords, setOriginCoords] = useState<LatLngPoint | null>(null);
  const [originCandidates, setOriginCandidates] = useState<PlaceCandidate[]>([]);
  const [originSearchNotice, setOriginSearchNotice] = useState<string | null>(null);

  const [destinationInput, setDestinationInput] = useState<string>('');
  const [destinationCoords, setDestinationCoords] = useState<LatLngPoint | null>(null);
  const [destCandidates, setDestCandidates] = useState<PlaceCandidate[]>([]);
  const [destSearchNotice, setDestSearchNotice] = useState<string | null>(null);

  const [isSearchingPlace, setIsSearchingPlace] = useState<'origin' | 'destination' | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  // Google Maps Link Import
  const [showLinkImport, setShowLinkImport] = useState(false);
  const [mapLinkInput, setMapLinkInput] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const [linkImportStatus, setLinkImportStatus] = useState<string | null>(null);

  // Map pin-drop confirmation mode
  const [pinDropMode, setPinDropMode] = useState(false);

  // Sharing feedback
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Turn-by-turn route progress tracker
  const [showTurnByTurn, setShowTurnByTurn] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Clearly separated Demonstration Graph mode
  const [activeDemoNodes, setActiveDemoNodes] = useState<{
    originId: string;
    destId: string;
  } | null>(null);
  const [showDemoScenarios, setShowDemoScenarios] = useState(false);

  const [routeResponse, setRouteResponse] = useState<NavigationRouteResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [isComputing, setIsComputing] = useState(false);
  const [isInjectingReport, setIsInjectingReport] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveReportBanner, setLiveReportBanner] = useState<string | null>(null);

  // Request cancellation + monotonic sequence guard prevents stale vehicle responses from overwriting newer selections
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const selectedMeta = VEHICLE_CATALOG.find((v) => v.id === selectedVehicle)!;

  useEffect(() => {
    let active = true;
    fetchNavigationNetwork()
      .then((data) => {
        if (active) setNetwork(data);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate shared RouteRight AI link OR incoming PWA share-target link on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    const sharedVehicle = params.get('vehicle') as VehicleType | null;
    if (sharedVehicle && VEHICLE_CATALOG.some((v) => v.id === sharedVehicle)) {
      setSelectedVehicle(sharedVehicle);
    }

    const destLat = Number(params.get('destLat'));
    const destLng = Number(params.get('destLng'));
    const destName = params.get('destName');
    if (Number.isFinite(destLat) && Number.isFinite(destLng) && params.get('destLat')) {
      setDestinationCoords({ lat: destLat, lng: destLng });
      setDestinationInput(destName || `Shared Destination (${destLat.toFixed(4)}, ${destLng.toFixed(4)})`);
      setDestSearchNotice('Loaded shared destination. Click "Use Current GPS" or enter your starting location.');
    }

    const origLat = Number(params.get('origLat'));
    const origLng = Number(params.get('origLng'));
    const origName = params.get('origName');
    if (Number.isFinite(origLat) && Number.isFinite(origLng) && params.get('origLat')) {
      setOriginCoords({ lat: origLat, lng: origLng });
      setOriginInput(origName || `Shared Origin (${origLat.toFixed(4)}, ${origLng.toFixed(4)})`);
    }

    // Handle mobile PWA share-target (shared Google Maps URL in ?url= or ?text=)
    const sharedUrlCandidate = params.get('url') || params.get('text') || '';
    const extractedUrl = sharedUrlCandidate.match(/https?:\/\/\S+/i)?.[0];
    if (extractedUrl && /maps\.app\.goo\.gl|goo\.gl\/maps|google\.com\/maps|openstreetmap\.org/i.test(extractedUrl)) {
      setShowLinkImport(true);
      setMapLinkInput(extractedUrl);
      void importSharedMapLinkApi(extractedUrl)
        .then((imported) => {
          setLinkImportStatus(imported.message);
          if (imported.extractedCoordinates) {
            setDestinationCoords(imported.extractedCoordinates);
            setDestinationInput(imported.extractedPlaceName || imported.candidates[0]?.name || 'Imported Destination');
          } else if (imported.candidates.length > 0) {
            setDestCandidates(imported.candidates);
          } else {
            setPinDropMode(true);
          }
        })
        .catch(() => {
          // Ignore malformed share payload
        });
    }
  }, []);

  const runRouteCalculation = useCallback(
    async (overrides?: {
      vehicle?: VehicleType;
      originText?: string;
      originPoint?: LatLngPoint | null;
      destText?: string;
      destPoint?: LatLngPoint | null;
      demoNodes?: { originId: string; destId: string } | null;
    }) => {
      const targetVehicle = overrides?.vehicle ?? selectedVehicle;
      const targetOriginText = overrides?.originText !== undefined ? overrides.originText : originInput;
      const targetOriginPoint = overrides?.originPoint !== undefined ? overrides.originPoint : originCoords;
      const targetDestText = overrides?.destText !== undefined ? overrides.destText : destinationInput;
      const targetDestPoint = overrides?.destPoint !== undefined ? overrides.destPoint : destinationCoords;
      const targetDemo = overrides?.demoNodes !== undefined ? overrides.demoNodes : activeDemoNodes;

      if (!targetDemo && !targetOriginPoint && !targetOriginText.trim()) {
        setErrorMessage('Enter a starting location or click Use Current GPS.');
        return;
      }
      if (!targetDemo && !targetDestPoint && !targetDestText.trim()) {
        setErrorMessage('Enter a destination, import a Google Maps link, or drop a pin on the map.');
        return;
      }

      // Cancel any in-flight request and immediately clear stale previous-vehicle routes
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqSeq = ++requestSeqRef.current;

      setRouteResponse(null);
      setSelectedRouteId(null);
      setIsComputing(true);
      setErrorMessage(null);
      setActiveStepIndex(0);
      try {
        const result = await computeNavigationRoutes(
          targetDemo
            ? {
                vehicle: targetVehicle,
                routingMode: 'demonstration',
                originNodeId: targetDemo.originId,
                destinationNodeId: targetDemo.destId,
                includeGeminiExplanation: true,
                language: preferredLanguage || undefined,
              }
            : {
                vehicle: targetVehicle,
                routingMode: 'real_world_osm',
                originText: targetOriginText.trim() || undefined,
                originCoordinates: targetOriginPoint ?? undefined,
                destinationText: targetDestText.trim() || undefined,
                destinationCoordinates: targetDestPoint ?? undefined,
                includeGeminiExplanation: true,
                language: preferredLanguage || undefined,
              },
          controller.signal,
        );

        // Guard against stale responses overwriting newer vehicle selections
        if (reqSeq !== requestSeqRef.current || result.vehicle !== targetVehicle) {
          return;
        }

        setRouteResponse(result);
        setSelectedRouteId(
          result.recommendedRoute?.routeId ?? result.excludedRoutes[0]?.routeId ?? null,
        );
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError') ||
          reqSeq !== requestSeqRef.current
        ) {
          return;
        }
        // NEVER display demonstration graph routes when a real-world search fails
        setRouteResponse(null);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to resolve or route between those locations. Select a suggested location or drop a destination pin on the map.',
        );
      } finally {
        if (reqSeq === requestSeqRef.current) {
          setIsComputing(false);
        }
      }
    },
    [
      selectedVehicle,
      originInput,
      originCoords,
      destinationInput,
      destinationCoords,
      activeDemoNodes,
      preferredLanguage,
    ],
  );

  async function handleSearchPlace(field: 'origin' | 'destination'): Promise<void> {
    const query = field === 'origin' ? originInput.trim() : destinationInput.trim();
    if (query.length < 2) return;

    setIsSearchingPlace(field);
    setErrorMessage(null);
    try {
      const bias = field === 'destination' ? originCoords ?? undefined : undefined;
      const res = await searchNavigationPlaces(query, bias);
      if (field === 'origin') {
        setOriginCandidates(res.candidates);
        setOriginSearchNotice(res.fallbackNotice ?? null);
      } else {
        setDestCandidates(res.candidates);
        setDestSearchNotice(res.fallbackNotice ?? null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Place search failed.');
    } finally {
      setIsSearchingPlace(null);
    }
  }

  function handleSelectCandidate(field: 'origin' | 'destination', candidate: PlaceCandidate): void {
    setActiveDemoNodes(null);
    if (field === 'origin') {
      setOriginInput(candidate.displayName);
      setOriginCoords(candidate.coordinates);
      setOriginCandidates([]);
      setOriginSearchNotice(null);
    } else {
      setDestinationInput(candidate.displayName);
      setDestinationCoords(candidate.coordinates);
      setDestCandidates([]);
      setDestSearchNotice(
        candidate.matchQuality === 'area_fallback'
          ? 'Selected locality match — you can also click "Drop Pin on Map" to refine the exact building entrance.'
          : null,
      );
      setPinDropMode(false);
    }
  }

  async function handleImportMapLink(): Promise<void> {
    if (!mapLinkInput.trim()) return;
    setIsImportingLink(true);
    setLinkImportStatus(null);
    setErrorMessage(null);
    try {
      const imported = await importSharedMapLinkApi(mapLinkInput.trim());
      setLinkImportStatus(imported.message);
      setActiveDemoNodes(null);
      if (imported.extractionStatus === 'exact_coordinates' && imported.extractedCoordinates) {
        setDestinationCoords(imported.extractedCoordinates);
        setDestinationInput(
          imported.extractedPlaceName ||
            imported.candidates[0]?.name ||
            `Imported Pin (${imported.extractedCoordinates.lat.toFixed(5)}, ${imported.extractedCoordinates.lng.toFixed(5)})`,
        );
        setDestCandidates([]);
        setPinDropMode(false);
      } else if (imported.candidates.length > 0) {
        setDestCandidates(imported.candidates);
      } else {
        setPinDropMode(true);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to import link.');
    } finally {
      setIsImportingLink(false);
    }
  }

  function handleDropDestinationPin(coords: LatLngPoint): void {
    setActiveDemoNodes(null);
    setDestinationCoords(coords);
    setDestinationInput(`Pinned Location (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`);
    setDestCandidates([]);
    setDestSearchNotice('Exact destination pin confirmed on map.');
    setPinDropMode(false);
  }

  function handleVehicleChange(nextVehicle: VehicleType): void {
    setSelectedVehicle(nextVehicle);
    setLiveReportBanner(null);
    if (
      routeResponse ||
      activeDemoNodes ||
      ((destinationInput.trim() || destinationCoords) && (originInput.trim() || originCoords))
    ) {
      void runRouteCalculation({ vehicle: nextVehicle });
    }
  }

  function handleUseCurrentGps(): void {
    if (!navigator.geolocation) {
      setGeoStatus('Browser GPS is unavailable. Type any starting address or landmark.');
      return;
    }
    setGeoStatus('Acquiring current GPS location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: LatLngPoint = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setOriginCoords(coords);
        setActiveDemoNodes(null);
        setOriginInput('Current GPS Location');
        setOriginCandidates([]);
        setGeoStatus('Using your current GPS location.');
        if (destinationInput.trim() || destinationCoords) {
          void runRouteCalculation({
            originPoint: coords,
            originText: 'Current GPS Location',
            demoNodes: null,
          });
        }
      },
      () => {
        setGeoStatus('GPS permission declined. Type any starting location instead.');
      },
      { timeout: 6000 },
    );
  }

  async function handleShare(kind: 'location' | 'route'): Promise<void> {
    const destPt = destinationCoords ?? routeResponse?.destination.coordinates;
    const destName = routeResponse?.destination.name ?? destinationInput.trim();
    if (!destPt) {
      setShareFeedback('Select or compute a destination first to generate a shareable link.');
      return;
    }

    const url = new URL(window.location.origin + '/');
    url.searchParams.set('tab', 'navigate');
    url.searchParams.set('destLat', String(destPt.lat));
    url.searchParams.set('destLng', String(destPt.lng));
    if (destName) url.searchParams.set('destName', destName);
    url.searchParams.set('vehicle', selectedVehicle);

    if (kind === 'location') {
      url.searchParams.set('useMyLocation', '1');
    } else if (routeResponse) {
      url.searchParams.set('origLat', String(routeResponse.origin.coordinates.lat));
      url.searchParams.set('origLng', String(routeResponse.origin.coordinates.lng));
      url.searchParams.set('origName', routeResponse.origin.name);
    }

    const shareUrl = url.toString();
    const shareTitle =
      kind === 'location'
        ? `RouteRight AI Destination: ${destName}`
        : `RouteRight AI ${selectedMeta.shortLabel} Route to ${destName}`;

    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, url: shareUrl });
        setShareFeedback('Shared via device share sheet.');
        return;
      }
    } catch {
      // Fallback to clipboard
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareFeedback(
        kind === 'location'
          ? 'Shareable destination link copied! Recipients can open it and route from their own GPS.'
          : 'Shareable route link copied to clipboard!',
      );
    } catch {
      setShareFeedback(`Shareable link ready: ${shareUrl}`);
    }
  }

  function handleApplyRealWorldTrip(origin: string, destination: string): void {
    setActiveDemoNodes(null);
    setOriginCoords(null);
    setDestinationCoords(null);
    setOriginCandidates([]);
    setDestCandidates([]);
    setGeoStatus(null);
    setLiveReportBanner(null);
    setOriginInput(origin);
    setDestinationInput(destination);
    void runRouteCalculation({
      originText: origin,
      originPoint: null,
      destText: destination,
      destPoint: null,
      demoNodes: null,
    });
  }

  function handleApplyDemoScenario(scenario: DemoScenarioPreset): void {
    setSelectedVehicle(scenario.vehicle);
    setActiveDemoNodes({
      originId: scenario.originNodeId,
      destId: scenario.destinationNodeId,
    });
    setOriginCoords(null);
    setDestinationCoords(null);
    setOriginInput('');
    setDestinationInput('');
    setGeoStatus(null);
    setLiveReportBanner(null);
    void runRouteCalculation({
      vehicle: scenario.vehicle,
      demoNodes: {
        originId: scenario.originNodeId,
        destId: scenario.destinationNodeId,
      },
    });
  }

  async function handleLiveDemoRoadReport(): Promise<void> {
    setIsInjectingReport(true);
    setErrorMessage(null);
    try {
      await onSubmitFieldReport({
        roadLabel: 'Old Canal Bridge Avenue',
        areaContext: 'Midtown Canal',
        reportedBy: 'Community Driver Report',
        observedHazards: ['surface_water', 'obstacles'],
        vehicleGuidance: {
          bike: 'amber',
          auto: 'red',
          car: 'red',
          bus: 'red',
          truck: 'red',
          ambulance: 'red',
        },
        fieldNotes:
          'Temporary waterlogging and fallen barricade blocking both lanes of Old Canal Bridge Avenue.',
        temporaryCondition: true,
      });

      const demoNodes = { originId: 'central-hub', destId: 'district-hospital' };
      setSelectedVehicle('car');
      setActiveDemoNodes(demoNodes);
      setLiveReportBanner(
        'New community report saved for Old Canal Bridge Avenue — Car route dynamically recalculated to North Ring Arterial.',
      );
      await runRouteCalculation({ vehicle: 'car', demoNodes });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save community report.');
    } finally {
      setIsInjectingReport(false);
    }
  }

  const allRoutes: CandidateRouteEvaluation[] = routeResponse
    ? [...routeResponse.candidateRoutes, ...routeResponse.excludedRoutes]
    : [];
  const selectedRoute =
    allRoutes.find((r) => r.routeId === selectedRouteId) ??
    routeResponse?.recommendedRoute ??
    null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2 border-b border-slate-800/80 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-400">
          <span>Vehicle Accessibility Intelligence Layer</span>
          <span className="text-slate-600">·</span>
          <span className="rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-teal-300">
            Standalone Proof of Concept · OpenStreetMap + Gemini Intelligence
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
          The Right Road for the Right Vehicle
        </h1>
        <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
          Search any address, business park, or landmark — or paste a shared Google Maps link — to
          compare real-world candidate routes with vehicle-specific accessibility intelligence.
        </p>
      </div>

      {/* Main Navigation Panel + Interactive Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-5 space-y-4">
          {/* Origin */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="nav-origin-input" className="text-xs font-medium text-slate-300">
                Starting Location
              </label>
              <button
                type="button"
                onClick={handleUseCurrentGps}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-400 hover:text-teal-300"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                Use Current GPS
              </button>
            </div>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <MapPin
                  className="w-4 h-4 text-teal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="nav-origin-input"
                  type="text"
                  value={originInput}
                  onChange={(e) => {
                    setOriginInput(e.target.value);
                    setOriginCoords(null);
                    setActiveDemoNodes(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSearchPlace('origin');
                  }}
                  placeholder="Address, landmark, postal code, or lat,lng..."
                  className="w-full rounded-lg border border-slate-700/80 bg-[#081423] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                disabled={isSearchingPlace === 'origin' || originInput.trim().length < 2}
                onClick={() => void handleSearchPlace('origin')}
                title="Search starting location suggestions"
                className="rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs text-slate-200 hover:border-teal-400/60 disabled:opacity-40"
              >
                {isSearchingPlace === 'origin' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
              </button>
            </div>
            {geoStatus && <p className="text-[11px] text-teal-300">{geoStatus}</p>}
            {originSearchNotice && <p className="text-[11px] text-amber-300">{originSearchNotice}</p>}
            {originCandidates.length > 0 && (
              <div className="rounded-lg border border-slate-700 bg-[#081423] divide-y divide-slate-800 max-h-44 overflow-y-auto">
                {originCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => handleSelectCandidate('origin', cand)}
                    className="w-full text-left px-3 py-2 hover:bg-teal-500/10 text-xs space-y-0.5"
                  >
                    <div className="font-semibold text-slate-100 flex items-center justify-between gap-2">
                      <span className="truncate">{cand.name}</span>
                      <span className="text-[10px] font-mono text-teal-300 shrink-0">
                        {cand.matchQuality.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{cand.displayName}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Destination */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="nav-dest-input" className="text-xs font-medium text-slate-300">
                Destination
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowLinkImport((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Import Maps Link
                </button>
                <button
                  type="button"
                  onClick={() => setPinDropMode((prev) => !prev)}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    pinDropMode ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {pinDropMode ? 'Click Map Now' : 'Drop Pin'}
                </button>
              </div>
            </div>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Compass
                  className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="nav-dest-input"
                  type="text"
                  value={destinationInput}
                  onChange={(e) => {
                    setDestinationInput(e.target.value);
                    setDestinationCoords(null);
                    setActiveDemoNodes(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSearchPlace('destination');
                  }}
                  placeholder="Business park, full address, hospital, or PIN..."
                  className="w-full rounded-lg border border-slate-700/80 bg-[#081423] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                disabled={isSearchingPlace === 'destination' || destinationInput.trim().length < 2}
                onClick={() => void handleSearchPlace('destination')}
                title="Search destination suggestions"
                className="rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs text-slate-200 hover:border-sky-400/60 disabled:opacity-40"
              >
                {isSearchingPlace === 'destination' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
              </button>
            </div>

            {destinationCoords && (
              <div className="text-[11px] text-emerald-300 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>
                  Confirmed coordinates: {destinationCoords.lat.toFixed(5)},{' '}
                  {destinationCoords.lng.toFixed(5)}
                </span>
              </div>
            )}
            {destSearchNotice && <p className="text-[11px] text-amber-300">{destSearchNotice}</p>}

            {destCandidates.length > 0 && (
              <div className="rounded-lg border border-sky-500/40 bg-[#081423] divide-y divide-slate-800 max-h-48 overflow-y-auto">
                <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-sky-300 bg-sky-500/10">
                  Select a matching location to confirm
                </div>
                {destCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => handleSelectCandidate('destination', cand)}
                    className="w-full text-left px-3 py-2 hover:bg-sky-500/10 text-xs space-y-0.5"
                  >
                    <div className="font-semibold text-slate-100 flex items-center justify-between gap-2">
                      <span className="truncate">{cand.name}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                          cand.matchQuality === 'area_fallback'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-teal-500/20 text-teal-300'
                        }`}
                      >
                        {cand.matchQuality === 'area_fallback' ? 'Area match' : cand.matchQuality}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{cand.displayName}</div>
                  </button>
                ))}
              </div>
            )}

            {/* Google Maps Shared Link Import Box */}
            {showLinkImport && (
              <div className="rounded-lg border border-sky-500/35 bg-[#081423] p-3 space-y-2">
                <div className="text-[11px] font-semibold text-sky-300">
                  Import Google Maps or OpenStreetMap Link
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={mapLinkInput}
                    onChange={(e) => setMapLinkInput(e.target.value)}
                    placeholder="Paste maps.app.goo.gl, goo.gl/maps, or google.com/maps link..."
                    className="flex-1 rounded-md border border-slate-700 bg-[#0D1B2A] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    disabled={isImportingLink || !mapLinkInput.trim()}
                    onClick={() => void handleImportMapLink()}
                    className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-[#04131C] hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap"
                  >
                    {isImportingLink ? 'Importing...' : 'Import'}
                  </button>
                </div>
                {linkImportStatus && (
                  <p className="text-[11px] text-slate-300 leading-relaxed">{linkImportStatus}</p>
                )}
              </div>
            )}

            {/* Quick Real-World Try Chips */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {REAL_WORLD_QUICK_TRIPS.map((trip) => (
                <button
                  key={trip.label}
                  type="button"
                  onClick={() => handleApplyRealWorldTrip(trip.origin, trip.destination)}
                  className="rounded-md border border-slate-700/70 bg-[#081423] px-2 py-1 text-[11px] text-slate-300 hover:border-teal-400/60 hover:text-teal-200 transition-colors"
                >
                  {trip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Vehicle Selector */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-medium text-slate-300">Vehicle Type</span>
              <span className="text-[11px] text-slate-400">Recalculates automatically</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {VEHICLE_CATALOG.map((meta) => {
                const isActive = selectedVehicle === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => handleVehicleChange(meta.id)}
                    aria-pressed={isActive}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors ${
                      isActive
                        ? 'border-teal-400 bg-teal-500/15 text-slate-50'
                        : 'border-slate-700/60 bg-[#081423] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <VehicleIcon
                      vehicle={meta.id}
                      className={`w-7 h-7 ${isActive ? 'text-teal-300' : 'text-slate-300'}`}
                    />
                    <span className="text-[11px] font-semibold whitespace-nowrap">
                      {meta.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedVehicle === 'ambulance' && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.08] p-3 text-[11px] text-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  RouteRight AI never guarantees emergency clearance. Confirm live dispatch and
                  traffic before departing.
                </span>
              </div>
              <NavigateAmbulanceCorridorPanel
                confirmedRouteLabel={selectedRoute?.corridorName}
              />
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2 text-xs text-rose-200"
            >
              <p>{errorMessage}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSearchPlace('destination')}
                  className="rounded bg-rose-500/20 border border-rose-400/40 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  Show Place Suggestions
                </button>
                <button
                  type="button"
                  onClick={() => setPinDropMode(true)}
                  className="rounded bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30"
                >
                  Drop Destination Pin on Map
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={isComputing}
            onClick={() => void runRouteCalculation()}
            className="w-full inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-500 px-4 py-2.5 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-60 transition-colors"
          >
            {isComputing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
            Find Suitable Routes for {selectedMeta.shortLabel}
          </button>

          {/* Share Location & Share Route Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleShare('location')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs font-medium text-slate-200 hover:border-teal-400/60"
            >
              <Share2 className="w-3.5 h-3.5 text-teal-400" />
              Share Location
            </button>
            <button
              type="button"
              onClick={() => void handleShare('route')}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#081423] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/60"
            >
              <Share2 className="w-3.5 h-3.5 text-sky-400" />
              Share Route
            </button>
          </div>
          {shareFeedback && (
            <p className="text-[11px] text-teal-300 leading-relaxed">{shareFeedback}</p>
          )}

          {/* Optional Contribution Footer */}
          <div className="border-t border-slate-800/80 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Road Memory: <strong className="text-slate-200">{aiObservations.length}</strong> AI ·{' '}
              <strong className="text-slate-200">{humanFeedback.length}</strong> verified ·{' '}
              <strong className="text-slate-200">{fieldReports.length}</strong> reports
            </span>
            <button
              type="button"
              onClick={onGoToScan}
              className="text-teal-400 hover:text-teal-300 font-medium"
            >
              Optional: Contribute Road Photo →
            </button>
          </div>
        </section>

        {/* Interactive Map */}
        <section className="lg:col-span-7 space-y-3">
          {pinDropMode && (
            <div
              role="status"
              className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-4 py-2.5 text-xs font-medium text-amber-100 flex items-center justify-between gap-2"
            >
              <span>Pin-Drop Mode Active: Click anywhere on the map to set your exact destination pin.</span>
              <button
                type="button"
                onClick={() => setPinDropMode(false)}
                className="underline text-amber-200"
              >
                Cancel
              </button>
            </div>
          )}

          <NavigationMap
            nodes={network?.nodes ?? []}
            segments={network?.segments ?? []}
            routeResponse={routeResponse}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            pinDropMode={pinDropMode}
            droppedPin={
              destinationCoords
                ? { ...destinationCoords, label: destinationInput || 'Dropped Pin' }
                : null
            }
            onDropDestinationPin={handleDropDestinationPin}
          />

          {routeResponse && (
            <div className="space-y-2">
              <div className="flex items-start gap-2.5 rounded-xl border border-slate-700/60 bg-[#0D1B2A] px-4 py-3 text-xs text-slate-300">
                <Info className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div>
                    <strong className="text-slate-100">{routeResponse.networkLabel}</strong>
                    {routeResponse.routingProfileUsed && (
                      <span className="ml-2 rounded bg-teal-500/15 border border-teal-500/30 px-1.5 py-0.5 font-mono text-[10px] text-teal-300">
                        Profile: {routeResponse.routingProfileUsed}
                      </span>
                    )}
                  </div>
                  <p>{routeResponse.dataDisclaimer}</p>
                </div>
              </div>
              {routeResponse.providerLimitationsNote && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/[0.06] px-3.5 py-2 text-[11px] text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{routeResponse.providerLimitationsNote}</span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Dynamic AI Route Instructions Panel (Updates for Selected Green / Orange / Red Route) */}
      {selectedRoute && routeResponse && (() => {
        const traffic =
          selectedRoute.accessibilityStatus ??
          (selectedRoute.excluded ? 'red' : selectedRoute.status === 'caution' ? 'orange' : 'green');
        const panelStyle =
          traffic === 'green'
            ? 'border-[#22C55E]/60 bg-[#22C55E]/[0.08]'
            : traffic === 'orange'
              ? 'border-[#F59E0B]/60 bg-[#F59E0B]/[0.08]'
              : 'border-[#EF4444]/60 bg-[#EF4444]/[0.10]';
        const statusPillStyle =
          traffic === 'green'
            ? 'bg-[#22C55E] text-[#04131C]'
            : traffic === 'orange'
              ? 'bg-[#F59E0B] text-[#04131C]'
              : 'bg-[#EF4444] text-white';
        const statusTitle =
          traffic === 'green'
            ? 'SUITABLE (GREEN)'
            : traffic === 'orange'
              ? 'MODERATE / CAUTION (ORANGE)'
              : 'INCOMPATIBLE (RED)';
        const betterAlt =
          routeResponse.recommendedRoute &&
          routeResponse.recommendedRoute.routeId !== selectedRoute.routeId
            ? routeResponse.recommendedRoute
            : null;

        return (
          <section className={`rounded-xl border-2 p-5 space-y-4 ${panelStyle}`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillStyle}`}>
                    {statusTitle}
                  </span>
                  {selectedRoute.evidenceConfidence && (
                    <span
                      title={selectedRoute.evidenceConfidenceNote}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-semibold ${
                        selectedRoute.evidenceConfidence === 'VERIFIED'
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : selectedRoute.evidenceConfidence === 'LIKELY'
                            ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                            : 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      }`}
                    >
                      Confidence: {selectedRoute.evidenceConfidence}
                    </span>
                  )}
                  {selectedRoute.isRecommended && (
                    <span className="rounded-full border border-teal-400/50 bg-teal-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-teal-200">
                      ★ Recommended for {selectedMeta.shortLabel}
                    </span>
                  )}
                  <span className="rounded-full border border-slate-600 bg-[#081423] px-2.5 py-0.5 text-[11px] font-mono text-slate-300">
                    {routeResponse.explanation.source === 'gemini-4-neon'
                      ? `AI Route Instructions (${routeResponse.explanation.modelName})`
                      : 'AI Route Instructions (Grounded Engine)'}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-50">
                  {selectedRoute.corridorName} — {selectedRoute.totalDistanceKm} km · ~
                  {selectedRoute.estimatedDurationMin} min (est. free-flow)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {betterAlt && traffic !== 'green' && (
                  <button
                    type="button"
                    onClick={() => setSelectedRouteId(betterAlt.routeId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-2 text-xs font-bold text-[#04131C] hover:brightness-110"
                  >
                    Switch to Recommended: {betterAlt.corridorName.split('(')[0].trim()}
                  </button>
                )}

                {traffic !== 'red' && selectedRoute.turnByTurnSteps && selectedRoute.turnByTurnSteps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowTurnByTurn((prev) => !prev)}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-500 px-4 py-2 text-xs font-semibold text-[#04131C] hover:bg-teal-400"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {showTurnByTurn ? 'Hide Turn-by-Turn' : 'Start Turn-by-Turn Guidance'}
                  </button>
                )}

                {traffic !== 'red' && selectedRoute.externalNavigationLinks && (
                  <>
                    <a
                      href={selectedRoute.externalNavigationLinks.externalMapsHandoffUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/60 bg-[#081423] px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/15"
                    >
                      Open in Google Maps
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={selectedRoute.externalNavigationLinks.openStreetMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-[#081423] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      OpenStreetMap
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </>
                )}

                {traffic === 'red' && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#EF4444]/60 bg-[#081423] px-3.5 py-2 text-xs font-semibold text-red-300">
                    <XCircle className="w-4 h-4 text-[#EF4444]" />
                    Navigation Blocked — Incompatible Route
                  </span>
                )}
              </div>
            </div>

            {/* Grounded AI Route Driving Instruction specific to Green / Orange / Red selection */}
            <div className="rounded-lg border border-slate-700/70 bg-[#081423] p-4 space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
              <div className="text-xs font-semibold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                AI Driving Instructions for {selectedMeta.label}
              </div>
              {traffic === 'green' && (
                <p>
                  <strong className="text-[#22C55E]">Suitable Route:</strong>{' '}
                  {selectedRoute.classificationReason}{' '}
                  {selectedRoute.isRecommended ? routeResponse.explanation.summary : ''}
                </p>
              )}
              {traffic === 'orange' && (
                <p>
                  <strong className="text-[#F59E0B]">Caution & Verification Needed:</strong>{' '}
                  {selectedRoute.classificationReason}{' '}
                  {betterAlt
                    ? `Consider switching to ${betterAlt.corridorName} (${betterAlt.totalDistanceKm} km) for better-supported clearance.`
                    : 'Proceed slowly, watch for tight clearances, and verify posted local signs.'}
                </p>
              )}
              {traffic === 'red' && (
                <p>
                  <strong className="text-[#EF4444]">Incompatible / Do Not Navigate:</strong>{' '}
                  {selectedRoute.exclusionReasons[0] ?? selectedRoute.classificationReason}{' '}
                  {betterAlt
                    ? `Use ${betterAlt.corridorName} (${betterAlt.totalDistanceKm} km) instead.`
                    : 'Human verification or a last-mile staging point is required.'}
                </p>
              )}
            </div>

            {selectedRoute.externalNavigationLinks?.googleMapsWarning && traffic !== 'red' && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/[0.06] px-3.5 py-2 text-[11px] text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{selectedRoute.externalNavigationLinks.googleMapsWarning}</span>
              </div>
            )}

            {/* Turn-by-Turn Directions with Interactive Route Progress */}
            {showTurnByTurn && traffic !== 'red' && selectedRoute.turnByTurnSteps && (
              <div className="rounded-lg border border-slate-700/70 bg-[#081423] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-teal-300">
                    Step {activeStepIndex + 1} of {selectedRoute.turnByTurnSteps.length} (
                    {Math.round(((activeStepIndex + 1) / selectedRoute.turnByTurnSteps.length) * 100)}
                    % route progress)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={activeStepIndex === 0}
                      onClick={() => setActiveStepIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={activeStepIndex >= selectedRoute.turnByTurnSteps.length - 1}
                      onClick={() =>
                        setActiveStepIndex((i) =>
                          Math.min(selectedRoute.turnByTurnSteps!.length - 1, i + 1),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-teal-500/40 bg-teal-500/15 px-2.5 py-1 text-[11px] text-teal-200 disabled:opacity-40"
                    >
                      Next Step
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-400 transition-all"
                    style={{
                      width: `${Math.round(
                        ((activeStepIndex + 1) / selectedRoute.turnByTurnSteps.length) * 100,
                      )}%`,
                    }}
                  />
                </div>
                <ol className="divide-y divide-slate-800/80 max-h-56 overflow-y-auto">
                  {selectedRoute.turnByTurnSteps.map((step, idx) => (
                    <li
                      key={idx}
                      onClick={() => setActiveStepIndex(idx)}
                      className={`px-3 py-2 flex items-center justify-between gap-3 text-xs cursor-pointer rounded ${
                        idx === activeStepIndex
                          ? 'bg-teal-500/15 text-slate-50 font-semibold'
                          : 'text-slate-300 hover:bg-slate-800/40'
                      }`}
                    >
                      <span>
                        <span className="font-mono text-teal-400 mr-2">{idx + 1}.</span>
                        {step.instruction}
                      </span>
                      <span className="font-mono text-slate-400 whitespace-nowrap">
                        {step.distanceKm} km
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        );
      })()}

      {/* Verification Required + Last-Mile Staging Points */}
      {routeResponse?.verificationRequired && (
        <section
          role="alert"
          className="rounded-xl border border-amber-500/50 bg-amber-500/[0.08] p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-amber-200">
                Verification Required — No Sufficiently Supported Route
              </h2>
              <p className="text-sm text-amber-100/90 leading-relaxed">
                {routeResponse.verificationReason}
              </p>
            </div>
          </div>

          {routeResponse.lastMileAccessPoints.length > 0 && (
            <div className="rounded-lg border border-purple-400/35 bg-[#081423] p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                Supported Last-Mile Access / Staging Points
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {routeResponse.lastMileAccessPoints.map((lm) => (
                  <div
                    key={lm.nodeId}
                    className="rounded-lg border border-slate-700/70 bg-[#0D1B2A] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-100">
                      <span>{lm.nodeName}</span>
                      <span className="text-xs font-mono text-purple-300">
                        {lm.remainingDistanceKm} km last-mile
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{lm.reason}</p>
                    <p className="text-[11px] text-amber-300">{lm.verificationNotice}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Explainable Route Recommendation + Provenance Separation */}
      {routeResponse && (
        <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-400" />
              Explainable Accessibility Assessment
            </h2>
            <span className="rounded-full border border-teal-400/35 bg-teal-500/10 px-2.5 py-0.5 text-[11px] font-mono text-teal-300">
              {routeResponse.explanation.source === 'gemini-4-neon'
                ? `Gemini Explanation (${routeResponse.explanation.modelName})`
                : 'Deterministic Accessibility Engine'}
            </span>
          </div>

          <p className="text-sm text-slate-200 leading-relaxed">
            {routeResponse.explanation.summary}
          </p>
          <div className="rounded-lg border border-slate-800 bg-[#081423] p-3.5 text-xs text-slate-300 leading-relaxed">
            <strong className="text-teal-300">Why this route is recommended: </strong>
            {routeResponse.explanation.whyPreferred}
          </div>

          {selectedRoute && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Verified Restrictions
                </div>
                {(selectedRoute.verifiedRestrictions?.length ?? 0) > 0 ||
                selectedRoute.exclusionReasons.length > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-200">
                    {[
                      ...(selectedRoute.verifiedRestrictions ?? []),
                      ...selectedRoute.exclusionReasons,
                    ]
                      .slice(0, 3)
                      .map((item, i) => (
                        <li key={i}>• {item}</li>
                      ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">
                    No verified vehicle bans matched on this corridor.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-teal-500/30 bg-teal-500/[0.05] p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                  AI Predictions
                </div>
                {(selectedRoute.aiPredictions?.length ?? 0) > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-200">
                    {selectedRoute.aiPredictions!.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">
                    Gemini evaluated route geometry & OSM attributes; no visual scans matched yet.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-amber-500/30 bg-amber-500/[0.05] p-3.5 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Unknown / Unverified Conditions
                </div>
                {(selectedRoute.unknownConditions?.length ?? 0) > 0 ? (
                  <ul className="space-y-1 text-xs text-slate-200">
                    {selectedRoute.unknownConditions!.slice(0, 3).map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">
                    Confirm live traffic, temporary obstacles, and posted local signs.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Candidate Route Comparison + Predictive Bottlenecks */}
      {routeResponse && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 space-y-3">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Route className="w-4 h-4 text-teal-400" />
              Candidate Route Comparison ({allRoutes.length})
            </h2>

            {/* Unified Traffic-Light Candidate Route Cards (Green / Orange / Red — All Clickable) */}
            {[...routeResponse.candidateRoutes, ...routeResponse.excludedRoutes]
              .sort((a, b) => a.corridorName.localeCompare(b.corridorName))
              .map((route) => {
                const isSelected = route.routeId === selectedRouteId;
                const traffic =
                  route.accessibilityStatus ??
                  (route.excluded ? 'red' : route.status === 'caution' ? 'orange' : 'green');
                const hex =
                  traffic === 'green' ? '#22C55E' : traffic === 'orange' ? '#F59E0B' : '#EF4444';
                const statusBadgeLabel =
                  traffic === 'green'
                    ? 'Suitable (Green)'
                    : traffic === 'orange'
                      ? 'Caution (Orange)'
                      : 'Incompatible (Red)';
                const roadNames = Array.from(
                  new Set(route.segments.map((s) => s.segmentName).filter(Boolean)),
                )
                  .slice(0, 4)
                  .join(' → ');

                return (
                  <button
                    key={route.routeId}
                    type="button"
                    onClick={() => setSelectedRouteId(route.routeId)}
                    style={{
                      borderColor: isSelected ? hex : `${hex}66`,
                      backgroundColor: isSelected ? `${hex}1A` : '#0D1B2A',
                    }}
                    className="w-full text-left rounded-xl border-2 p-4 transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          style={{ backgroundColor: hex }}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            traffic === 'red' ? 'text-white' : 'text-[#04131C]'
                          }`}
                        >
                          {statusBadgeLabel}
                        </span>
                        {route.isRecommended && (
                          <span className="rounded-full border border-teal-400/50 bg-teal-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-teal-200">
                            ★ Recommended
                          </span>
                        )}
                        <span className="text-sm font-semibold text-slate-100">
                          {route.corridorName}
                        </span>
                      </div>
                      <span
                        className="text-xs font-mono text-teal-300"
                        title="Heuristic accessibility assessment — not a validated safety probability."
                      >
                        Heuristic {route.scoreBreakdown.suitabilityScore}/100
                      </span>
                    </div>

                    {roadNames && (
                      <div className="text-[11px] text-slate-400 truncate">
                        Roads: <span className="text-slate-200">{roadNames}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-[#081423] px-3 py-2">
                        <div className="text-[10px] text-slate-400">Distance</div>
                        <div className="font-mono font-semibold text-slate-100">
                          {route.totalDistanceKm} km
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#081423] px-3 py-2">
                        <div className="text-[10px] text-slate-400">Est. Time (free-flow)</div>
                        <div className="font-mono font-semibold text-slate-100">
                          ~{route.estimatedDurationMin} min
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#081423] px-3 py-2">
                        <div className="text-[10px] text-slate-400">Evidence Coverage</div>
                        <div className="font-mono font-semibold text-slate-100">
                          {route.evidenceCoveragePercent}%
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed">
                      <strong className="text-slate-100">Classification reason: </strong>
                      {route.classificationReason ?? route.exclusionReasons[0] ?? route.preferredOverAlternativeSummary}
                    </p>

                    {(route.verifiedRestrictions?.length ?? 0) > 0 && (
                      <div className="text-[11px] text-red-300">
                        <strong>Known restrictions:</strong> {route.verifiedRestrictions![0]}
                      </div>
                    )}

                    {(route.supportingEvidence?.length ?? 0) > 0 && (
                      <div className="text-[11px] text-slate-300 truncate">
                        <strong>Evidence:</strong> {route.supportingEvidence![0]}
                      </div>
                    )}

                    {(route.unknownConditions?.length ?? 0) > 0 && (
                      <div className="text-[11px] text-amber-300">
                        <strong>Missing / unverified:</strong> {route.unknownConditions![0]}
                      </div>
                    )}
                  </button>
                );
              })}
          </section>

          <section className="lg:col-span-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Road Bottleneck Warnings ({routeResponse.allBottlenecks.length})
            </h2>

            {routeResponse.allBottlenecks.length === 0 ? (
              <div className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] p-4 text-xs text-slate-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
                <span>
                  No verified bottlenecks flagged on these corridors. Always verify live road
                  conditions and posted signs.
                </span>
              </div>
            ) : (
              routeResponse.allBottlenecks.map((bn) => (
                <div
                  key={bn.id}
                  className="rounded-xl border border-amber-500/35 bg-amber-500/[0.05] p-3.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-100">
                    <span>{bn.title}</span>
                    <span className="font-mono uppercase text-[10px] text-amber-300">
                      {bn.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{bn.description}</p>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* Separate Labelled Controlled Demonstration Network Drawer */}
      {network && network.demoScenarios.length > 0 && (
        <section className="rounded-xl border border-slate-700/60 bg-[#0D1B2A] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDemoScenarios((prev) => !prev)}
            className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/40 transition-colors"
          >
            <div>
              <div className="text-xs font-semibold text-teal-300">
                Controlled Demonstration Road Network (Separate Sample Mode)
              </div>
              <div className="text-[11px] text-slate-400">
                Explicitly separated from real-world search — test Motorcycle vs. Car vs. Bus/Truck
                restrictions, Ambulance Last-Mile Staging, and Live Community Report Re-Ranking
              </div>
            </div>
            {showDemoScenarios ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {showDemoScenarios && (
            <div className="border-t border-slate-800 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">
                  Sample graph mode — never displayed when a real-world search fails.
                </span>
                <button
                  type="button"
                  disabled={isInjectingReport || isComputing}
                  onClick={handleLiveDemoRoadReport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  Simulate New Road Report (Blocks Canal Bridge)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {network.demoScenarios.map((scenario) => (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => handleApplyDemoScenario(scenario)}
                    className="text-left rounded-lg border border-slate-700/70 bg-[#081423] p-3 hover:border-teal-400/70 transition-colors space-y-1"
                  >
                    <div className="text-xs font-semibold text-teal-300">{scenario.title}</div>
                    <div className="text-[11px] text-slate-400">{scenario.subtitle}</div>
                    <p className="text-[11px] text-slate-300 line-clamp-2">
                      {scenario.expectedHighlight}
                    </p>
                  </button>
                ))}
              </div>

              {liveReportBanner && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-100"
                >
                  <RefreshCw className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{liveReportBanner}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
