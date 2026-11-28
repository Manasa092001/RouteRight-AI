/**
 * Purpose: Reliable, provider-compliant OpenStreetMap Overpass road attribute retriever
 * and verified restriction evaluator for RouteRight AI 2.0.
 * Use cases:
 *  - Deduplicates concurrent requests and schedules live Overpass queries sequentially
 *    with provider-compliant rate limiting and retry backoff on 429/504.
 *  - Shares geographic spatial-tile evidence caching across vehicle switches so routes
 *    sharing the same road segments reuse cached OSM tags with zero duplicate API calls.
 *  - Verifies exact road-segment identity (street name/ref match OR tight <=25 m match
 *    on drivable highway class) before applying restrictive OSM tags, preventing false
 *    exclusions from nearby unrelated side streets.
 */

import type { BottleneckWarning, LatLngPoint } from '../../shared/navigationTypes';
import type { VehicleType } from '../../shared/roadTypes';
import { logInfo, logWarn } from '../utils/logger';
import { getVehicleRoutingProfile } from './vehicleProfiles';
import { haversineDistanceMeters } from './vehicleRoutingEngine';

const USER_AGENT = 'RouteRightAI/2.0 (Vehicle-Accessibility-Intelligence-POC)';
const OVERPASS_CACHE_TTL_MS = 1000 * 60 * 45; // 45 minutes shared spatial cache
const MIN_OVERPASS_INTERVAL_MS = 1_200; // Provider-compliant sequential pacing
const STRICT_SEGMENT_MATCH_METERS = 25;

const DRIVABLE_HIGHWAY_CLASSES = new Set([
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'road',
]);

export interface OsmWayAttributeRecord {
  id: number;
  name?: string;
  ref?: string;
  highway?: string;
  width?: string;
  lanes?: string;
  surface?: string;
  smoothness?: string;
  oneway?: string;
  motor_vehicle?: string;
  motorcycle?: string;
  hgv?: string;
  bus?: string;
  maxheight?: string;
  maxwidth?: string;
  maxweight?: string;
  center?: LatLngPoint;
  bridge?: boolean;
  tunnel?: boolean;
  /** True when retrieved directly from Valhalla trace_attributes edge_walk on this exact route */
  exactRouteEdge?: boolean;
}

export interface EvaluatedOsmRouteAttributes {
  waysInspected: number;
  waysMatchedToRoute: number;
  roadClasses: string[];
  surfaces: string[];
  recordedTagsFound: string[];
  missingAttributes: string[];
  verifiedExclusions: string[];
  verifiedCautions: string[];
  bottlenecks: BottleneckWarning[];
  physicalPenalty: number;
  legalPenalty: number;
  operationalPenalty: number;
  uncertaintyPenalty: number;
}

// Shared spatial-bucket cache (reused across all vehicle types sharing road segments)
const spatialBucketCache = new Map<string, { ways: OsmWayAttributeRecord[]; cachedAt: number }>();
const inFlightRequests = new Map<string, Promise<OsmWayAttributeRecord[]>>();

// Sequential Overpass scheduler + brief circuit breaker on 429/504 so vehicle switching stays fast
let lastOverpassRequestMs = 0;
let overpassCooldownUntilMs = 0;
let overpassQueue: Promise<unknown> = Promise.resolve();

/**
 * Quantizes a coordinate to a ~110 m spatial tile key for shared cross-vehicle evidence reuse.
 */
export function toSpatialBucketKey(point: LatLngPoint): string {
  return `${point.lat.toFixed(3)},${point.lng.toFixed(3)}`;
}

/**
 * Clears spatial & in-flight caches (used in unit tests).
 */
export function clearOverpassAttributeCache(): void {
  spatialBucketCache.clear();
  inFlightRequests.clear();
}

/**
 * Seeds the shared spatial cache for deterministic unit testing of cross-vehicle reuse.
 */
export function seedOverpassSpatialCacheForTest(
  point: LatLngPoint,
  ways: OsmWayAttributeRecord[],
): void {
  spatialBucketCache.set(toSpatialBucketKey(point), { ways, cachedAt: Date.now() });
}

/**
 * Parses an explicit OSM metric measurement tag (e.g. "3.2", "3.2 m", "12 t", "10'6\"").
 * Returns null if missing, "default", "none", or unparseable — never fabricates.
 */
export function parseOsmNumericTag(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === 'default' || cleaned === 'none' || cleaned === 'unsigned') {
    return null;
  }
  const feetInches = cleaned.match(/^(\d+(?:\.\d+)?)\s*'\s*(\d+(?:\.\d+)?)?\s*"?$/);
  if (feetInches) {
    const feet = Number(feetInches[1]);
    const inches = Number(feetInches[2] ?? 0);
    return Number(((feet * 12 + inches) * 0.0254).toFixed(2));
  }
  const numMatch = cleaned.match(/^(\d+(?:\.\d+)?)/);
  if (!numMatch) return null;
  const val = Number(numMatch[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function sampleRoutePoints(geometry: readonly LatLngPoint[], maxPoints: number = 6): LatLngPoint[] {
  if (geometry.length <= maxPoints) return [...geometry];
  const sampled: LatLngPoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.floor((i / (maxPoints - 1)) * (geometry.length - 1));
    sampled.push(geometry[idx]);
  }
  return sampled;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Schedules a single Overpass HTTP request sequentially with rate-limit pacing and retry backoff.
 */
function scheduleOverpassQuery(
  points: readonly LatLngPoint[],
): Promise<OsmWayAttributeRecord[]> {
  const dedupKey = points.map(toSpatialBucketKey).sort().join('|');
  const existingInFlight = inFlightRequests.get(dedupKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const runTask = async (): Promise<OsmWayAttributeRecord[]> => {
    if (Date.now() < overpassCooldownUntilMs) {
      return [];
    }
    const waitMs = Math.max(0, MIN_OVERPASS_INTERVAL_MS - (Date.now() - lastOverpassRequestMs));
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    const coordList = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(',');
    const query = `[out:json][timeout:4];way(around:25,${coordList})[highway];out tags center 60;`;

    for (let attempt = 0; attempt < 2; attempt++) {
      lastOverpassRequestMs = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': USER_AGENT,
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        });

        if (res.status === 429 || res.status === 504) {
          if (attempt === 0) {
            logWarn('scheduleOverpassQuery', 'Overpass rate-limited; backing off briefly', {
              status: res.status,
              backoffMs: 900,
            });
            await sleep(900);
            continue;
          }
          overpassCooldownUntilMs = Date.now() + 45_000;
          throw new Error(`Overpass HTTP ${res.status}`);
        }

        if (!res.ok) {
          throw new Error(`Overpass HTTP ${res.status}`);
        }

        const json = (await res.json()) as {
          elements?: Array<{
            id: number;
            center?: { lat: number; lon: number };
            tags?: Record<string, string>;
          }>;
        };

        const ways: OsmWayAttributeRecord[] = (json.elements ?? [])
          .filter((el) => el.tags && el.tags.highway)
          .map((el) => ({
            id: el.id,
            name: el.tags!.name,
            ref: el.tags!.ref,
            highway: el.tags!.highway,
            width: el.tags!.width,
            lanes: el.tags!.lanes,
            surface: el.tags!.surface,
            smoothness: el.tags!.smoothness,
            oneway: el.tags!.oneway,
            motor_vehicle: el.tags!.motor_vehicle,
            motorcycle: el.tags!.motorcycle,
            hgv: el.tags!.hgv,
            bus: el.tags!.bus,
            maxheight: el.tags!.maxheight,
            maxwidth: el.tags!.maxwidth,
            maxweight: el.tags!.maxweight,
            center: el.center ? { lat: el.center.lat, lng: el.center.lon } : undefined,
          }));

        // Populate shared spatial bucket cache for every sampled point
        const now = Date.now();
        for (const pt of points) {
          const bucketKey = toSpatialBucketKey(pt);
          const nearbyWays = ways.filter(
            (w) => !w.center || haversineDistanceMeters(pt, w.center) <= 350,
          );
          if (spatialBucketCache.size > 600) {
            const oldest = spatialBucketCache.keys().next().value;
            if (oldest) spatialBucketCache.delete(oldest);
          }
          spatialBucketCache.set(bucketKey, {
            ways: nearbyWays.length > 0 ? nearbyWays : ways,
            cachedAt: now,
          });
        }

        return ways;
      } catch (error) {
        if (attempt === 1) {
          logWarn('scheduleOverpassQuery', 'Overpass attribute lookup unavailable after retry', {
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        clearTimeout(timer);
      }
    }
    return [];
  };

  const queuedPromise = overpassQueue.then(runTask, runTask);
  overpassQueue = queuedPromise.catch(() => undefined);

  inFlightRequests.set(dedupKey, queuedPromise);
  queuedPromise.finally(() => {
    inFlightRequests.delete(dedupKey);
  });

  return queuedPromise;
}

/**
 * Fetches OSM road attributes for a batch of candidate routes in ONE deduplicated,
 * cache-reusing pass so shared road segments across vehicles/alternates never trigger
 * redundant Overpass requests.
 */
export async function fetchOsmRoadAttributesForRoutesBatch(
  routeGeometries: readonly (readonly LatLngPoint[])[],
): Promise<OsmWayAttributeRecord[][]> {
  const now = Date.now();
  const sampledByRoute = routeGeometries.map((g) => sampleRoutePoints(g, 6));

  // Collect all unique uncached sample points across all candidate routes
  const uncachedPointMap = new Map<string, LatLngPoint>();
  for (const pts of sampledByRoute) {
    for (const pt of pts) {
      const key = toSpatialBucketKey(pt);
      const cached = spatialBucketCache.get(key);
      if (!cached || now - cached.cachedAt >= OVERPASS_CACHE_TTL_MS) {
        if (!uncachedPointMap.has(key)) {
          uncachedPointMap.set(key, pt);
        }
      }
    }
  }

  const uncachedPoints = Array.from(uncachedPointMap.values()).slice(0, 12);
  if (uncachedPoints.length > 0) {
    await scheduleOverpassQuery(uncachedPoints);
  } else {
    logInfo('fetchOsmRoadAttributesForRoutesBatch', 'Reused shared spatial OSM attribute cache', {
      routes: routeGeometries.length,
    });
  }

  // Reconstruct deduplicated way lists per candidate route from the shared spatial cache
  return sampledByRoute.map((pts) => {
    const wayById = new Map<number, OsmWayAttributeRecord>();
    for (const pt of pts) {
      const entry = spatialBucketCache.get(toSpatialBucketKey(pt));
      if (!entry) continue;
      for (const w of entry.ways) {
        wayById.set(w.id, w);
      }
    }
    return Array.from(wayById.values());
  });
}

/**
 * Convenience single-route wrapper backed by the shared batch/cache pipeline.
 */
export async function fetchOsmRoadAttributesForRoute(
  geometry: readonly LatLngPoint[],
): Promise<OsmWayAttributeRecord[]> {
  const [ways] = await fetchOsmRoadAttributesForRoutesBatch([geometry]);
  return ways ?? [];
}

function normalizeRoadToken(s: string | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifies whether an Overpass OSM way actually belongs to the candidate route before
 * applying restrictive OSM tags (preventing false exclusions from nearby side streets).
 */
export function isWayMatchedToRoute(
  way: OsmWayAttributeRecord,
  routeStreetNames: readonly string[],
  routeGeometry: readonly LatLngPoint[],
): boolean {
  if (!way.highway || !DRIVABLE_HIGHWAY_CLASSES.has(way.highway)) {
    return false;
  }

  // Exact route edge returned by Valhalla /trace_attributes (edge_walk) is already matched to the route
  if (way.exactRouteEdge) {
    return true;
  }

  // 1. Exact street name or route ref match against the candidate route's traversed steps
  const wayName = normalizeRoadToken(way.name);
  const wayRef = normalizeRoadToken(way.ref);
  if (routeStreetNames.length > 0 && (wayName.length >= 4 || wayRef.length >= 2)) {
    for (const stepRoad of routeStreetNames) {
      const normStep = normalizeRoadToken(stepRoad);
      if (!normStep) continue;
      if (wayName.length >= 4 && (normStep.includes(wayName) || wayName.includes(normStep))) {
        return true;
      }
      if (wayRef.length >= 2 && normStep.includes(wayRef)) {
        return true;
      }
    }
    // If the way has an explicit name that does NOT match any street on the route,
    // do not treat a named nearby side-street as part of this route!
    if (wayName.length >= 4) {
      return false;
    }
  }

  // 2. For unnamed ways (or when no route step names exist), require tight <= 25 m match
  if (way.center && routeGeometry.length > 0) {
    for (const pt of routeGeometry) {
      if (haversineDistanceMeters(way.center, pt) <= STRICT_SEGMENT_MATCH_METERS) {
        return true;
      }
    }
    return false;
  }

  // When center coordinates are absent (e.g. synthetic unit test ways), match drivable ways
  return !way.center;
}

/**
 * Evaluates actual retrieved OSM way tags against the selected motorized vehicle profile.
 * Verifies exact road-segment matching before applying restrictive tags and never infers
 * exact dimensions from road classification alone.
 */
export function evaluateOsmAttributesForVehicle(params: {
  vehicle: VehicleType;
  ways: readonly OsmWayAttributeRecord[];
  routeMidpoint: LatLngPoint;
  routeIndex: number;
  routeStreetNames?: readonly string[];
  routeGeometry?: readonly LatLngPoint[];
}): EvaluatedOsmRouteAttributes {
  const {
    vehicle,
    ways,
    routeMidpoint,
    routeIndex,
    routeStreetNames = [],
    routeGeometry = [],
  } = params;
  const profile = getVehicleRoutingProfile(vehicle);

  const matchedWays = ways.filter((way) =>
    isWayMatchedToRoute(way, routeStreetNames, routeGeometry),
  );

  const roadClasses = new Set<string>();
  const surfaces = new Set<string>();
  const recordedTags = new Set<string>();
  const verifiedExclusions: string[] = [];
  const verifiedCautions: string[] = [];
  const bottlenecks: BottleneckWarning[] = [];

  let physicalPenalty = 0;
  let legalPenalty = 0;
  let operationalPenalty = 0;
  let uncertaintyPenalty = 0;

  let sawWidth = false;
  let sawMaxHeight = false;
  let sawMaxWidth = false;
  let sawMaxWeight = false;
  let sawSurface = false;

  for (const way of matchedWays) {
    const label = way.name || `OSM way #${way.id}`;
    if (way.highway) {
      roadClasses.add(way.highway);
      recordedTags.add(`highway=${way.highway}`);
    }
    if (way.lanes) recordedTags.add(`lanes=${way.lanes}`);
    if (way.oneway === 'yes') recordedTags.add('oneway=yes');
    if (way.surface) {
      sawSurface = true;
      surfaces.add(way.surface);
      recordedTags.add(`surface=${way.surface}`);
    }

    // 1. Verified legal access tags (only on route-matched ways)
    if (way.motor_vehicle === 'no' || way.motor_vehicle === 'private') {
      recordedTags.add(`motor_vehicle=${way.motor_vehicle}`);
      verifiedExclusions.push(
        `${label}: Verified OSM tag motor_vehicle=${way.motor_vehicle} restricts motorized vehicles.`,
      );
    }
    if (vehicle === 'bike' && way.motorcycle === 'no') {
      recordedTags.add('motorcycle=no');
      verifiedExclusions.push(
        `${label}: Verified OSM tag motorcycle=no prohibits motorcycles/scooters.`,
      );
    }
    if (vehicle === 'truck' && (way.hgv === 'no' || way.hgv === 'private')) {
      recordedTags.add(`hgv=${way.hgv}`);
      verifiedExclusions.push(
        `${label}: Verified OSM tag hgv=${way.hgv} restricts heavy goods vehicles.`,
      );
    }
    if (vehicle === 'bus' && way.bus === 'no') {
      recordedTags.add('bus=no');
      verifiedExclusions.push(`${label}: Verified OSM tag bus=no prohibits buses.`);
    }

    // 2. Verified physical dimension & weight limit tags
    const maxHeightM = parseOsmNumericTag(way.maxheight);
    if (maxHeightM !== null) {
      sawMaxHeight = true;
      recordedTags.add(`maxheight=${maxHeightM}m`);
      if (maxHeightM < profile.approxHeightMeters) {
        verifiedExclusions.push(
          `${label}: Verified OSM maxheight=${maxHeightM} m is below ${profile.label} clearance (~${profile.approxHeightMeters} m).`,
        );
      }
    }

    const maxWidthM = parseOsmNumericTag(way.maxwidth);
    if (maxWidthM !== null) {
      sawMaxWidth = true;
      recordedTags.add(`maxwidth=${maxWidthM}m`);
      if (maxWidthM < profile.approxWidthMeters) {
        verifiedExclusions.push(
          `${label}: Verified OSM maxwidth=${maxWidthM} m is narrower than ${profile.label} (~${profile.approxWidthMeters} m).`,
        );
      }
    }

    const explicitWidthM = parseOsmNumericTag(way.width);
    if (explicitWidthM !== null) {
      sawWidth = true;
      recordedTags.add(`width=${explicitWidthM}m`);
      if (explicitWidthM < profile.minClearRoadWidthMeters) {
        if (explicitWidthM <= profile.approxWidthMeters + 0.25) {
          verifiedExclusions.push(
            `${label}: Verified OSM width=${explicitWidthM} m is too narrow for ${profile.label}.`,
          );
        } else {
          physicalPenalty += 12;
          verifiedCautions.push(
            `${label}: Recorded OSM width=${explicitWidthM} m is tight for ${profile.label}.`,
          );
          bottlenecks.push({
            id: `osm-attr-width-${routeIndex}-${way.id}`,
            segmentId: `osm-way-${way.id}`,
            segmentName: label,
            category: 'narrow_passage',
            severity: 'moderate',
            title: `Tight recorded width (${explicitWidthM} m) on ${label}`,
            description: `OpenStreetMap records width=${explicitWidthM} m, leaving tight clearance for ${profile.label}.`,
            temporaryFactor: false,
            coordinates: way.center ?? routeMidpoint,
            affectedVehicles: [vehicle],
            source: 'baseline_network',
          });
        }
      }
    }

    const maxWeightT = parseOsmNumericTag(way.maxweight);
    if (maxWeightT !== null) {
      sawMaxWeight = true;
      recordedTags.add(`maxweight=${maxWeightT}t`);
      if (maxWeightT < profile.approxWeightTonnes) {
        verifiedExclusions.push(
          `${label}: Verified OSM maxweight=${maxWeightT} t is below ${profile.label} weight (~${profile.approxWeightTonnes} t).`,
        );
      }
    }

    // 3. Recorded surface & smoothness conditions
    if (
      way.surface &&
      /^(unpaved|gravel|dirt|mud|sand|ground|earth|cobblestone)$/i.test(way.surface)
    ) {
      if (profile.avoidsUnpaved) {
        operationalPenalty += profile.isEmergency || profile.isHeavyVehicle ? 10 : 6;
        verifiedCautions.push(`${label}: Recorded OSM surface=${way.surface}.`);
        bottlenecks.push({
          id: `osm-attr-surface-${routeIndex}-${way.id}`,
          segmentId: `osm-way-${way.id}`,
          segmentName: label,
          category: 'road_damage',
          severity: profile.isEmergency ? 'high' : 'moderate',
          title: `Unpaved/rough surface (${way.surface}) on ${label}`,
          description: `OpenStreetMap tags surface=${way.surface} along ${label}.`,
          temporaryFactor: false,
          coordinates: way.center ?? routeMidpoint,
          affectedVehicles: [vehicle],
          source: 'baseline_network',
        });
      }
    }

    if (way.smoothness && /^(bad|very_bad|horrible|very_horrible|impassable)$/i.test(way.smoothness)) {
      operationalPenalty += profile.isEmergency ? 9 : 5;
      verifiedCautions.push(`${label}: Recorded OSM smoothness=${way.smoothness}.`);
    }

    if (
      (profile.isHeavyVehicle || profile.isEmergency) &&
      way.highway &&
      /^(service|living_street|track|unclassified)$/i.test(way.highway)
    ) {
      operationalPenalty += profile.isHeavyVehicle ? 7 : 4;
    }
  }

  const missingAttributes: string[] = [];
  if (matchedWays.length === 0) {
    uncertaintyPenalty += 10;
    missingAttributes.push(
      'No verified OpenStreetMap road attribute tags were matched directly to this route (insufficient attribute evidence).',
    );
  } else {
    // Vehicle-specific evidence requirements: do NOT require truck height/weight/width tags for Motorcycles!
    if (!sawWidth && !sawMaxWidth && vehicle !== 'bike') {
      missingAttributes.push('Explicit road width / maxwidth tags are not recorded in OpenStreetMap along this route.');
      if (profile.isHeavyVehicle || profile.isEmergency) uncertaintyPenalty += 4;
    }
    if (!sawMaxHeight && (profile.isHeavyVehicle || profile.isEmergency)) {
      missingAttributes.push('Overhead clearance (maxheight) is not recorded in OpenStreetMap — verify bridges and wires.');
    }
    if (!sawMaxWeight && profile.isHeavyVehicle) {
      missingAttributes.push('Bridge/road weight limits (maxweight) are not recorded in OpenStreetMap — obey posted signs.');
    }
    if (!sawSurface) {
      missingAttributes.push('Pavement surface tags are partially unrecorded in OpenStreetMap.');
    }
  }

  return {
    waysInspected: ways.length,
    waysMatchedToRoute: matchedWays.length,
    roadClasses: Array.from(roadClasses).slice(0, 6),
    surfaces: Array.from(surfaces).slice(0, 5),
    recordedTagsFound: Array.from(recordedTags).slice(0, 10),
    missingAttributes,
    verifiedExclusions: Array.from(new Set(verifiedExclusions)).slice(0, 6),
    verifiedCautions: Array.from(new Set(verifiedCautions)).slice(0, 6),
    bottlenecks: bottlenecks.slice(0, 6),
    physicalPenalty,
    legalPenalty,
    operationalPenalty,
    uncertaintyPenalty,
  };
}
