/**
 * Purpose: Configurable approximate motorized vehicle profiles for RouteRight AI 2.0.
 * Use cases: Maps each of the 6 user-facing motorized vehicle categories (never asking
 * users for manual dimensions) to genuine Valhalla routing costing profiles and
 * approximate physical/legal clearance thresholds for evaluating verified OSM tags.
 */

import type { VehicleType } from '../../shared/roadTypes';

export interface VehicleRoutingProfile {
  vehicle: VehicleType;
  label: string;
  valhallaCosting: 'motorcycle' | 'auto' | 'bus' | 'truck';
  valhallaCostingOptions: Record<string, Record<string, number | boolean>>;
  /** Approximate vehicle envelope used strictly against verified OSM maxwidth/maxheight/maxweight/width tags */
  approxWidthMeters: number;
  approxHeightMeters: number;
  approxWeightTonnes: number;
  /** Minimum comfortable total road width when OSM explicitly tags `width=` */
  minClearRoadWidthMeters: number;
  isHeavyVehicle: boolean;
  isEmergency: boolean;
  avoidsUnpaved: boolean;
}

export const VEHICLE_ROUTING_PROFILES: Record<VehicleType, VehicleRoutingProfile> = {
  bike: {
    vehicle: 'bike',
    label: 'Motorcycle / Scooter',
    valhallaCosting: 'motorcycle',
    valhallaCostingOptions: {
      motorcycle: {
        use_highways: 0.7,
        use_trails: 0.1,
      },
    },
    approxWidthMeters: 0.9,
    approxHeightMeters: 1.4,
    approxWeightTonnes: 0.25,
    minClearRoadWidthMeters: 1.6,
    isHeavyVehicle: false,
    isEmergency: false,
    avoidsUnpaved: false,
  },
  auto: {
    vehicle: 'auto',
    label: 'Auto-rickshaw',
    valhallaCosting: 'auto',
    valhallaCostingOptions: {
      auto: {
        use_highways: 0.35,
        use_tolls: 0.2,
        exclude_unpaved: true,
      },
    },
    approxWidthMeters: 1.4,
    approxHeightMeters: 1.85,
    approxWeightTonnes: 0.65,
    minClearRoadWidthMeters: 2.2,
    isHeavyVehicle: false,
    isEmergency: false,
    avoidsUnpaved: true,
  },
  car: {
    vehicle: 'car',
    label: 'Car / SUV',
    valhallaCosting: 'auto',
    valhallaCostingOptions: {
      auto: {
        use_highways: 0.85,
        exclude_unpaved: true,
      },
    },
    approxWidthMeters: 1.95,
    approxHeightMeters: 1.9,
    approxWeightTonnes: 2.2,
    minClearRoadWidthMeters: 2.8,
    isHeavyVehicle: false,
    isEmergency: false,
    avoidsUnpaved: true,
  },
  bus: {
    vehicle: 'bus',
    label: 'Bus',
    valhallaCosting: 'bus',
    valhallaCostingOptions: {
      bus: {
        height: 3.4,
        width: 2.55,
        length: 12.0,
        weight: 16.0,
        use_highways: 0.95,
      },
    },
    approxWidthMeters: 2.55,
    approxHeightMeters: 3.4,
    approxWeightTonnes: 16.0,
    minClearRoadWidthMeters: 3.5,
    isHeavyVehicle: true,
    isEmergency: false,
    avoidsUnpaved: true,
  },
  truck: {
    vehicle: 'truck',
    label: 'Truck',
    valhallaCosting: 'truck',
    valhallaCostingOptions: {
      truck: {
        height: 4.0,
        width: 2.55,
        length: 10.5,
        weight: 18.0,
        use_highways: 0.95,
      },
    },
    approxWidthMeters: 2.55,
    approxHeightMeters: 4.0,
    approxWeightTonnes: 18.0,
    minClearRoadWidthMeters: 3.6,
    isHeavyVehicle: true,
    isEmergency: false,
    avoidsUnpaved: true,
  },
  ambulance: {
    vehicle: 'ambulance',
    label: 'Ambulance',
    valhallaCosting: 'auto',
    valhallaCostingOptions: {
      auto: {
        use_highways: 0.9,
        exclude_unpaved: true,
        shortest: false,
      },
    },
    approxWidthMeters: 2.2,
    approxHeightMeters: 2.75,
    approxWeightTonnes: 3.8,
    minClearRoadWidthMeters: 3.2,
    isHeavyVehicle: false,
    isEmergency: true,
    avoidsUnpaved: true,
  },
};

export function getVehicleRoutingProfile(vehicle: VehicleType): VehicleRoutingProfile {
  return VEHICLE_ROUTING_PROFILES[vehicle];
}
