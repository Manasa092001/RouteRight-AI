/**
 * Purpose: Clearly labelled demonstration road network graph for Phase 3 Vehicle-Aware Navigation.
 * Use cases: Supplies a deterministic multi-corridor road graph rendered on Leaflet when
 * Google Maps JavaScript API / Routes API credentials are unavailable, enabling real
 * vehicle-dependent pathfinding, bottleneck detection, live evidence re-ranking, and
 * emergency last-mile staging demonstrations without fabricating live map telemetry.
 */

import type {
  DemoScenarioPreset,
  LatLngPoint,
  RoadNetworkNode,
  RoadNetworkSegment,
} from '../../shared/navigationTypes';

export const DEMO_NETWORK_LABEL =
  'Metro District Demonstration Road Network (Sample Graph Data)';

export const DEMO_DATA_DISCLAIMER =
  'Demonstration Road Network: Routes, distances, and estimated travel times are computed dynamically on a sample road graph rendered with Leaflet and OpenStreetMap tiles because Google Maps Routes API credentials are not configured. Never treat demonstration estimates as live turn-by-turn traffic guidance.';

const BASELINE_VERIFIED_ISO = new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(); // 6h ago

export const DEMO_ROAD_NODES: readonly RoadNetworkNode[] = [
  {
    id: 'central-hub',
    name: 'Central Transit Hub',
    area: 'West Metro Core',
    kind: 'hub',
    coordinates: { lat: 12.9716, lng: 77.5946 },
    description: 'Primary transit interchange and multi-vehicle starting point.',
  },
  {
    id: 'old-market-sq',
    name: 'Old Market Square',
    area: 'Historic Bazaar',
    kind: 'market',
    coordinates: { lat: 12.9752, lng: 77.6038 },
    description: 'Dense bazaar junction feeding the narrow Old Market Lane shortcut.',
  },
  {
    id: 'canal-west',
    name: 'Canal West Junction',
    area: 'Midtown Canal',
    kind: 'junction',
    coordinates: { lat: 12.9672, lng: 77.6042 },
    description: 'Midtown approach leading onto Old Canal Bridge Avenue.',
  },
  {
    id: 'north-ring-gate',
    name: 'North Ring Interchange',
    area: 'Outer Ring Corridor',
    kind: 'junction',
    coordinates: { lat: 12.9824, lng: 77.6075 },
    description: 'Wide multi-lane ring road interchange suitable for heavy vehicles.',
  },
  {
    id: 'south-depot',
    name: 'South Industrial Bypass',
    area: 'Logistics Belt',
    kind: 'industrial',
    coordinates: { lat: 12.9612, lng: 77.6118 },
    description: 'Southern industrial connector currently experiencing partial roadwork.',
  },
  {
    id: 'civic-center',
    name: 'Civic Center Square',
    area: 'East Midtown',
    kind: 'civic',
    coordinates: { lat: 12.9718, lng: 77.6152 },
    description: 'Accessible wide staging square adjacent to the Heritage Old Town zone.',
  },
  {
    id: 'district-hospital',
    name: 'District General Hospital',
    area: 'Medical Quarter',
    kind: 'hospital',
    coordinates: { lat: 12.9738, lng: 77.6248 },
    description: 'Major regional hospital reachable via multiple arterial and local corridors.',
  },
  {
    id: 'heritage-clinic',
    name: 'Heritage Old Town Clinic',
    area: 'Walled Old Town',
    kind: 'clinic',
    coordinates: { lat: 12.9692, lng: 77.6176 },
    description:
      'Inner-lane community clinic connected only by a narrow walled alley — demonstrates last-mile access planning.',
  },
];

export const DEMO_ROAD_SEGMENTS: readonly RoadNetworkSegment[] = [
  // Corridor A: Shortest route via Old Market Narrow Lane (Motorcycle-friendly, incompatible with Car/Bus/Truck/Ambulance)
  {
    id: 'seg-hub-market',
    name: 'Station Feeder Road',
    fromNodeId: 'central-hub',
    toNodeId: 'old-market-sq',
    bidirectional: true,
    geometry: [
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.9736, lng: 77.5991 },
      { lat: 12.9752, lng: 77.6038 },
    ],
    distanceKm: 1.1,
    baseDurationMin: 4,
    roadClass: 'avenue',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Two-lane urban feeder road with paved shoulders.',
    baseRestrictions: [],
    baseHazards: [
      {
        category: 'parked_vehicles',
        title: 'Curbside market loading',
        severity: 'low',
        temporaryFactor: true,
        details: 'Occasional delivery stops near Old Market Square approach.',
      },
    ],
  },
  {
    id: 'seg-old-market-lane',
    name: 'Old Market Narrow Lane',
    fromNodeId: 'old-market-sq',
    toNodeId: 'civic-center',
    bidirectional: true,
    geometry: [
      { lat: 12.9752, lng: 77.6038 },
      { lat: 12.9741, lng: 77.6095 },
      { lat: 12.9718, lng: 77.6152 },
    ],
    distanceKm: 1.0,
    baseDurationMin: 4,
    roadClass: 'narrow_lane',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary:
      'Tight walled bazaar lane with permanent masonry bollards; easily navigated by motorcycles/scooters, tight for auto-rickshaws, physically impassable for cars, buses, trucks, and ambulances.',
    baseRestrictions: [
      {
        vehicleTypes: ['auto'],
        dimension: 'operational',
        status: 'amber',
        reason: 'Tight clearance between bazaar stalls and pedestrians; slow verification required.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
      {
        vehicleTypes: ['car', 'bus', 'truck', 'ambulance'],
        dimension: 'physical',
        status: 'red',
        reason:
          'Verified narrow walled passage with permanent bollards — physically too narrow for 4-wheel and heavy vehicles.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
    ],
    baseHazards: [
      {
        category: 'narrow_passage',
        title: 'Narrow walled bazaar passage',
        severity: 'high',
        temporaryFactor: false,
        details: 'Permanent masonry walls and shopfronts restrict width to two-wheeler/compact clearance.',
      },
    ],
  },

  // Corridor B: Medium-length Car-friendly route via Old Canal Bridge (Restricted for Bus & Truck)
  {
    id: 'seg-hub-canal',
    name: 'Midtown Canal Road',
    fromNodeId: 'central-hub',
    toNodeId: 'canal-west',
    bidirectional: true,
    geometry: [
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.9692, lng: 77.5994 },
      { lat: 12.9672, lng: 77.6042 },
    ],
    distanceKm: 1.2,
    baseDurationMin: 4,
    roadClass: 'avenue',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Standard two-lane paved urban avenue with clear sightlines.',
    baseRestrictions: [],
    baseHazards: [],
  },
  {
    id: 'seg-canal-bridge',
    name: 'Old Canal Bridge Avenue',
    fromNodeId: 'canal-west',
    toNodeId: 'civic-center',
    bidirectional: true,
    geometry: [
      { lat: 12.9672, lng: 77.6042 },
      { lat: 12.9694, lng: 77.6098 },
      { lat: 12.9718, lng: 77.6152 },
    ],
    distanceKm: 1.4,
    baseDurationMin: 5,
    roadClass: 'bridge',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary:
      'Paved two-lane canal bridge (Main Road): suitable for motorcycles, auto-rickshaws, and cars; posted heavy goods vehicle prohibition (hgv=no / 16.5 t limit) excludes trucks; tight bridge approach curves require moderate caution for buses and ambulances.',
    baseRestrictions: [
      {
        vehicleTypes: ['truck'],
        dimension: 'legal',
        status: 'red',
        reason:
          'Verified posted heavy goods vehicle prohibition (hgv=no) and 16.5 t bridge load limit — trucks are incompatible.',
        verifiedSource: 'Demonstration Municipal Restriction Record',
      },
      {
        vehicleTypes: ['bus'],
        dimension: 'operational',
        status: 'amber',
        reason:
          'Tight bridge approach curves and lane width require slow maneuvering and caution for long passenger buses.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
      {
        vehicleTypes: ['ambulance'],
        dimension: 'operational',
        status: 'amber',
        reason:
          'Bridge deck narrows slightly at approach curves; verify oncoming traffic clearance before emergency passage.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
    ],
    baseHazards: [
      {
        category: 'visible_restriction',
        title: 'Posted heavy-vehicle bridge restriction',
        severity: 'high',
        temporaryFactor: false,
        details: 'Verified municipal sign restricts buses and commercial trucks from crossing Old Canal Bridge.',
      },
    ],
  },

  // Corridor C: Wide Ring Road Arterial (Suitable for Bus, Truck, Ambulance, Car, Auto, Bike)
  {
    id: 'seg-hub-north-ring',
    name: 'North Ring Arterial West',
    fromNodeId: 'central-hub',
    toNodeId: 'north-ring-gate',
    bidirectional: true,
    geometry: [
      { lat: 12.9716, lng: 77.5946 },
      { lat: 12.9779, lng: 77.5988 },
      { lat: 12.9824, lng: 77.6075 },
    ],
    distanceKm: 2.1,
    baseDurationMin: 6,
    roadClass: 'arterial',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Wide divided multi-lane arterial suitable for all six motorized vehicle classes.',
    baseRestrictions: [],
    baseHazards: [],
  },
  {
    id: 'seg-north-ring-hospital',
    name: 'North Ring Hospital Boulevard',
    fromNodeId: 'north-ring-gate',
    toNodeId: 'district-hospital',
    bidirectional: true,
    geometry: [
      { lat: 12.9824, lng: 77.6075 },
      { lat: 12.9806, lng: 77.6175 },
      { lat: 12.9738, lng: 77.6248 },
    ],
    distanceKm: 2.2,
    baseDurationMin: 6,
    roadClass: 'arterial',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Wide arterial boulevard with dedicated hospital turning bay and clear sightlines.',
    baseRestrictions: [],
    baseHazards: [],
  },
  {
    id: 'seg-north-ring-civic',
    name: 'East Park Connector',
    fromNodeId: 'north-ring-gate',
    toNodeId: 'civic-center',
    bidirectional: true,
    geometry: [
      { lat: 12.9824, lng: 77.6075 },
      { lat: 12.9772, lng: 77.6122 },
      { lat: 12.9718, lng: 77.6152 },
    ],
    distanceKm: 1.5,
    baseDurationMin: 5,
    roadClass: 'connector',
    baselineVerified: false, // Intentionally unverified to demonstrate evidence coverage transparency!
    baselineSummary: 'Two-lane park connector — no recent verified road scan or field inspection on record.',
    baseRestrictions: [],
    baseHazards: [],
  },

  // Corridor D: South Industrial Bypass (Moderate roadwork / damaged surface)
  {
    id: 'seg-canal-south',
    name: 'South Industrial Link',
    fromNodeId: 'canal-west',
    toNodeId: 'south-depot',
    bidirectional: true,
    geometry: [
      { lat: 12.9672, lng: 77.6042 },
      { lat: 12.9636, lng: 77.6078 },
      { lat: 12.9612, lng: 77.6118 },
    ],
    distanceKm: 1.3,
    baseDurationMin: 5,
    roadClass: 'connector',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Wide industrial link road with active utility patching and uneven pavement.',
    baseRestrictions: [
      {
        vehicleTypes: ['bike', 'auto', 'car', 'bus', 'truck', 'ambulance'],
        dimension: 'operational',
        status: 'amber',
        reason: 'Uneven patched pavement and temporary utility cones require reduced speed.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
    ],
    baseHazards: [
      {
        category: 'road_damage',
        title: 'Utility excavation & rough surface',
        severity: 'moderate',
        temporaryFactor: true,
        details: 'Active drainage repair leaves uneven asphalt patches along the outer lane.',
      },
    ],
  },
  {
    id: 'seg-south-hospital',
    name: 'Medical South Avenue',
    fromNodeId: 'south-depot',
    toNodeId: 'district-hospital',
    bidirectional: true,
    geometry: [
      { lat: 12.9612, lng: 77.6118 },
      { lat: 12.9665, lng: 77.6201 },
      { lat: 12.9738, lng: 77.6248 },
    ],
    distanceKm: 2.1,
    baseDurationMin: 7,
    roadClass: 'avenue',
    baselineVerified: false, // Second unverified segment for realistic coverage metrics
    baselineSummary: 'Southern approach avenue — awaiting fresh visual scan or driver field verification.',
    baseRestrictions: [],
    baseHazards: [],
  },

  // Shared Hospital Approach from Civic Center
  {
    id: 'seg-civic-hospital',
    name: 'Hospital Main Approach',
    fromNodeId: 'civic-center',
    toNodeId: 'district-hospital',
    bidirectional: true,
    geometry: [
      { lat: 12.9718, lng: 77.6152 },
      { lat: 12.9729, lng: 77.6200 },
      { lat: 12.9738, lng: 77.6248 },
    ],
    distanceKm: 1.1,
    baseDurationMin: 4,
    roadClass: 'avenue',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary: 'Wide paved medical avenue with clear emergency access lane.',
    baseRestrictions: [],
    baseHazards: [],
  },

  // Last-mile Narrow Alley into Heritage Old Town Clinic
  {
    id: 'seg-temple-alley',
    name: 'Temple Courtyard Alley',
    fromNodeId: 'civic-center',
    toNodeId: 'heritage-clinic',
    bidirectional: true,
    geometry: [
      { lat: 12.9718, lng: 77.6152 },
      { lat: 12.9704, lng: 77.6165 },
      { lat: 12.9692, lng: 77.6176 },
    ],
    distanceKm: 0.35,
    baseDurationMin: 2,
    roadClass: 'alley',
    baselineVerified: true,
    baselineVerifiedAt: BASELINE_VERIFIED_ISO,
    baselineSummary:
      'Historic narrow stone alley leading to Heritage Old Town Clinic; passable by motorcycles, tight for auto-rickshaws, blocked by stone gateposts for cars, buses, trucks, and ambulances.',
    baseRestrictions: [
      {
        vehicleTypes: ['auto'],
        dimension: 'physical',
        status: 'amber',
        reason: 'Very tight stone gateposts; slow careful maneuvering and local verification needed.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
      {
        vehicleTypes: ['car', 'bus', 'truck', 'ambulance'],
        dimension: 'physical',
        status: 'red',
        reason:
          'Permanent historic stone gateposts prevent 4-wheel, heavy, and standard ambulance entry; stage at Civic Center Square.',
        verifiedSource: 'Demonstration Baseline Audit',
      },
    ],
    baseHazards: [
      {
        category: 'narrow_passage',
        title: 'Historic stone gateposts (narrow alley)',
        severity: 'high',
        temporaryFactor: false,
        details: 'Fixed masonry gateposts restrict entry beyond Civic Center Square.',
      },
      {
        category: 'sharp_turn',
        title: 'Blind courtyard bend',
        severity: 'moderate',
        temporaryFactor: false,
        details: '90-degree blind corner with high walls and pedestrian foot traffic.',
      },
    ],
  },
];

export const DEMO_SCENARIO_PRESETS: readonly DemoScenarioPreset[] = [
  {
    id: 'demo-motorcycle-shortcut',
    title: 'Motorcycle: Shorter Compatible Route',
    subtitle: 'Central Transit Hub → District General Hospital',
    vehicle: 'bike',
    originNodeId: 'central-hub',
    destinationNodeId: 'district-hospital',
    expectedHighlight:
      'Dynamically selects the shorter Old Market Narrow Lane corridor because motorcycles/scooters remain physically and legally compatible.',
  },
  {
    id: 'demo-car-wider-alt',
    title: 'Car / SUV: Wider Alternative',
    subtitle: 'Central Transit Hub → District General Hospital',
    vehicle: 'car',
    originNodeId: 'central-hub',
    destinationNodeId: 'district-hospital',
    expectedHighlight:
      'Excludes Old Market Narrow Lane and dynamically ranks Old Canal Bridge Avenue ahead of the longer Ring Road.',
  },
  {
    id: 'demo-bus-avoid-restriction',
    title: 'Bus / Truck: Avoids Restricted Bridge',
    subtitle: 'Central Transit Hub → District General Hospital',
    vehicle: 'bus',
    originNodeId: 'central-hub',
    destinationNodeId: 'district-hospital',
    expectedHighlight:
      'Excludes both Old Market Narrow Lane and the heavy-vehicle restricted Old Canal Bridge, routing via North Ring Arterial.',
  },
  {
    id: 'demo-ambulance-last-mile',
    title: 'Ambulance: Last-Mile Staging Point',
    subtitle: 'Central Transit Hub → Heritage Old Town Clinic',
    vehicle: 'ambulance',
    originNodeId: 'central-hub',
    destinationNodeId: 'heritage-clinic',
    expectedHighlight:
      'Flags Temple Courtyard Alley as inaccessible, reports verification required, and identifies Civic Center Square (0.35 km away) as a potential last-mile staging point.',
  },
];

/**
 * Computes the midpoint of a polyline segment for geographic evidence matching and map markers.
 */
export function getSegmentMidpoint(geometry: readonly LatLngPoint[]): LatLngPoint {
  if (geometry.length === 0) {
    return { lat: 12.9716, lng: 77.5946 };
  }
  const midIndex = Math.floor(geometry.length / 2);
  return geometry[midIndex];
}
