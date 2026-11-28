export type VehicleId = 'bike' | 'auto' | 'car' | 'bus' | 'truck' | 'ambulance';

export type RouteRating = 'Suitable' | 'Risky' | 'Unsuitable' | 'Uncertain';

export type ConfidenceLevel = 'Verified' | 'Likely' | 'Uncertain';

export type SupportedLanguageCode = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'mr' | 'ar';

export type EmergencyStage = 'inactive' | 'advance_warning' | 'proximity_alert' | 'cleared';

export type TrafficLight = 'green' | 'orange' | 'red';

export type DriverPlacement = 'ahead' | 'behind' | 'unrelated';

export interface LiveGpsFix {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
  isWatching: boolean;
}

export interface LanguageOption {
  code: SupportedLanguageCode;
  label: string;
  speech_lang: string;
  rtl: boolean;
}

export interface EmergencyCorridorSnapshot {
  corridor_id: string | null;
  active: boolean;
  targeted?: boolean;
  exclusion_reason?: string;
  placement?: DriverPlacement;
  demo_mode: boolean;
  stage: EmergencyStage;
  route_name: string;
  progress: number;
  ambulance_position: [number, number];
  driver_position: [number, number];
  distance_ahead_km: number;
  distance_label: string;
  eta_min: number;
  thresholds: {
    advance_warning_km: number;
    proximity_alert_km: number;
    disclaimer: string;
  };
  safety_notice: string;
  message: string;
  messages_by_language: Record<string, string>;
  updated_at: number;
}

export interface DecisionSignalSummary {
  question: string;
  value: string;
  confidence: number;
}

export interface RoadPhotoAnalysisResult {
  is_road_image: boolean;
  road_width_estimate: 'narrow' | 'medium' | 'wide';
  obstacles: string[];
  parking_on_road: boolean;
  suitability_by_vehicle: Record<VehicleId, RouteRating>;
  confidence: 'Likely' | 'Uncertain';
  reasoning: string;
  model_used?: string;
  decision_model_used?: string | null;
  decision_signals?: DecisionSignalSummary[];
  cached?: boolean;
}

export interface PlaceSuggestion {
  id: string;
  label: string;
  full_address: string;
  area: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  source?: string;
}

export interface VehicleOption {
  id: VehicleId;
  label: string;
  tagline: string;
  accent: string;
}

export interface RouteSegmentSummary {
  id: string;
  name: string;
  rating: RouteRating;
  confidence: ConfidenceLevel;
  measured_width_m?: number | null;
  measurement_status?: string;
  image_url?: string | null;
  road_width_estimate?: 'narrow' | 'medium' | 'wide' | null;
  ai_reasoning?: string | null;
  reason?: string;
  obstacles?: string[];
  parking_on_road?: boolean;
  analysis_source?: string;
  suitability_by_vehicle?: Record<VehicleId, RouteRating> | null;
}

export interface OsmEvidenceSummary {
  source: string;
  edge_count: number;
  matched_way_count: number;
  dominant_road_class: string;
  major_share_pct: number;
  minor_share_pct: number;
  restricted_use_edges: number;
  unpaved_edges: number;
  min_explicit_width_m?: number | null;
  min_maxwidth_m?: number | null;
  explicit_restrictions?: string[];
  sample_road_names?: string[];
}

export interface RouteManeuver {
  instruction: string;
  distance_km: number;
  duration_min: number;
  lat: number;
  lng: number;
  shape_index?: number;
}

export interface RouteItem {
  id: string;
  name: string;
  distance_km: number;
  duration_min: number;
  coordinates: [number, number][];
  maneuvers?: RouteManeuver[];
  rating: RouteRating;
  traffic_light?: TrafficLight;
  confidence: ConfidenceLevel;
  reason: string;
  coverage_pct: number;
  coverage_label: string;
  recommended: boolean;
  osm_evidence?: OsmEvidenceSummary | null;
  worst_segment?: RouteSegmentSummary | null;
  segments?: RouteSegmentSummary[];
}

export interface RoutesResponse {
  vehicle: VehicleId;
  vehicle_label: string;
  vehicle_profile_note?: string;
  start_label: string;
  destination_label: string;
  origin_coords?: [number, number] | null;
  destination_coords?: [number, number] | null;
  demo_mode: boolean;
  data_source: string;
  costing_profile?: string;
  routing_disclosure?: string;
  has_unsuitable: boolean;
  warning_message: string;
  coverage_notice: string;
  plausibility_warning: string;
  routes: RouteItem[];
  disclaimer: string;
}

export const VEHICLE_OPTIONS: VehicleOption[] = [
  {
    id: 'bike',
    label: 'Motorcycle',
    tagline: 'Motorized two-wheeler',
    accent: 'from-sky-500 to-cyan-500',
  },
  {
    id: 'auto',
    label: 'Auto-rickshaw',
    tagline: 'Three-wheeler',
    accent: 'from-amber-400 to-yellow-500',
  },
  {
    id: 'car',
    label: 'Car / SUV',
    tagline: 'Passenger car',
    accent: 'from-indigo-500 to-blue-600',
  },
  {
    id: 'bus',
    label: 'Bus',
    tagline: 'City or coach bus',
    accent: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'truck',
    label: 'Truck',
    tagline: 'Goods / heavy vehicle',
    accent: 'from-orange-500 to-amber-600',
  },
  {
    id: 'ambulance',
    label: 'Ambulance',
    tagline: 'Emergency response',
    accent: 'from-rose-600 to-red-600',
  },
];
