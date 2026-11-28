/**
 * Purpose: Deterministic Smart Emergency Corridor engine and real-time SSE broadcaster
 * for RouteRight AI 2.0 (Phase 4).
 * Use cases: Authorizes simulated demonstration operators (blocking unverified live
 * emergency activation), tracks ambulance progress along confirmed vehicle-compatible
 * routes, targets only participating drivers ahead on the same route and direction,
 * delivers rate-limited/deduplicated multilingual alerts in each driver's own language,
 * and auto-expires/cancels alerts when the ambulance passes, reroutes, or ends the journey.
 */

import crypto from 'node:crypto';
import type { Response } from 'express';
import type {
  ActiveEmergencyJourney,
  CorridorStageThresholds,
  DriverDirection,
  DriverTargetEvaluation,
  EmergencyAlertStage,
  EmergencyCorridorSnapshot,
  EmergencyNotificationPayload,
  EmergencySseEvent,
  ParticipatingDriver,
} from '../../shared/emergencyTypes';
import type { CandidateRouteEvaluation, LatLngPoint } from '../../shared/navigationTypes';
import { MANDATORY_AMBULANCE_NOTICE } from '../../shared/roadValidation';
import { DEMO_ROAD_NODES, DEMO_ROAD_SEGMENTS } from './demoRoadNetwork';
import { renderEmergencyNotificationForLanguage } from './i18nService';
import { intelligenceStore } from './intelligenceStore';
import { universalNotificationDispatcher } from './notificationDispatcher';
import { computeVehicleAwareRoutes } from './vehicleRoutingEngine';

export const REAL_EMERGENCY_DISABLED_NOTICE =
  'Real-world emergency activation is disabled until official dispatch authority verification is integrated. All journeys in this workspace run in clearly labelled Demonstration Mode.';

const DEFAULT_METRO_ADVANCE_KM = 3.2;
const DEFAULT_BENGALURU_ADVANCE_KM = 2.0;
const DEFAULT_PROXIMITY_KM = 0.3;
const STAGE_THRESHOLD_DISCLAIMER =
  'Configurable demonstration thresholds (example: 2.0 km advance warning, 300 m proximity alert). Not a validated emergency response standard.';
const AMBULANCE_DEMO_SPEED_KMH = 42; // Demonstration estimate only
const STALE_LOCATION_TTL_MS = 120_000; // 2 minutes
const ALERT_TTL_MS = 45_000;
const MIN_ALERT_RATE_LIMIT_MS = 4_000;

interface BengaluruSimSegment {
  id: string;
  name: string;
  distanceKm: number;
  estimatedMinutes: number;
  geometry: LatLngPoint[];
}

const BENGALURU_CORRIDOR_SEGMENTS: readonly BengaluruSimSegment[] = [
  {
    id: 'blr-seg-banashankari',
    name: 'Kanakapura Main Road (Banashankari TTMC → Sangam Circle)',
    distanceKm: 1.8,
    estimatedMinutes: 4.5,
    geometry: [
      { lat: 12.9154, lng: 77.5736 },
      { lat: 12.9201, lng: 77.5772 },
      { lat: 12.9248, lng: 77.5805 },
    ],
  },
  {
    id: 'blr-seg-jayanagar',
    name: 'Jayanagar 4th Block Arterial (Sangam Circle → 11th Main)',
    distanceKm: 1.8,
    estimatedMinutes: 4.5,
    geometry: [
      { lat: 12.9248, lng: 77.5805 },
      { lat: 12.9279, lng: 77.5852 },
      { lat: 12.9296, lng: 77.5904 },
    ],
  },
  {
    id: 'blr-seg-jayadeva',
    name: 'Bannerghatta Main Road Approach (Jayanagar → Sri Jayadeva Hospital)',
    distanceKm: 1.8,
    estimatedMinutes: 4.5,
    geometry: [
      { lat: 12.9296, lng: 77.5904 },
      { lat: 12.9241, lng: 77.5956 },
      { lat: 12.9186, lng: 77.5999 },
    ],
  },
  {
    id: 'blr-seg-parallel',
    name: 'JP Nagar 24th Main Parallel Road (Unrelated Corridor)',
    distanceKm: 1.6,
    estimatedMinutes: 4.0,
    geometry: [
      { lat: 12.9095, lng: 77.5825 },
      { lat: 12.9095, lng: 77.5935 },
    ],
  },
  {
    id: 'blr-seg-orr-bypass',
    name: 'Outer Ring Road Bypass (Banashankari → Jayadeva Flyover)',
    distanceKm: 5.9,
    estimatedMinutes: 14.0,
    geometry: [
      { lat: 12.9154, lng: 77.5736 },
      { lat: 12.9122, lng: 77.5845 },
      { lat: 12.9145, lng: 77.5948 },
      { lat: 12.9186, lng: 77.5999 },
    ],
  },
];

function buildBengaluruRoutes(): {
  primary: CandidateRouteEvaluation;
  alternative: CandidateRouteEvaluation;
} {
  const makeSegEval = (
    seg: BengaluruSimSegment,
    fromNodeId: string,
    toNodeId: string,
  ): CandidateRouteEvaluation['segments'][number] => ({
    segmentId: seg.id,
    segmentName: seg.name,
    fromNodeId,
    toNodeId,
    roadClass: 'arterial',
    distanceKm: seg.distanceKm,
    durationMin: seg.estimatedMinutes,
    geometry: seg.geometry,
    physicalStatus: 'green',
    legalStatus: 'green',
    operationalStatus: 'green',
    effectiveStatus: 'green',
    excludedForVehicle: false,
    evidenceFreshness: 'fresh',
    isVerified: true,
    matchedEvidence: [],
    bottlenecks: [],
    penaltyScore: 0,
  });

  const primarySegs = [
    makeSegEval(BENGALURU_CORRIDOR_SEGMENTS[0], 'banashankari-ttmc', 'sangam-circle'),
    makeSegEval(BENGALURU_CORRIDOR_SEGMENTS[1], 'sangam-circle', 'jayanagar-4th-block'),
    makeSegEval(BENGALURU_CORRIDOR_SEGMENTS[2], 'jayanagar-4th-block', 'sri-jayadeva-hospital'),
  ];
  const bypassSeg = makeSegEval(
    BENGALURU_CORRIDOR_SEGMENTS[4],
    'banashankari-ttmc',
    'sri-jayadeva-hospital',
  );

  const primary: CandidateRouteEvaluation = {
    routeId: 'blr-banashankari-jayanagar-jayadeva',
    corridorName: 'Simulated Bengaluru Corridor — Banashankari → Jayanagar → Sri Jayadeva Hospital',
    rank: 1,
    isRecommended: true,
    accessibilityStatus: 'green',
    classificationReason:
      'Simulated multi-lane Bengaluru arterial corridor for predictive emergency notification demonstration.',
    supportingEvidence: [
      'Simulated Bengaluru emergency corridor arterial (Banashankari → Jayanagar → Sri Jayadeva Hospital).',
    ],
    status: 'recommended',
    mapColor: 'green',
    excluded: false,
    exclusionReasons: [],
    nodeIds: ['banashankari-ttmc', 'sangam-circle', 'jayanagar-4th-block', 'sri-jayadeva-hospital'],
    nodeNames: ['Banashankari TTMC', 'Sangam Circle', 'Jayanagar 4th Block', 'Sri Jayadeva Hospital'],
    segments: primarySegs,
    geometry: primarySegs.flatMap((s) => s.geometry),
    totalDistanceKm: 5.4,
    estimatedDurationMin: 13.5,
    evidenceCoveragePercent: 100,
    verifiedSegmentCount: 3,
    unverifiedSegmentCount: 0,
    unverifiedSegments: [],
    bottlenecks: [],
    scoreBreakdown: {
      baseTravelCost: 13.5,
      physicalPenalty: 0,
      legalPenalty: 0,
      operationalHazardPenalty: 0,
      freshnessPenalty: 0,
      uncertaintyPenalty: 0,
      totalCompositeCost: 13.5,
      suitabilityScore: 92,
    },
    safetyWarnings: [MANDATORY_AMBULANCE_NOTICE],
  };

  const alternative: CandidateRouteEvaluation = {
    routeId: 'blr-orr-jayadeva-bypass',
    corridorName: 'Simulated Alternative — Outer Ring Road → Jayadeva Bypass',
    rank: 2,
    isRecommended: false,
    accessibilityStatus: 'green',
    classificationReason:
      'Alternative simulated bypass corridor to demonstrate dynamic route-switch alert recalculation.',
    supportingEvidence: ['Alternative simulated bypass corridor for route-switch testing.'],
    status: 'alternative',
    mapColor: 'green',
    excluded: false,
    exclusionReasons: [],
    nodeIds: ['banashankari-ttmc', 'sri-jayadeva-hospital'],
    nodeNames: ['Banashankari TTMC', 'Sri Jayadeva Hospital'],
    segments: [bypassSeg],
    geometry: bypassSeg.geometry,
    totalDistanceKm: 5.9,
    estimatedDurationMin: 14.0,
    evidenceCoveragePercent: 100,
    verifiedSegmentCount: 1,
    unverifiedSegmentCount: 0,
    unverifiedSegments: [],
    bottlenecks: [],
    scoreBreakdown: {
      baseTravelCost: 14.0,
      physicalPenalty: 0,
      legalPenalty: 0,
      operationalHazardPenalty: 0,
      freshnessPenalty: 0,
      uncertaintyPenalty: 0,
      totalCompositeCost: 14.0,
      suitabilityScore: 88,
    },
    safetyWarnings: [MANDATORY_AMBULANCE_NOTICE],
  };

  return { primary, alternative };
}

interface SseSubscriber {
  id: string;
  role: 'operator' | 'driver';
  driverId?: string;
  res: Response;
}

interface DriverAlertRecord {
  alert: EmergencyNotificationPayload;
  sentAtMs: number;
  lastDistanceBucket: number;
  lastStage: EmergencyAlertStage;
}

export class EmergencyCorridorError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'EmergencyCorridorError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Interpolates a LatLngPoint along a polyline at normalized fraction `t` (0..1).
 */
export function interpolatePolyline(points: readonly LatLngPoint[], t: number): LatLngPoint {
  if (points.length === 0) {
    return { lat: 12.9716, lng: 77.5946 };
  }
  if (points.length === 1 || t <= 0) {
    return points[0];
  }
  if (t >= 1) {
    return points[points.length - 1];
  }
  const scaled = t * (points.length - 1);
  const idx = Math.floor(scaled);
  const localT = scaled - idx;
  const a = points[idx];
  const b = points[Math.min(idx + 1, points.length - 1)];
  return {
    lat: Number((a.lat + (b.lat - a.lat) * localT).toFixed(6)),
    lng: Number((a.lng + (b.lng - a.lng) * localT).toFixed(6)),
  };
}

function getSegmentCoordinates(segmentId: string, progress: number): {
  segmentName: string;
  coordinates: LatLngPoint;
} {
  const seg =
    DEMO_ROAD_SEGMENTS.find((s) => s.id === segmentId) ??
    BENGALURU_CORRIDOR_SEGMENTS.find((s) => s.id === segmentId);
  if (!seg) {
    return { segmentName: segmentId, coordinates: { lat: 12.9716, lng: 77.5946 } };
  }
  return {
    segmentName: seg.name,
    coordinates: interpolatePolyline(seg.geometry, progress),
  };
}

export class EmergencyCorridorService {
  private readonly authorizedDemoTokens = new Map<string, { operatorName: string; issuedAt: number }>();
  private activeJourney: ActiveEmergencyJourney | null = null;
  private activePreset: 'default_metro' | 'bengaluru_banashankari' = 'default_metro';
  private advanceWarningKm: number = DEFAULT_METRO_ADVANCE_KM;
  private proximityWarningKm: number = DEFAULT_PROXIMITY_KM;
  private readonly drivers = new Map<string, ParticipatingDriver>();
  private readonly activeAlerts = new Map<string, DriverAlertRecord>();
  private readonly subscribers = new Map<string, SseSubscriber>();

  constructor() {
    this.seedDefaultDemoDrivers();
  }

  /**
   * Seeds 4 clearly labelled simulated Bengaluru demonstration drivers along the
   * Banashankari TTMC -> Jayanagar 4th Block -> Sri Jayadeva Hospital corridor:
   *  1. blr-driver-jayanagar (1.53 km, Hindi) -> starts in Stage 1 Advance (<=2 km), upgrades to Stage 2 Proximity (<=300 m)
   *  2. blr-driver-jayadeva (4.05 km, Kannada) -> initially beyond lookahead, dynamically alerted as ambulance advances
   *  3. blr-driver-parallel (JP Nagar parallel road, Tamil) -> excluded (unrelated road)
   *  4. blr-driver-behind (0.09 km, Arabic RTL) -> excluded (behind ambulance)
   */
  public seedBengaluruDemoDrivers(nowMs: number = Date.now()): void {
    this.drivers.clear();
    const nowIso = new Date(nowMs).toISOString();
    const blrDrivers: Array<{
      driverId: string;
      label: string;
      segmentId: string;
      segmentProgress: number;
      direction: DriverDirection;
      preferredLanguage: string;
    }> = [
      {
        driverId: 'blr-driver-jayanagar',
        label: 'Driver 1 — Jayanagar Ahead (Hindi)',
        segmentId: 'blr-seg-banashankari',
        segmentProgress: 0.85,
        direction: 'forward',
        preferredLanguage: 'hi',
      },
      {
        driverId: 'blr-driver-jayadeva',
        label: 'Driver 2 — Jayadeva Approach (Kannada)',
        segmentId: 'blr-seg-jayadeva',
        segmentProgress: 0.25,
        direction: 'forward',
        preferredLanguage: 'kn',
      },
      {
        driverId: 'blr-driver-parallel',
        label: 'Driver 3 — JP Nagar Parallel Road (Tamil)',
        segmentId: 'blr-seg-parallel',
        segmentProgress: 0.5,
        direction: 'forward',
        preferredLanguage: 'ta',
      },
      {
        driverId: 'blr-driver-behind',
        label: 'Driver 4 — Banashankari Behind (Arabic RTL)',
        segmentId: 'blr-seg-banashankari',
        segmentProgress: 0.05,
        direction: 'forward',
        preferredLanguage: 'ar',
      },
    ];

    for (const d of blrDrivers) {
      const { segmentName, coordinates } = getSegmentCoordinates(d.segmentId, d.segmentProgress);
      this.drivers.set(d.driverId, {
        driverId: d.driverId,
        label: d.label,
        segmentId: d.segmentId,
        segmentName,
        segmentProgress: d.segmentProgress,
        direction: d.direction,
        preferredLanguage: d.preferredLanguage,
        isSimulated: true,
        locationConsent: true,
        coordinates,
        lastUpdatedAt: nowIso,
      });
    }
  }

  /**
   * Seeds 3 clearly labelled simulated demonstration drivers covering the required
   * hackathon scenarios:
   *  1. Driver ahead on ambulance route (Hindi) -> receives alert
   *  2. Driver on unrelated road (Tamil) -> receives NO alert
   *  3. Driver behind ambulance (Arabic RTL) -> receives NO alert
   */
  public seedDefaultDemoDrivers(nowMs: number = Date.now()): void {
    const nowIso = new Date(nowMs).toISOString();
    const defaults: Array<{
      driverId: string;
      label: string;
      segmentId: string;
      segmentProgress: number;
      direction: DriverDirection;
      preferredLanguage: string;
    }> = [
      {
        driverId: 'driver-ahead',
        label: 'Driver A (Ahead on Route)',
        segmentId: 'seg-north-ring-hospital',
        segmentProgress: 0.45,
        direction: 'forward',
        preferredLanguage: 'hi', // Hindi
      },
      {
        driverId: 'driver-unrelated',
        label: 'Driver B (Unrelated Road)',
        segmentId: 'seg-canal-south',
        segmentProgress: 0.5,
        direction: 'forward',
        preferredLanguage: 'ta', // Tamil
      },
      {
        driverId: 'driver-behind',
        label: 'Driver C (Behind Ambulance)',
        segmentId: 'seg-hub-north-ring',
        segmentProgress: 0.1,
        direction: 'forward',
        preferredLanguage: 'ar', // Arabic (RTL)
      },
    ];

    for (const d of defaults) {
      const { segmentName, coordinates } = getSegmentCoordinates(d.segmentId, d.segmentProgress);
      this.drivers.set(d.driverId, {
        driverId: d.driverId,
        label: d.label,
        segmentId: d.segmentId,
        segmentName,
        segmentProgress: d.segmentProgress,
        direction: d.direction,
        preferredLanguage: d.preferredLanguage,
        isSimulated: true,
        locationConsent: true,
        coordinates,
        lastUpdatedAt: nowIso,
      });
    }
  }

  /**
   * Issues a scoped operator token strictly for Demonstration Mode.
   * Rejects live_emergency mode until verified dispatch authority integration exists.
   */
  public authorizeDemoOperator(operatorName: string, mode: 'demonstration' | 'live_emergency'): {
    token: string;
    operatorName: string;
    mode: 'demonstration';
  } {
    if (mode === 'live_emergency') {
      throw new EmergencyCorridorError(
        REAL_EMERGENCY_DISABLED_NOTICE,
        403,
        'REAL_EMERGENCY_DISABLED',
      );
    }

    const token = `demo-op-${crypto.randomUUID().slice(0, 12)}`;
    this.authorizedDemoTokens.set(token, {
      operatorName: operatorName.trim(),
      issuedAt: Date.now(),
    });
    return { token, operatorName: operatorName.trim(), mode: 'demonstration' };
  }

  private assertAuthorizedOperator(token: string | undefined): { operatorName: string } {
    if (!token || !this.authorizedDemoTokens.has(token)) {
      throw new EmergencyCorridorError(
        'Unauthorized emergency activation. Obtain a verified demonstration operator session first.',
        401,
        'UNAUTHORIZED_OPERATOR',
      );
    }
    return this.authorizedDemoTokens.get(token)!;
  }

  /**
   * Registers or updates a simulated driver's position, direction, and independent language preference.
   */
  public registerDriver(
    input: {
      driverId: string;
      label: string;
      segmentId: string;
      segmentProgress: number;
      direction: DriverDirection;
      preferredLanguage: string;
      locationConsent: boolean;
      isRealLocation?: boolean;
    },
    nowMs: number = Date.now(),
  ): ParticipatingDriver {
    if (input.isRealLocation && !input.locationConsent) {
      throw new EmergencyCorridorError(
        'Explicit user consent is required before sharing real location data.',
        400,
        'LOCATION_CONSENT_REQUIRED',
      );
    }

    const { segmentName, coordinates } = getSegmentCoordinates(input.segmentId, input.segmentProgress);
    const driver: ParticipatingDriver = {
      driverId: input.driverId,
      label: input.label,
      segmentId: input.segmentId,
      segmentName,
      segmentProgress: Math.max(0, Math.min(1, input.segmentProgress)),
      direction: input.direction,
      preferredLanguage: input.preferredLanguage.trim(),
      isSimulated: true,
      locationConsent: input.locationConsent,
      coordinates,
      lastUpdatedAt: new Date(nowMs).toISOString(),
    };
    this.drivers.set(driver.driverId, driver);

    // Re-evaluate alert targeting immediately when driver moves or changes language
    this.evaluateAndDispatch(nowMs, true);
    return driver;
  }

  /**
   * Updates a driver's timestamp (useful in tests for simulating stale location expiration).
   */
  public setDriverTimestampForTest(driverId: string, isoTimestamp: string): void {
    const existing = this.drivers.get(driverId);
    if (existing) {
      this.drivers.set(driverId, { ...existing, lastUpdatedAt: isoTimestamp });
    }
  }

  /**
   * Activates a simulated emergency corridor journey on a confirmed ambulance-compatible route.
   */
  public activateJourney(
    params: {
      operatorToken?: string;
      mode: 'demonstration' | 'live_emergency';
      corridorPreset?: 'default_metro' | 'bengaluru_banashankari';
      originNodeId: string;
      destinationNodeId: string;
      routeId?: string;
      advanceWarningKm?: number;
      proximityWarningKm?: number;
    },
    nowMs: number = Date.now(),
  ): EmergencyCorridorSnapshot {
    if (params.mode === 'live_emergency') {
      throw new EmergencyCorridorError(
        REAL_EMERGENCY_DISABLED_NOTICE,
        403,
        'REAL_EMERGENCY_DISABLED',
      );
    }
    const auth = this.assertAuthorizedOperator(params.operatorToken);
    const preset = params.corridorPreset ?? 'default_metro';
    this.activePreset = preset;

    if (preset === 'bengaluru_banashankari') {
      this.advanceWarningKm = params.advanceWarningKm ?? DEFAULT_BENGALURU_ADVANCE_KM;
      this.proximityWarningKm = Math.min(
        this.advanceWarningKm * 0.5,
        params.proximityWarningKm ?? DEFAULT_PROXIMITY_KM,
      );
      this.seedBengaluruDemoDrivers(nowMs);
      const { primary, alternative } = buildBengaluruRoutes();
      const allBlrRoutes = [primary, alternative];
      const confirmedRoute =
        (params.routeId ? allBlrRoutes.find((r) => r.routeId === params.routeId) : undefined) ??
        primary;

      const initialDistKm = 0.3;
      const position = this.computePositionAlongRoute(confirmedRoute, initialDistKm);
      const nowIso = new Date(nowMs).toISOString();

      this.activeJourney = {
        journeyId: `demo-emg-blr-${crypto.randomUUID().slice(0, 8)}`,
        mode: 'demonstration',
        status: 'active',
        operatorLabel: auth.operatorName,
        originNodeId: 'banashankari-ttmc',
        destinationNodeId: 'sri-jayadeva-hospital',
        destinationName: 'Sri Jayadeva Hospital (Simulated Bengaluru Corridor)',
        confirmedRoute,
        alternativeRoutes: allBlrRoutes.filter((r) => r.routeId !== confirmedRoute.routeId),
        ambulanceDistanceKm: initialDistKm,
        progressFraction: Number((initialDistKm / Math.max(0.1, confirmedRoute.totalDistanceKm)).toFixed(3)),
        currentSegmentId: position.segmentId,
        currentSegmentName: position.segmentName,
        ambulanceCoordinates: position.coordinates,
        alertCorridorGeometry: position.corridorGeometry,
        alertedDriverCount: 0,
        startedAt: nowIso,
        updatedAt: nowIso,
        safetyNotice: MANDATORY_AMBULANCE_NOTICE,
      };

      this.activeAlerts.clear();
      return this.evaluateAndDispatch(nowMs, true);
    }

    // Default metro demonstration graph (preserves all existing Phase 4 tests)
    this.advanceWarningKm = params.advanceWarningKm ?? DEFAULT_METRO_ADVANCE_KM;
    this.proximityWarningKm = Math.min(
      this.advanceWarningKm * 0.5,
      params.proximityWarningKm ?? DEFAULT_PROXIMITY_KM,
    );
    // Ensure default metro drivers exist if switching back from Bengaluru preset
    if (!this.drivers.has('driver-ahead')) {
      this.drivers.clear();
      this.seedDefaultDemoDrivers(nowMs);
    }

    const originNode = DEMO_ROAD_NODES.find((n) => n.id === params.originNodeId);
    const destNode = DEMO_ROAD_NODES.find((n) => n.id === params.destinationNodeId);
    if (!originNode || !destNode) {
      throw new EmergencyCorridorError(
        'Selected origin or hospital destination could not be found on the demonstration network.',
        400,
        'INVALID_NODES',
      );
    }

    const intelligence = intelligenceStore.getSnapshot();
    const routing = computeVehicleAwareRoutes({
      vehicle: 'ambulance',
      originNode,
      destinationNode: destNode,
      intelligence,
      nowMs,
    });

    if (routing.candidateRoutes.length === 0) {
      throw new EmergencyCorridorError(
        routing.verificationReason ??
          'No ambulance-compatible direct route exists to this destination. Use last-mile staging verification instead.',
        409,
        'NO_COMPATIBLE_ROUTE',
      );
    }

    const confirmedRoute =
      (params.routeId
        ? routing.candidateRoutes.find((r) => r.routeId === params.routeId)
        : undefined) ?? routing.candidateRoutes[0];

    // Start ambulance at 0.35 km along the route so Driver C (at 0.21 km on seg-hub-north-ring)
    // is already behind the ambulance while Driver A is ahead on the route!
    const initialDistKm = Math.min(0.35, Math.max(0.05, confirmedRoute.totalDistanceKm * 0.08));
    const position = this.computePositionAlongRoute(confirmedRoute, initialDistKm);

    // Refresh demo drivers' timestamps so demo starts fresh
    for (const [id, drv] of this.drivers.entries()) {
      this.drivers.set(id, { ...drv, lastUpdatedAt: new Date(nowMs).toISOString() });
    }

    const nowIso = new Date(nowMs).toISOString();
    this.activeJourney = {
      journeyId: `demo-emg-${crypto.randomUUID().slice(0, 8)}`,
      mode: 'demonstration',
      status: 'active',
      operatorLabel: auth.operatorName,
      originNodeId: originNode.id,
      destinationNodeId: destNode.id,
      destinationName: destNode.name,
      confirmedRoute,
      alternativeRoutes: routing.candidateRoutes.filter((r) => r.routeId !== confirmedRoute.routeId),
      ambulanceDistanceKm: initialDistKm,
      progressFraction: Number((initialDistKm / Math.max(0.1, confirmedRoute.totalDistanceKm)).toFixed(3)),
      currentSegmentId: position.segmentId,
      currentSegmentName: position.segmentName,
      ambulanceCoordinates: position.coordinates,
      alertCorridorGeometry: position.corridorGeometry,
      alertedDriverCount: 0,
      startedAt: nowIso,
      updatedAt: nowIso,
      safetyNotice: MANDATORY_AMBULANCE_NOTICE,
    };

    this.activeAlerts.clear();
    return this.evaluateAndDispatch(nowMs, true);
  }

  /**
   * Sets the simulated ambulance's exact cumulative distance along the confirmed route
   * (used by the interactive progress slider).
   */
  public setAmbulanceProgressKm(
    params: { operatorToken?: string; journeyId: string; distanceKm: number },
    nowMs: number = Date.now(),
  ): EmergencyCorridorSnapshot {
    this.assertAuthorizedOperator(params.operatorToken);
    if (!this.activeJourney || this.activeJourney.journeyId !== params.journeyId) {
      throw new EmergencyCorridorError('Active demonstration journey not found.', 404, 'JOURNEY_NOT_FOUND');
    }

    const route = this.activeJourney.confirmedRoute;
    const clampedDist = Math.max(
      0,
      Math.min(route.totalDistanceKm, Number(params.distanceKm.toFixed(2))),
    );

    const pos = this.computePositionAlongRoute(route, clampedDist);
    this.activeJourney = {
      ...this.activeJourney,
      ambulanceDistanceKm: clampedDist,
      progressFraction: Number((clampedDist / Math.max(0.1, route.totalDistanceKm)).toFixed(3)),
      currentSegmentId: pos.segmentId,
      currentSegmentName: pos.segmentName,
      ambulanceCoordinates: pos.coordinates,
      alertCorridorGeometry: pos.corridorGeometry,
      updatedAt: new Date(nowMs).toISOString(),
    };

    if (clampedDist >= route.totalDistanceKm) {
      return this.endJourney({ operatorToken: params.operatorToken, journeyId: params.journeyId }, nowMs);
    }

    return this.evaluateAndDispatch(nowMs, false);
  }

  /**
   * Advances the simulated ambulance forward along the confirmed route and updates alerts.
   */
  public advanceAmbulance(
    params: { operatorToken?: string; journeyId: string; stepKm: number },
    nowMs: number = Date.now(),
  ): EmergencyCorridorSnapshot {
    this.assertAuthorizedOperator(params.operatorToken);
    if (!this.activeJourney || this.activeJourney.journeyId !== params.journeyId) {
      throw new EmergencyCorridorError('Active demonstration journey not found.', 404, 'JOURNEY_NOT_FOUND');
    }

    const route = this.activeJourney.confirmedRoute;
    const nextDist = Math.min(
      route.totalDistanceKm,
      Number((this.activeJourney.ambulanceDistanceKm + params.stepKm).toFixed(2)),
    );

    const pos = this.computePositionAlongRoute(route, nextDist);
    this.activeJourney = {
      ...this.activeJourney,
      ambulanceDistanceKm: nextDist,
      progressFraction: Number((nextDist / Math.max(0.1, route.totalDistanceKm)).toFixed(3)),
      currentSegmentId: pos.segmentId,
      currentSegmentName: pos.segmentName,
      ambulanceCoordinates: pos.coordinates,
      alertCorridorGeometry: pos.corridorGeometry,
      updatedAt: new Date(nowMs).toISOString(),
    };

    // Auto-end when ambulance reaches destination
    if (nextDist >= route.totalDistanceKm) {
      return this.endJourney({ operatorToken: params.operatorToken, journeyId: params.journeyId }, nowMs);
    }

    return this.evaluateAndDispatch(nowMs, false);
  }

  /**
   * Switches the active ambulance route and immediately recalculates the alert corridor.
   */
  public switchRoute(
    params: { operatorToken?: string; journeyId: string; routeId: string },
    nowMs: number = Date.now(),
  ): EmergencyCorridorSnapshot {
    this.assertAuthorizedOperator(params.operatorToken);
    if (!this.activeJourney || this.activeJourney.journeyId !== params.journeyId) {
      throw new EmergencyCorridorError('Active demonstration journey not found.', 404, 'JOURNEY_NOT_FOUND');
    }

    const allOptions = [this.activeJourney.confirmedRoute, ...this.activeJourney.alternativeRoutes];
    const nextRoute = allOptions.find((r) => r.routeId === params.routeId);
    if (!nextRoute) {
      throw new EmergencyCorridorError('Requested alternative route not found.', 404, 'ROUTE_NOT_FOUND');
    }

    const initialDistKm = Math.min(0.35, Math.max(0.05, nextRoute.totalDistanceKm * 0.08));
    const pos = this.computePositionAlongRoute(nextRoute, initialDistKm);

    this.activeJourney = {
      ...this.activeJourney,
      confirmedRoute: nextRoute,
      alternativeRoutes: allOptions.filter((r) => r.routeId !== nextRoute.routeId),
      ambulanceDistanceKm: initialDistKm,
      progressFraction: Number((initialDistKm / Math.max(0.1, nextRoute.totalDistanceKm)).toFixed(3)),
      currentSegmentId: pos.segmentId,
      currentSegmentName: pos.segmentName,
      ambulanceCoordinates: pos.coordinates,
      alertCorridorGeometry: pos.corridorGeometry,
      updatedAt: new Date(nowMs).toISOString(),
    };

    return this.evaluateAndDispatch(nowMs, true);
  }

  /**
   * Ends the emergency journey and cancels all active driver notifications immediately.
   */
  public endJourney(
    params: { operatorToken?: string; journeyId: string },
    nowMs: number = Date.now(),
  ): EmergencyCorridorSnapshot {
    this.assertAuthorizedOperator(params.operatorToken);
    if (!this.activeJourney || this.activeJourney.journeyId !== params.journeyId) {
      throw new EmergencyCorridorError('Active demonstration journey not found.', 404, 'JOURNEY_NOT_FOUND');
    }

    const nowIso = new Date(nowMs).toISOString();
    this.activeJourney = {
      ...this.activeJourney,
      status: 'ended',
      alertedDriverCount: 0,
      updatedAt: nowIso,
      endedAt: nowIso,
    };

    // Cancel all active driver alerts
    for (const [driverId, record] of this.activeAlerts.entries()) {
      const cancelled: EmergencyNotificationPayload = {
        ...record.alert,
        status: 'cancelled',
        stage: 'cleared',
        stageLabel: 'Stage 3 — Cleared',
        reason: 'Emergency journey ended by operator.',
        expiresAt: nowIso,
      };
      this.broadcastEvent({
        type: 'alert_cleared',
        timestamp: nowIso,
        driverId,
        alert: cancelled,
        clearedReason: cancelled.reason,
      });
    }
    this.activeAlerts.clear();

    const snapshot = this.getSnapshot(nowMs);
    this.broadcastEvent({
      type: 'journey_update',
      timestamp: nowIso,
      snapshot,
    });
    return snapshot;
  }

  /**
   * Deterministic geometry calculation of ambulance coordinates and active lookahead corridor.
   */
  private computePositionAlongRoute(
    route: CandidateRouteEvaluation,
    distanceKm: number,
  ): {
    segmentId: string;
    segmentName: string;
    coordinates: LatLngPoint;
    corridorGeometry: LatLngPoint[];
  } {
    let remaining = Math.max(0, distanceKm);
    let currentSegIndex = route.segments.length - 1;
    let localFraction = 1;

    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i];
      if (remaining <= seg.distanceKm || i === route.segments.length - 1) {
        currentSegIndex = i;
        localFraction = seg.distanceKm > 0 ? Math.min(1, remaining / seg.distanceKm) : 0;
        break;
      }
      remaining -= seg.distanceKm;
    }

    const currentSeg = route.segments[currentSegIndex];
    const coordinates = interpolatePolyline(currentSeg.geometry, localFraction);

    // Build forward corridor geometry from ambulance position up to this.advanceWarningKm
    const corridorGeometry: LatLngPoint[] = [coordinates];
    let corridorBudget = this.advanceWarningKm;

    for (let i = currentSegIndex; i < route.segments.length && corridorBudget > 0; i++) {
      const seg = route.segments[i];
      const startPtIndex = i === currentSegIndex ? Math.ceil(localFraction * (seg.geometry.length - 1)) : 0;
      for (let p = startPtIndex; p < seg.geometry.length; p++) {
        corridorGeometry.push(seg.geometry[p]);
      }
      corridorBudget -= i === currentSegIndex ? seg.distanceKm * (1 - localFraction) : seg.distanceKm;
    }

    return {
      segmentId: currentSeg.segmentId,
      segmentName: currentSeg.segmentName,
      coordinates,
      corridorGeometry,
    };
  }

  /**
   * Deterministically evaluates every participating driver against the active ambulance route,
   * applying deduplication, rate limiting, expiration, and independent language localization.
   */
  public evaluateAndDispatch(
    nowMs: number = Date.now(),
    forceDispatchOnChange: boolean = false,
  ): EmergencyCorridorSnapshot {
    const nowIso = new Date(nowMs).toISOString();
    const journey = this.activeJourney;
    const isActive = journey !== null && journey.status === 'active';

    // Map each segment on the active route to its cumulative start distance
    const routeSegmentOffsets = new Map<string, { startKm: number; lengthKm: number }>();
    if (isActive) {
      let acc = 0;
      for (const seg of journey.confirmedRoute.segments) {
        routeSegmentOffsets.set(seg.segmentId, { startKm: acc, lengthKm: seg.distanceKm });
        acc += seg.distanceKm;
      }
    }

    let alertedCount = 0;

    for (const driver of this.drivers.values()) {
      const existingRecord = this.activeAlerts.get(driver.driverId);

      // Check stale location
      const updatedMs = Date.parse(driver.lastUpdatedAt);
      const isStale = !Number.isFinite(updatedMs) || nowMs - updatedMs > STALE_LOCATION_TTL_MS;

      let shouldAlert = false;
      let clearReason = 'No active emergency journey.';
      let distanceAheadKm = 0;

      if (isActive && !isStale) {
        const segOffset = routeSegmentOffsets.get(driver.segmentId);
        if (!segOffset) {
          clearReason = 'Driver is on an unrelated road segment.';
        } else if (driver.direction !== 'forward') {
          clearReason = 'Driver is traveling in the opposite direction.';
        } else {
          const driverCumulativeKm = segOffset.startKm + driver.segmentProgress * segOffset.lengthKm;
          distanceAheadKm = Number((driverCumulativeKm - journey.ambulanceDistanceKm).toFixed(2));
          if (distanceAheadKm <= 0) {
            clearReason = 'Ambulance has already passed this driver.';
          } else if (distanceAheadKm > this.advanceWarningKm) {
            clearReason = 'Driver is beyond the advance notification corridor.';
          } else {
            shouldAlert = true;
          }
        }
      } else if (isActive && isStale) {
        clearReason = 'Driver location data became stale; alert expired automatically.';
      }

      if (shouldAlert && isActive) {
        alertedCount += 1;
        const stage: EmergencyAlertStage =
          distanceAheadKm <= this.proximityWarningKm ? 'proximity' : 'advance';
        const stageLabel =
          stage === 'proximity'
            ? `Stage 2 — Proximity Alert (≤ ${Math.round(this.proximityWarningKm * 1000)} m)`
            : `Stage 1 — Advance Warning (≤ ${this.advanceWarningKm.toFixed(1)} km)`;

        const etaSeconds = Math.max(
          10,
          Math.round((distanceAheadKm / AMBULANCE_DEMO_SPEED_KMH) * 3600),
        );
        const distanceBucket = Math.round(distanceAheadKm * 4); // 0.25 km buckets
        const stageChanged = !existingRecord || existingRecord.lastStage !== stage;

        const shouldThrottle =
          !forceDispatchOnChange &&
          !stageChanged &&
          existingRecord &&
          existingRecord.alert.journeyId === journey.journeyId &&
          existingRecord.alert.requestedLanguage === driver.preferredLanguage &&
          existingRecord.lastDistanceBucket === distanceBucket &&
          nowMs - existingRecord.sentAtMs < MIN_ALERT_RATE_LIMIT_MS;

        if (!shouldThrottle) {
          const localized = renderEmergencyNotificationForLanguage({
            languageCode: driver.preferredLanguage,
            distanceAheadKm,
            etaSeconds,
            segmentName: driver.segmentName,
            stage,
          });

          const alert: EmergencyNotificationPayload = {
            alertId: `alert-${journey.journeyId}-${driver.driverId}-${stage}-${nowMs}`,
            journeyId: journey.journeyId,
            driverId: driver.driverId,
            isSimulatedDemo: true,
            status: 'active',
            stage,
            stageLabel,
            segmentId: driver.segmentId,
            segmentName: driver.segmentName,
            distanceAheadKm,
            etaSeconds,
            ...localized,
            issuedAt: nowIso,
            expiresAt: new Date(nowMs + ALERT_TTL_MS).toISOString(),
          };

          this.activeAlerts.set(driver.driverId, {
            alert,
            sentAtMs: nowMs,
            lastDistanceBucket: distanceBucket,
            lastStage: stage,
          });

          universalNotificationDispatcher.dispatchToChannels(alert, [
            'in_app_sse',
            'browser_voice',
            'simulated_sms',
            'simulated_voice_call',
          ]);

          this.broadcastEvent({
            type: 'driver_alert',
            timestamp: nowIso,
            driverId: driver.driverId,
            alert,
          });
        }
      } else if (existingRecord) {
        // Expire / cancel previously sent alert cleanly (Stage 3 — Cleared)
        const expired: EmergencyNotificationPayload = {
          ...existingRecord.alert,
          status: 'expired',
          stage: 'cleared',
          stageLabel: 'Stage 3 — Cleared',
          reason: clearReason,
          expiresAt: nowIso,
        };
        this.activeAlerts.delete(driver.driverId);
        this.broadcastEvent({
          type: 'alert_cleared',
          timestamp: nowIso,
          driverId: driver.driverId,
          alert: expired,
          clearedReason: clearReason,
        });
      }
    }

    if (isActive && this.activeJourney) {
      this.activeJourney = {
        ...this.activeJourney,
        alertedDriverCount: alertedCount,
        updatedAt: nowIso,
      };
    }

    const snapshot = this.getSnapshot(nowMs);
    this.broadcastEvent({
      type: 'journey_update',
      timestamp: nowIso,
      snapshot,
    });
    return snapshot;
  }

  /**
   * Builds the current deterministic targeting snapshot for both Operator and Driver views.
   */
  public getSnapshot(nowMs: number = Date.now()): EmergencyCorridorSnapshot {
    const journey = this.activeJourney;
    const isActive = journey !== null && journey.status === 'active';

    const routeSegmentOffsets = new Map<string, { startKm: number; lengthKm: number }>();
    if (isActive) {
      let acc = 0;
      for (const seg of journey.confirmedRoute.segments) {
        routeSegmentOffsets.set(seg.segmentId, { startKm: acc, lengthKm: seg.distanceKm });
        acc += seg.distanceKm;
      }
    }

    const targetEvaluations: DriverTargetEvaluation[] = [];

    for (const driver of this.drivers.values()) {
      const updatedMs = Date.parse(driver.lastUpdatedAt);
      const isStale = !Number.isFinite(updatedMs) || nowMs - updatedMs > STALE_LOCATION_TTL_MS;
      const activeRecord = this.activeAlerts.get(driver.driverId);

      let reason: DriverTargetEvaluation['reason'] = 'no_active_journey';
      let alertStage: EmergencyAlertStage = 'cleared';
      let shouldAlert = false;
      let distanceAheadKm: number | null = null;
      let etaSeconds: number | null = null;

      if (isActive) {
        if (isStale) {
          reason = 'stale_location';
        } else {
          const offset = routeSegmentOffsets.get(driver.segmentId);
          if (!offset) {
            reason = 'unrelated_road';
          } else if (driver.direction !== 'forward') {
            reason = 'opposite_direction';
          } else {
            const driverDist = offset.startKm + driver.segmentProgress * offset.lengthKm;
            const delta = Number((driverDist - journey.ambulanceDistanceKm).toFixed(2));
            if (delta <= 0) {
              reason = 'behind_ambulance';
            } else if (delta > this.advanceWarningKm) {
              reason = 'beyond_lookahead';
              distanceAheadKm = delta;
            } else {
              alertStage = delta <= this.proximityWarningKm ? 'proximity' : 'advance';
              reason =
                alertStage === 'proximity'
                  ? 'alerted_proximity'
                  : this.activePreset === 'default_metro'
                    ? 'alerted_ahead'
                    : 'alerted_advance';
              shouldAlert = true;
              distanceAheadKm = delta;
              etaSeconds = Math.max(10, Math.round((delta / AMBULANCE_DEMO_SPEED_KMH) * 3600));
            }
          }
        }
      }

      targetEvaluations.push({
        driverId: driver.driverId,
        label: driver.label,
        preferredLanguage: driver.preferredLanguage,
        segmentId: driver.segmentId,
        segmentName: driver.segmentName,
        direction: driver.direction,
        coordinates: driver.coordinates,
        shouldAlert,
        alertStage,
        reason,
        distanceAheadKm,
        etaSeconds,
        activeAlert: shouldAlert && activeRecord ? activeRecord.alert : null,
      });
    }

    const stageThresholds: CorridorStageThresholds = {
      advanceWarningKm: this.advanceWarningKm,
      proximityWarningKm: this.proximityWarningKm,
      disclaimer: STAGE_THRESHOLD_DISCLAIMER,
    };

    return {
      realEmergencyDisabledNotice: REAL_EMERGENCY_DISABLED_NOTICE,
      stageThresholds,
      activeJourney: journey,
      drivers: Array.from(this.drivers.values()),
      targetEvaluations,
      serverTime: new Date(nowMs).toISOString(),
    };
  }

  /**
   * Registers an SSE subscriber for live multi-tab Operator & Driver synchronization.
   */
  public subscribe(role: 'operator' | 'driver', res: Response, driverId?: string): () => void {
    const id = `sse-${crypto.randomUUID().slice(0, 8)}`;
    this.subscribers.set(id, { id, role, driverId, res });

    // Send immediate initial snapshot
    const initEvent: EmergencySseEvent = {
      type: 'snapshot',
      timestamp: new Date().toISOString(),
      snapshot: this.getSnapshot(),
    };
    this.writeSse(res, initEvent);

    return () => {
      this.subscribers.delete(id);
    };
  }

  private writeSse(res: Response, event: EmergencySseEvent): void {
    try {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } catch {
      // Ignore closed connection writes; cleanup happens on req.on('close')
    }
  }

  private broadcastEvent(event: EmergencySseEvent): void {
    for (const sub of this.subscribers.values()) {
      if (
        (event.type === 'driver_alert' || event.type === 'alert_cleared') &&
        sub.role === 'driver' &&
        sub.driverId &&
        event.driverId &&
        sub.driverId !== event.driverId
      ) {
        continue;
      }
      this.writeSse(sub.res, event);
    }
  }
}

export const emergencyCorridorService = new EmergencyCorridorService();
