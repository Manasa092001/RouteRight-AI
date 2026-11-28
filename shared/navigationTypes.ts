/**
 * Purpose: Shared TypeScript types and Zod schemas for Phase 3 Vehicle-Aware Navigation.
 * Use cases: Strictly types the demonstration road graph, evidence matching, predictive
 * bottleneck detection, last-mile accessibility, deterministic route scoring, and
 * Gemini-generated route accessibility explanations across server and client.
 */

import { z } from 'zod';
import type { EvidenceConfidence } from './evidenceTypes';
import type {
  AccessibilityStatus,
  HazardCategory,
  HazardSeverity,
  VehicleType,
} from './roadTypes';

export type RoutingProviderMode =
  | 'valhalla_osm'
  | 'osm_osrm'
  | 'demonstration_graph'
  | 'google_maps_routes';

export type EvidenceFreshness = 'fresh' | 'recent' | 'aging' | 'stale' | 'unverified';

export type RouteRecommendationStatus =
  | 'recommended'
  | 'alternative'
  | 'not_recommended'
  | 'caution'
  | 'excluded';

/** Strict Traffic Light Accessibility Protocol: Green (#22C55E), Orange (#F59E0B), Red (#EF4444) */
export type TrafficLightColor = 'green' | 'orange' | 'red';

export type RouteMapColor = 'green' | 'orange' | 'red';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface RoadNetworkNode {
  id: string;
  name: string;
  area: string;
  kind: 'hub' | 'hospital' | 'clinic' | 'market' | 'industrial' | 'civic' | 'junction';
  coordinates: LatLngPoint;
  description: string;
}

export interface SegmentBaseRestriction {
  vehicleTypes: VehicleType[];
  dimension: 'physical' | 'legal' | 'operational';
  status: AccessibilityStatus;
  reason: string;
  verifiedSource: string;
}

export interface SegmentBaseHazard {
  category: HazardCategory;
  title: string;
  severity: HazardSeverity;
  temporaryFactor: boolean;
  details: string;
}

export interface RoadNetworkSegment {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  bidirectional: boolean;
  /** Demonstration network polyline coordinates for Leaflet map rendering. */
  geometry: LatLngPoint[];
  /** Demonstration segment length in kilometers (explicitly labelled as demonstration data). */
  distanceKm: number;
  /** Demonstration estimated travel time in minutes under normal flow. */
  baseDurationMin: number;
  roadClass: 'arterial' | 'avenue' | 'connector' | 'narrow_lane' | 'bridge' | 'alley';
  /** Whether baseline road intelligence has been verified for this demonstration segment. */
  baselineVerified: boolean;
  baselineVerifiedAt?: string;
  baselineSummary: string;
  baseRestrictions: SegmentBaseRestriction[];
  baseHazards: SegmentBaseHazard[];
}

export interface MatchedRoadEvidence {
  sourceType: 'ai_scan' | 'human_feedback' | 'field_report' | 'baseline_network';
  recordId: string;
  label: string;
  matchedBy: 'coordinates_corroborated' | 'coordinates_advisory' | 'road_label' | 'baseline';
  matchConfidence: 'verified_corroborated' | 'proximity_advisory' | 'baseline';
  distanceMeters?: number;
  recordedAt: string;
  freshness: EvidenceFreshness;
  vehicleStatus: AccessibilityStatus;
  summary: string;
  modelsUsed?: string[];
  temporaryCondition?: boolean;
}

export interface BottleneckWarning {
  id: string;
  segmentId: string;
  segmentName: string;
  category: HazardCategory;
  severity: HazardSeverity;
  title: string;
  description: string;
  temporaryFactor: boolean;
  coordinates: LatLngPoint;
  affectedVehicles: VehicleType[];
  source: 'baseline_network' | 'ai_scan' | 'human_feedback' | 'field_report';
  ambulanceSpecificNote?: string;
}

export interface SegmentEvaluation {
  segmentId: string;
  segmentName: string;
  fromNodeId: string;
  toNodeId: string;
  roadClass: RoadNetworkSegment['roadClass'];
  distanceKm: number;
  durationMin: number;
  geometry: LatLngPoint[];
  physicalStatus: AccessibilityStatus;
  legalStatus: AccessibilityStatus;
  operationalStatus: AccessibilityStatus;
  effectiveStatus: AccessibilityStatus;
  excludedForVehicle: boolean;
  exclusionReason?: string;
  evidenceFreshness: EvidenceFreshness;
  isVerified: boolean;
  matchedEvidence: MatchedRoadEvidence[];
  bottlenecks: BottleneckWarning[];
  penaltyScore: number;
}

export interface RouteScoreBreakdown {
  baseTravelCost: number;
  physicalPenalty: number;
  legalPenalty: number;
  operationalHazardPenalty: number;
  freshnessPenalty: number;
  uncertaintyPenalty: number;
  totalCompositeCost: number;
  suitabilityScore: number; // 0 to 100 (higher is better)
}

export interface RouteTurnStep {
  instruction: string;
  roadName: string;
  distanceKm: number;
  durationMin: number;
  maneuverType?: string;
}

export interface ExternalNavigationLinks {
  openStreetMapUrl: string;
  externalMapsHandoffUrl: string;
  googleMapsWarning: string;
}

export interface PlaceCandidate {
  id: string;
  name: string;
  displayName: string;
  area: string;
  coordinates: LatLngPoint;
  provider: 'google_places' | 'photon_osm' | 'nominatim_osm' | 'coordinates' | 'google_maps_link';
  matchQuality: 'exact' | 'partial' | 'area_fallback';
  matchedQuery: string;
  postalCode?: string;
}

export interface PlaceSearchResponse {
  query: string;
  normalizedQueriesTried: string[];
  providerUsed: 'google_places' | 'osm_photon_nominatim' | 'coordinates';
  candidates: PlaceCandidate[];
  fallbackNotice?: string;
}

export interface ImportedMapLinkResponse {
  originalUrl: string;
  resolvedUrl: string;
  extractionStatus: 'exact_coordinates' | 'place_candidates' | 'needs_pin_confirmation';
  extractedPlaceName?: string;
  extractedCoordinates?: LatLngPoint;
  candidates: PlaceCandidate[];
  message: string;
}

export interface CandidateRouteEvaluation {
  routeId: string;
  corridorName: string;
  rank: number | null; // null if excluded
  isRecommended?: boolean;
  accessibilityStatus?: TrafficLightColor;
  evidenceConfidence?: EvidenceConfidence;
  evidenceConfidenceNote?: string;
  classificationReason?: string;
  supportingEvidence?: string[];
  distanceMeters?: number;
  estimatedDurationSeconds?: number;
  trafficDataAvailable?: boolean;
  sourceProvenance?: string[];
  status: RouteRecommendationStatus;
  mapColor?: RouteMapColor;
  notRecommendedReason?: string;
  excluded: boolean;
  exclusionReasons: string[];
  nodeIds: string[];
  nodeNames: string[];
  segments: SegmentEvaluation[];
  geometry: LatLngPoint[];
  totalDistanceKm: number;
  estimatedDurationMin: number;
  evidenceCoveragePercent: number;
  verifiedSegmentCount: number;
  unverifiedSegmentCount: number;
  unverifiedSegments: string[];
  bottlenecks: BottleneckWarning[];
  scoreBreakdown: RouteScoreBreakdown;
  preferredOverAlternativeSummary?: string;
  safetyWarnings: string[];
  /** Clearly separated provenance lists */
  verifiedRestrictions?: string[];
  aiPredictions?: string[];
  unknownConditions?: string[];
  osmAttributesSummary?: {
    waysInspected: number;
    roadClasses: string[];
    surfaces: string[];
    recordedTagsFound: string[];
    missingAttributes: string[];
  };
  routingProfileUsed?: string;
  turnByTurnSteps?: RouteTurnStep[];
  externalNavigationLinks?: ExternalNavigationLinks;
}

export interface LastMileAccessPoint {
  nodeId: string;
  nodeName: string;
  area: string;
  coordinates: LatLngPoint;
  remainingDistanceKm: number;
  approachRouteId: string;
  approachCorridorName: string;
  approachDistanceKm: number;
  approachDurationMin: number;
  reason: string;
  verificationNotice: string;
}

export interface RouteGeminiExplanation {
  source: 'gemini-4-neon' | 'deterministic_fallback';
  modelName: string;
  summary: string;
  whyPreferred: string;
  keyWarnings: string[];
  verificationChecklist: string[];
  generatedAt: string;
  fallbackReason?: string;
}

export interface DemoScenarioPreset {
  id: string;
  title: string;
  subtitle: string;
  vehicle: VehicleType;
  originNodeId: string;
  destinationNodeId: string;
  expectedHighlight: string;
}

export interface NavigationNetworkResponse {
  providerMode: RoutingProviderMode;
  googleMapsConfigured: boolean;
  networkLabel: string;
  dataDisclaimer: string;
  nodes: RoadNetworkNode[];
  segments: RoadNetworkSegment[];
  demoScenarios: DemoScenarioPreset[];
}

export interface NavigationRouteResponse {
  providerMode: RoutingProviderMode;
  googleMapsConfigured: boolean;
  networkLabel: string;
  dataDisclaimer: string;
  vehicle: VehicleType;
  origin: RoadNetworkNode;
  destination: RoadNetworkNode;
  originInputMode: 'selected_node' | 'current_location' | 'manual_text';
  userSuppliedStartCoords?: LatLngPoint;
  verificationRequired: boolean;
  verificationReason?: string;
  providerLimitationsNote?: string;
  routingProfileUsed?: string;
  recommendedRoute: CandidateRouteEvaluation | null;
  candidateRoutes: CandidateRouteEvaluation[];
  excludedRoutes: CandidateRouteEvaluation[];
  allBottlenecks: BottleneckWarning[];
  ambulanceGuidance?: {
    mandatorySafetyNotice: string;
    bottleneckWarnings: BottleneckWarning[];
    alternativeApproaches: string[];
  };
  lastMileAccessPoints: LastMileAccessPoint[];
  intelligenceSummary: {
    aiObservationsConsidered: number;
    humanFeedbackConsidered: number;
    fieldReportsConsidered: number;
    matchedRecordsCount: number;
  };
  explanation: RouteGeminiExplanation;
  timingMs?: {
    geocodingMs: number;
    routingMs: number;
    evidenceEnrichmentMs: number;
    geminiExplanationMs: number;
    totalMs: number;
  };
  computedAt: string;
}

export const NavigationRouteRequestSchema = z.object({
  vehicle: z.enum(['bike', 'auto', 'car', 'bus', 'truck', 'ambulance']),
  routingMode: z.enum(['auto', 'real_world_osm', 'demonstration']).optional().default('auto'),
  originNodeId: z.string().trim().min(1).max(80).optional(),
  originText: z.string().trim().max(160).optional(),
  originCoordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  destinationNodeId: z.string().trim().min(1).max(80).optional(),
  destinationText: z.string().trim().max(260).optional(),
  destinationCoordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  includeGeminiExplanation: z.boolean().optional().default(true),
  language: z.string().trim().min(2).max(40).optional(),
});

export type NavigationRouteRequest = z.infer<typeof NavigationRouteRequestSchema>;
