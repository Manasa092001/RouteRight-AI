/**
 * Purpose: Genuine vehicle-specific OpenStreetMap routing provider using Valhalla
 * (valhalla1.openstreetmap.de/route) with vehicle-isolated + evidence-versioned caching.
 * Use cases: Retrieves multiple genuine candidate routes using vehicle-specific Valhalla
 * costing profiles (motorcycle, auto, bus, truck) and converts them into a unified
 * candidate structure for Overpass OSM attribute enrichment and vehicle compatibility ranking.
 */

import type { LatLngPoint } from '../../shared/navigationTypes';
import type { VehicleType } from '../../shared/roadTypes';
import { logInfo, logWarn } from '../utils/logger';
import type { OsrmRoute, OsrmStep } from './osmRoutingProvider';
import { getVehicleRoutingProfile } from './vehicleProfiles';

const USER_AGENT = 'RouteRightAI/2.0 (Vehicle-Accessibility-Intelligence-POC)';

interface ValhallaManeuver {
  type?: number;
  instruction?: string;
  street_names?: string[];
  length?: number; // km
  time?: number; // seconds
  begin_shape_index?: number;
  end_shape_index?: number;
}

interface ValhallaLeg {
  shape: string;
  summary: {
    length: number; // km
    time: number; // seconds
  };
  maneuvers?: ValhallaManeuver[];
}

interface ValhallaTrip {
  summary: {
    length: number; // km
    time: number; // seconds
  };
  legs: ValhallaLeg[];
}

interface ValhallaApiResponse {
  trip?: ValhallaTrip;
  alternates?: Array<{ trip?: ValhallaTrip }>;
}

/**
 * Decodes Valhalla's Google-encoded polyline (precision 6 by default) into LatLngPoint[].
 */
export function decodeValhallaPolyline(encoded: string, precision: number = 6): LatLngPoint[] {
  const factor = Math.pow(10, precision);
  const points: LatLngPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push({
      lat: Number((lat / factor).toFixed(6)),
      lng: Number((lng / factor).toFixed(6)),
    });
  }
  return points;
}

function convertValhallaTripToCandidate(trip: ValhallaTrip): OsrmRoute {
  const allCoords: [number, number][] = [];
  const allSteps: OsrmStep[] = [];
  const mainRoads: string[] = [];

  for (const leg of trip.legs ?? []) {
    const decoded = decodeValhallaPolyline(leg.shape, 6);
    for (const pt of decoded) {
      allCoords.push([pt.lng, pt.lat]);
    }

    for (const m of leg.maneuvers ?? []) {
      const roadName = m.street_names?.[0] ?? '';
      if (roadName && mainRoads.length < 2 && !mainRoads.includes(roadName)) {
        mainRoads.push(roadName);
      }
      const beginIdx = Math.max(0, Math.min(decoded.length - 1, m.begin_shape_index ?? 0));
      const endIdx = Math.max(beginIdx, Math.min(decoded.length - 1, m.end_shape_index ?? beginIdx));
      const stepPts = decoded.slice(beginIdx, endIdx + 1).map((p): [number, number] => [p.lng, p.lat]);
      const startPt = decoded[beginIdx];

      allSteps.push({
        name: roadName || m.instruction || 'Road segment',
        distance: Math.round((m.length ?? 0) * 1000),
        duration: Math.round(m.time ?? 0),
        maneuver: {
          type: m.instruction ? 'turn' : 'continue',
          modifier: m.instruction,
          location: startPt ? [startPt.lng, startPt.lat] : undefined,
        },
        geometry: stepPts.length > 0 ? { type: 'LineString', coordinates: stepPts } : undefined,
      });
    }
  }

  return {
    distance: Math.round((trip.summary?.length ?? 0) * 1000),
    duration: Math.round(trip.summary?.time ?? 0),
    geometry: {
      type: 'LineString',
      coordinates: allCoords,
    },
    legs: [
      {
        summary: mainRoads.join(', ') || 'Valhalla OSM Route',
        distance: Math.round((trip.summary?.length ?? 0) * 1000),
        duration: Math.round(trip.summary?.time ?? 0),
        steps: allSteps,
      },
    ],
  };
}

/**
 * Computes a deterministic, vehicle-isolated + evidence-versioned routing cache key.
 */
export function buildVehicleRouteCacheKey(params: {
  vehicle: VehicleType;
  origin: LatLngPoint;
  destination: LatLngPoint;
  evidenceVersion: string;
}): string {
  return [
    params.vehicle,
    `${params.origin.lat.toFixed(5)},${params.origin.lng.toFixed(5)}`,
    `${params.destination.lat.toFixed(5)},${params.destination.lng.toFixed(5)}`,
    params.evidenceVersion,
  ].join('::');
}

const valhallaCache = new Map<string, { routes: OsrmRoute[]; profileLabel: string; cachedAt: number }>();
const VALHALLA_CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes

/**
 * Retrieves multiple genuine vehicle-specific candidate routes from Valhalla OpenStreetMap
 * using the selected vehicle's costing profile (`motorcycle`, `auto`, `bus`, `truck`).
 */
export async function fetchValhallaVehicleRoutes(params: {
  vehicle: VehicleType;
  origin: LatLngPoint;
  destination: LatLngPoint;
}): Promise<{ routes: OsrmRoute[]; profileUsed: string }> {
  const profile = getVehicleRoutingProfile(params.vehicle);
  const profileUsed = `valhalla:${profile.valhallaCosting}`;
  const cacheKey = buildVehicleRouteCacheKey({
    vehicle: params.vehicle,
    origin: params.origin,
    destination: params.destination,
    evidenceVersion: profileUsed,
  });

  const cached = valhallaCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < VALHALLA_CACHE_TTL_MS) {
    return { routes: cached.routes, profileUsed: cached.profileLabel };
  }

  const body = {
    locations: [
      { lat: params.origin.lat, lon: params.origin.lng },
      { lat: params.destination.lat, lon: params.destination.lng },
    ],
    costing: profile.valhallaCosting,
    costing_options: profile.valhallaCostingOptions,
    alternates: 2,
    units: 'kilometers',
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch('https://valhalla1.openstreetmap.de/route', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Valhalla HTTP ${res.status}`);
    }

    const json = (await res.json()) as ValhallaApiResponse;
    const trips: ValhallaTrip[] = [];
    if (json.trip) trips.push(json.trip);
    for (const alt of json.alternates ?? []) {
      if (alt.trip) trips.push(alt.trip);
    }

    const routes = trips.map(convertValhallaTripToCandidate);
    logInfo('fetchValhallaVehicleRoutes', 'Retrieved vehicle-specific Valhalla candidate routes', {
      vehicle: params.vehicle,
      costing: profile.valhallaCosting,
      candidateCount: routes.length,
      primaryKm: routes[0] ? Number((routes[0].distance / 1000).toFixed(2)) : 0,
    });

    if (routes.length > 0) {
      if (valhallaCache.size > 150) {
        const oldest = valhallaCache.keys().next().value;
        if (oldest) valhallaCache.delete(oldest);
      }
      valhallaCache.set(cacheKey, { routes, profileLabel: profileUsed, cachedAt: Date.now() });
    }

    return { routes, profileUsed };
  } catch (error) {
    logWarn('fetchValhallaVehicleRoutes', 'Valhalla routing unavailable; will fallback to OSRM', {
      vehicle: params.vehicle,
      reason: error instanceof Error ? error.message : String(error),
    });
    return { routes: [], profileUsed };
  } finally {
    clearTimeout(timer);
  }
}
