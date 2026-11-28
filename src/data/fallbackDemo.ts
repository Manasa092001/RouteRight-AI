import {
  PlaceSuggestion,
  RouteItem,
  RouteRating,
  RoutesResponse,
  VehicleId,
  VEHICLE_OPTIONS,
} from '../types';
import { DEMO_DEST_PLACE, DEMO_START_PLACE } from './indianPlaces';

export const DEMO_START = DEMO_START_PLACE.full_address;
export const DEMO_DESTINATION = DEMO_DEST_PLACE.full_address;

const RATING_ORDER: Record<RouteRating, number> = {
  Suitable: 0,
  Risky: 1,
  Uncertain: 2,
  Unsuitable: 3,
};

const NO_COVERAGE_BANNER =
  'Distance and time are live. Vehicle suitability data is not yet available for this area. Pilot coverage: Indiranagar–Ulsoor, Bengaluru.';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Fully offline client-side fallback.
 * Supports both the Indiranagar -> Ulsoor pilot demo AND any other Indian pair.
 */
export function buildOfflineFallbackResponse(
  vehicle: VehicleId,
  startPlace?: PlaceSuggestion | null,
  destPlace?: PlaceSuggestion | null
): RoutesResponse {
  const vehicleLabel =
    VEHICLE_OPTIONS.find((v) => v.id === vehicle)?.label ?? vehicle;

  const isPilotTrip =
    !startPlace ||
    !destPlace ||
    (haversineKm(startPlace.lat, startPlace.lng, DEMO_START_PLACE.lat, DEMO_START_PLACE.lng) < 1.2 &&
      haversineKm(destPlace.lat, destPlace.lng, DEMO_DEST_PLACE.lat, DEMO_DEST_PLACE.lng) < 1.2);

  if (!isPilotTrip && startPlace && destPlace) {
    const straightKm = Math.max(0.8, haversineKm(startPlace.lat, startPlace.lng, destPlace.lat, destPlace.lng));
    const roadKm1 = Math.round(straightKm * 1.22 * 10) / 10;
    const roadKm2 = Math.round(straightKm * 1.34 * 10) / 10;
    const avgSpeed = straightKm > 40 ? 55 : 26;
    const dur1 = Math.max(3, Math.round((roadKm1 / avgSpeed) * 60));
    const dur2 = Math.max(4, Math.round((roadKm2 / avgSpeed) * 60));

    const midLat = (startPlace.lat + destPlace.lat) / 2;
    const midLng = (startPlace.lng + destPlace.lng) / 2;
    const dLat = destPlace.lat - startPlace.lat;
    const dLng = destPlace.lng - startPlace.lng;

    const routes: RouteItem[] = [
      {
        id: 'offline-route-1',
        name: 'Primary Route (Offline Estimate)',
        distance_km: roadKm1,
        duration_min: dur1,
        coordinates: [
          [startPlace.lat, startPlace.lng],
          [midLat + dLng * 0.08, midLng - dLat * 0.08],
          [destPlace.lat, destPlace.lng],
        ],
        rating: 'Uncertain',
        confidence: 'Uncertain',
        reason:
          'No local road-width measurements or imagery yet for this route. Check road conditions and clearances before travelling.',
        coverage_pct: 0,
        coverage_label: 'No local data',
        recommended: true,
      },
      {
        id: 'offline-route-2',
        name: 'Alternative Route (Offline Estimate)',
        distance_km: roadKm2,
        duration_min: dur2,
        coordinates: [
          [startPlace.lat, startPlace.lng],
          [midLat - dLng * 0.1, midLng + dLat * 0.1],
          [destPlace.lat, destPlace.lng],
        ],
        rating: 'Uncertain',
        confidence: 'Uncertain',
        reason:
          'No local road-width measurements or imagery yet for this route. Check road conditions and clearances before travelling.',
        coverage_pct: 0,
        coverage_label: 'No local data',
        recommended: false,
      },
    ];

    const longTripWarning =
      (vehicle === 'auto' || vehicle === 'bike' || vehicle === 'ambulance') &&
      Math.max(roadKm1, roadKm2) > 500
        ? 'This looks like a long trip. Check your start and destination.'
        : '';

    return {
      vehicle,
      vehicle_label: vehicleLabel,
      start_label: startPlace.full_address,
      destination_label: destPlace.full_address,
      demo_mode: true,
      data_source: 'offline_estimate',
      has_unsuitable: false,
      warning_message: '',
      coverage_notice: NO_COVERAGE_BANNER,
      plausibility_warning: longTripWarning,
      routes,
      disclaimer: 'Ratings are AI estimates, not guarantees. Always use your judgement.',
    };
  }

  const baseRoutes = [
    {
      id: 'route-a-5th-cross',
      name: 'Via 5th Cross & CMH Inner Lane',
      distance_km: 2.6,
      duration_min: 8,
      coverage_pct: 100,
      coverage_label: 'Data coverage: 100%',
      coordinates: [
        [12.9784, 77.6408],
        [12.9776, 77.6382],
        [12.9771, 77.6355],
        [12.9778, 77.6326],
        [12.9789, 77.6295],
        [12.9798, 77.6261],
        [12.9808, 77.6232],
        [12.9817, 77.6203],
      ] as [number, number][],
    },
    {
      id: 'route-b-old-madras',
      name: 'Via 100ft Rd & Old Madras Rd',
      distance_km: 3.3,
      duration_min: 10,
      coverage_pct: 100,
      coverage_label: 'Data coverage: 100%',
      coordinates: [
        [12.9784, 77.6408],
        [12.9815, 77.6406],
        [12.9844, 77.6402],
        [12.9852, 77.6358],
        [12.9849, 77.6312],
        [12.9841, 77.6268],
        [12.9830, 77.6230],
        [12.9817, 77.6203],
      ] as [number, number][],
    },
    {
      id: 'route-c-12th-main',
      name: 'Via 12th Main & Double Road',
      distance_km: 3.0,
      duration_min: 11,
      coverage_pct: 75,
      coverage_label: 'Data coverage: 75%',
      coordinates: [
        [12.9784, 77.6408],
        [12.9752, 77.6401],
        [12.9736, 77.6372],
        [12.9742, 77.6331],
        [12.9756, 77.6290],
        [12.9774, 77.6252],
        [12.9796, 77.6224],
        [12.9817, 77.6203],
      ] as [number, number][],
    },
  ];

  const evaluated: RouteItem[] = baseRoutes.map((route) => {
    if (route.id === 'route-a-5th-cross') {
      if (vehicle === 'bike' || vehicle === 'auto') {
        return {
          ...route,
          rating: 'Suitable',
          confidence: 'Verified',
          reason: `Shortest path via 5th Cross; measured ~3.2 m stretch fits a ${vehicleLabel.toLowerCase()}.`,
          recommended: false,
        };
      }
      if (vehicle === 'car') {
        return {
          ...route,
          rating: 'Suitable',
          confidence: 'Likely',
          reason: 'Shortest path via 5th Cross; tight near parked vehicles, passable for a car with care.',
          recommended: false,
        };
      }
      if (vehicle === 'ambulance') {
        return {
          ...route,
          rating: 'Unsuitable',
          confidence: 'Verified',
          reason: 'Narrow stretch on 5th Cross (~3.2 m); an ambulance may get blocked by oncoming traffic.',
          recommended: false,
        };
      }
      return {
        ...route,
        rating: 'Unsuitable',
        confidence: 'Verified',
        reason: `Narrow stretch on 5th Cross (~3.2 m), a ${vehicleLabel.toLowerCase()} may not pass.`,
        recommended: false,
      };
    }

    if (route.id === 'route-b-old-madras') {
      return {
        ...route,
        rating: 'Suitable',
        confidence: 'Verified',
        reason:
          vehicle === 'ambulance'
            ? 'Wide verified arterial road on Old Madras Rd (~9.5 m); clearer corridor — verify before use.'
            : 'Wide, verified arterial road via 100ft Rd & Old Madras Rd (~9.5 m).',
        recommended: false,
      };
    }

    if (vehicle === 'bike' || vehicle === 'auto') {
      return {
        ...route,
        rating: 'Suitable',
        confidence: 'Likely',
        reason: 'Moderate road on 12th Main; watch for roadside parked cars.',
        recommended: false,
      };
    }
    return {
      ...route,
      rating: 'Risky',
      confidence: 'Likely',
      reason:
        vehicle === 'ambulance'
          ? 'Roadside parking on 12th Main can slow emergency passage; avoid when a wider route exists.'
          : `Frequent parked cars on 12th Main leave tight clearance for a ${vehicleLabel.toLowerCase()}.`,
      recommended: false,
    };
  });

  evaluated.sort(
    (a, b) =>
      RATING_ORDER[a.rating] - RATING_ORDER[b.rating] ||
      a.duration_min - b.duration_min
  );
  if (evaluated.length > 0) {
    evaluated[0].recommended = true;
  }

  const hasUnsuitable = evaluated.some((r) => r.rating === 'Unsuitable');

  return {
    vehicle,
    vehicle_label: vehicleLabel,
    start_label: startPlace?.full_address || DEMO_START,
    destination_label: destPlace?.full_address || DEMO_DESTINATION,
    demo_mode: true,
    data_source: 'offline_demo_bundle',
    has_unsuitable: hasUnsuitable,
    warning_message: hasUnsuitable
      ? `Warning: One or more routes contain an Unsuitable stretch for a ${vehicleLabel}. Check the ratings below before starting your trip.`
      : '',
    coverage_notice: '',
    plausibility_warning: '',
    routes: evaluated,
    disclaimer: 'Ratings are AI estimates, not guarantees. Always use your judgement.',
  };
}
