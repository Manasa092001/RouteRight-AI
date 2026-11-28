/**
 * Purpose: Real-world OpenStreetMap (Nominatim + OSRM) candidate route provider and
 * Vehicle Accessibility Intelligence Layer evaluator for RouteRight AI 2.0.
 * Use cases: Retrieves real-world candidate routes from authorized OpenStreetMap-based
 * services without scraping Google Maps, evaluates each route's road attributes against
 * the selected motorized vehicle category, overlays corroborated Road Intelligence
 * (AI scans, human feedback, field reports), clearly separates Verified Restrictions vs.
 * AI Predictions vs. Unknown Conditions, and generates turn-by-turn steps + handoff links.
 */

import { deriveEvidenceConfidence } from '../../shared/evidenceTypes';
import type {
  BottleneckWarning,
  CandidateRouteEvaluation,
  ExternalNavigationLinks,
  LatLngPoint,
  RoadNetworkNode,
  RouteTurnStep,
  SegmentEvaluation,
} from '../../shared/navigationTypes';
import type {
  AccessibilityStatus,
  RoadIntelligenceSnapshot,
  VehicleType,
} from '../../shared/roadTypes';
import {
  getLatestHumanCorrectionsByVehicle,
  MANDATORY_AMBULANCE_NOTICE,
} from '../../shared/roadValidation';
import { logInfo, logWarn } from '../utils/logger';
import {
  evaluateOsmAttributesForVehicle,
  type OsmWayAttributeRecord,
} from './overpassAttributeService';
import {
  classifyEvidenceFreshness,
  COORDINATE_MATCH_RADIUS_METERS,
  haversineDistanceMeters,
  type ComputeVehicleRoutesResult,
} from './vehicleRoutingEngine';

export const VALHALLA_NETWORK_LABEL =
  'Valhalla OpenStreetMap Vehicle-Specific Routing + Overpass Road Attributes';

export const OSM_NETWORK_LABEL =
  'OpenStreetMap Real-World Routing (OSRM Fallback + Overpass Road Attributes)';

export const OSM_DATA_DISCLAIMER =
  'Standalone Proof of Concept: Candidate routes are retrieved using vehicle-specific OpenStreetMap routing profiles (Valhalla / OSRM) enriched with recorded Overpass OSM road attributes. Travel times are estimated free-flow durations (not live traffic-aware). Where OSM width/height/weight tags are unrecorded, RouteRight AI explicitly reports unknown conditions instead of fabricating dimensions.';

const NOMINATIM_USER_AGENT = 'RouteRightAI/2.0 (Vehicle-Accessibility-Intelligence-POC)';
const geocodeCache = new Map<string, { node: RoadNetworkNode; cachedAt: number }>();
const GEOCODE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

export interface OsrmStep {
  name?: string;
  ref?: string;
  distance: number; // meters
  duration: number; // seconds
  mode?: string;
  driving_side?: string;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number]; // [lng, lat]
  };
  geometry?: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

export interface OsrmLeg {
  summary?: string;
  distance: number;
  duration: number;
  steps?: OsrmStep[];
}

export interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  legs: OsrmLeg[];
}

/**
 * Geocodes a real-world place name or address using OpenStreetMap Nominatim.
 */
export async function geocodePlaceWithNominatim(query: string): Promise<RoadNetworkNode | null> {
  const cleaned = query.trim();
  if (!cleaned) return null;

  const key = cleaned.toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached && Date.now() - cached.cachedAt < GEOCODE_TTL_MS) {
    return cached.node;
  }

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(cleaned)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Nominatim HTTP ${res.status}`);
    }
    const items = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
      type?: string;
    }>;

    if (!Array.isArray(items) || items.length === 0) {
      return null;
    }

    const top = items[0];
    const parts = top.display_name.split(',').map((p) => p.trim());
    const node: RoadNetworkNode = {
      id: `osm-${top.place_id}`,
      name: parts[0] || cleaned,
      area: parts.slice(1, 3).join(', ') || 'OpenStreetMap Location',
      kind: 'hub',
      coordinates: {
        lat: Number(top.lat),
        lng: Number(top.lon),
      },
      description: top.display_name,
    };

    geocodeCache.set(key, { node, cachedAt: Date.now() });
    return node;
  } catch (error) {
    logWarn('geocodePlaceWithNominatim', 'Nominatim geocoding failed', {
      query: cleaned,
      reason: error instanceof Error ? error.message : String(error),
    });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches real-world candidate routes from OpenStreetMap's public OSRM routing engine.
 */
export async function fetchOsrmCandidateRoutes(
  origin: LatLngPoint,
  destination: LatLngPoint,
): Promise<OsrmRoute[]> {
  const coords = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?alternatives=3&steps=true&geometries=geojson&overview=full`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`OSRM HTTP ${res.status}`);
    }
    const data = (await res.json()) as { code?: string; routes?: OsrmRoute[] };
    if (data.code !== 'Ok' || !Array.isArray(data.routes)) {
      return [];
    }
    return data.routes;
  } catch (error) {
    logWarn('fetchOsrmCandidateRoutes', 'OSRM route retrieval failed', {
      reason: error instanceof Error ? error.message : String(error),
    });
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function buildStepInstruction(step: OsrmStep): string {
  // Valhalla maneuvers supply complete plain-English instructions in modifier
  if (step.maneuver?.modifier && step.maneuver.modifier.length > 16) {
    return step.maneuver.modifier;
  }
  const type = step.maneuver?.type ?? 'continue';
  const mod = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
  const road = step.name?.trim() || step.ref?.trim() || 'unnamed road';
  if (type === 'depart') return `Start on ${road}`;
  if (type === 'arrive') return `Arrive at destination via ${road}`;
  if (type === 'roundabout' || type === 'rotary') return `Enter roundabout onto ${road}`;
  return `${type.charAt(0).toUpperCase() + type.slice(1)}${mod} onto ${road}`;
}

export function buildExternalNavigationLinks(
  origin: LatLngPoint,
  destination: LatLngPoint,
  vehicle: VehicleType = 'car',
  routeGeometry: readonly LatLngPoint[] = [],
): ExternalNavigationLinks {
  const travelmode = vehicle === 'bike' ? 'two-wheeler' : 'driving';
  const params = new URLSearchParams({
    api: '1',
    origin: `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`,
    destination: `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`,
    travelmode,
  });

  // Sample up to 2 intermediate waypoints along the recommended route to approximate the corridor
  if (routeGeometry.length >= 6) {
    const wp1 = routeGeometry[Math.floor(routeGeometry.length * 0.35)];
    const wp2 = routeGeometry[Math.floor(routeGeometry.length * 0.7)];
    if (wp1 && wp2) {
      params.set(
        'waypoints',
        `${wp1.lat.toFixed(5)},${wp1.lng.toFixed(5)}|${wp2.lat.toFixed(5)},${wp2.lng.toFixed(5)}`,
      );
    }
  }

  return {
    openStreetMapUrl: `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${origin.lat}%2C${origin.lng}%3B${destination.lat}%2C${destination.lng}`,
    externalMapsHandoffUrl: `https://www.google.com/maps/dir/?${params.toString()}`,
    googleMapsWarning:
      'Google Maps may recalculate this route using its own live traffic. RouteRight AI custom vehicle restrictions are not enforced inside Google Maps.',
  };
}

/**
 * Classifies road cues from real-world OSM step names & maneuvers without fabricating
 * measurements or legal restrictions.
 */
function classifyOsmRoadCues(step: OsrmStep): {
  isNarrowCue: boolean;
  isBridgeOrTunnelCue: boolean;
  isHighwayOrArterialCue: boolean;
  isSharpTurn: boolean;
  isUnnamed: boolean;
} {
  const label = `${step.name ?? ''} ${step.ref ?? ''}`.toLowerCase();
  const isUnnamed = !label.trim();
  const isNarrowCue = /\b(alley|gali|galli|by-?lane|mews|court|passage|bazaar|narrow lane)\b/i.test(
    label,
  );
  const isBridgeOrTunnelCue = /\b(bridge|flyover|underpass|tunnel|overpass|viaduct)\b/i.test(label);
  const isHighwayOrArterialCue =
    /\b(nh\s?\d+|sh\s?\d+|highway|expressway|ring road|arterial|boulevard|blvd|avenue|ave|main road|freeway|motorway|i-\d+|us-\d+)\b/i.test(
      label,
    ) || Boolean(step.ref && step.ref.trim().length > 0);
  const isSharpTurn =
    step.maneuver?.modifier === 'sharp left' ||
    step.maneuver?.modifier === 'sharp right' ||
    step.maneuver?.modifier === 'uturn';

  return {
    isNarrowCue,
    isBridgeOrTunnelCue,
    isHighwayOrArterialCue,
    isSharpTurn,
    isUnnamed,
  };
}

/**
 * Evaluates real-world OSRM candidate routes through RouteRight AI's deterministic
 * Vehicle Accessibility Intelligence Layer, cleanly separating Verified Restrictions,
 * AI Predictions, and Unknown Conditions.
 */
export function evaluateRealWorldOsmRoutes(params: {
  vehicle: VehicleType;
  originNode: RoadNetworkNode;
  destinationNode: RoadNetworkNode;
  osrmRoutes: readonly OsrmRoute[];
  intelligence: RoadIntelligenceSnapshot;
  osmWaysByRoute?: readonly OsmWayAttributeRecord[][];
  routingProfileUsed?: string;
  nowMs?: number;
}): ComputeVehicleRoutesResult {
  const {
    vehicle,
    originNode,
    destinationNode,
    osrmRoutes,
    intelligence,
    osmWaysByRoute = [],
    routingProfileUsed = 'osrm:driving',
    nowMs = Date.now(),
  } = params;

  const isHeavyVehicle = vehicle === 'bus' || vehicle === 'truck';
  const isEmergency = vehicle === 'ambulance';
  const isCompact = vehicle === 'bike' || vehicle === 'auto';

  const matchedRecordIds = new Set<string>();
  const evaluatedRoutes: CandidateRouteEvaluation[] = [];

  osrmRoutes.forEach((osrmRoute, routeIndex) => {
    const geometry: LatLngPoint[] = osrmRoute.geometry.coordinates.map(([lng, lat]) => ({
      lat,
      lng,
    }));
    const steps = osrmRoute.legs.flatMap((leg) => leg.steps ?? []);
    const summaryName = osrmRoute.legs[0]?.summary?.trim();
    const corridorName = summaryName ? `Via ${summaryName}` : `Candidate Route ${routeIndex + 1}`;

    const totalDistanceKm = Number((osrmRoute.distance / 1000).toFixed(2));
    const estimatedDurationMin = Math.max(1, Math.round(osrmRoute.duration / 60));

    const verifiedRestrictions: string[] = [];
    const aiPredictions: string[] = [];
    const unknownConditions: string[] = [];
    const exclusionReasons: string[] = [];
    const bottlenecks: BottleneckWarning[] = [];
    const segments: SegmentEvaluation[] = [];
    const turnByTurnSteps: RouteTurnStep[] = [];

    let physicalPenalty = 0;
    let legalPenalty = 0;
    let operationalHazardPenalty = 0;
    let uncertaintyPenalty = 0;
    let verifiedCount = 0;

    // Group or inspect meaningful steps
    const meaningfulSteps = steps.filter((s) => s.distance >= 40 || s.maneuver?.type === 'arrive');
    const inspectedSteps = meaningfulSteps.length > 0 ? meaningfulSteps : steps;

    inspectedSteps.forEach((step, stepIdx) => {
      const roadName = step.name?.trim() || step.ref?.trim() || `Unnamed road segment #${stepIdx + 1}`;
      const stepDistKm = Number((step.distance / 1000).toFixed(2));
      const stepDurMin = Math.max(1, Math.round(step.duration / 60));
      const stepGeom: LatLngPoint[] =
        step.geometry?.coordinates?.map(([lng, lat]) => ({ lat, lng })) ??
        (step.maneuver?.location
          ? [{ lat: step.maneuver.location[1], lng: step.maneuver.location[0] }]
          : [originNode.coordinates]);
      const midpoint = stepGeom[Math.floor(stepGeom.length / 2)] ?? originNode.coordinates;

      turnByTurnSteps.push({
        instruction: buildStepInstruction(step),
        roadName,
        distanceKm: stepDistKm,
        durationMin: stepDurMin,
        maneuverType: step.maneuver?.type,
      });

      const cues = classifyOsmRoadCues(step);
      let physicalStatus: AccessibilityStatus = 'green';
      let legalStatus: AccessibilityStatus = 'green';
      let operationalStatus: AccessibilityStatus = 'green';
      let excludedForVehicle = false;
      let exclusionReason: string | undefined;
      let hasVerifiedEvidence = false;

      // 1. Check corroborated Road Intelligence (Field Reports & AI Scans + Human Overrides)
      const normalizedRoad = roadName.toLowerCase();
      for (const report of intelligence.fieldReports) {
        if (
          normalizedRoad.length >= 5 &&
          (report.roadLabel.toLowerCase().includes(normalizedRoad) ||
            normalizedRoad.includes(report.roadLabel.toLowerCase()))
        ) {
          hasVerifiedEvidence = true;
          matchedRecordIds.add(report.id);
          const st = report.vehicleGuidance[vehicle];
          if (st === 'red') {
            excludedForVehicle = true;
            physicalStatus = 'red';
            exclusionReason = `Community field report (${report.reportedBy}): ${report.fieldNotes}`;
            verifiedRestrictions.push(`${roadName}: ${exclusionReason}`);
          } else if (st === 'amber') {
            operationalStatus = 'amber';
            operationalHazardPenalty += 8;
            verifiedRestrictions.push(`${roadName}: Caution reported by ${report.reportedBy} — ${report.fieldNotes}`);
          }
        }
      }

      for (const obs of intelligence.aiObservations.filter((o) => o.aiResult.isRoadImage)) {
        const labelMatch =
          normalizedRoad.length >= 5 &&
          (obs.roadLabel.toLowerCase().includes(normalizedRoad) ||
            normalizedRoad.includes(obs.roadLabel.toLowerCase()));
        const coordMatch =
          obs.coordinates?.source === 'user_supplied' &&
          haversineDistanceMeters(
            { lat: obs.coordinates.latitude, lng: obs.coordinates.longitude },
            midpoint,
          ) <= COORDINATE_MATCH_RADIUS_METERS;

        if (!labelMatch && !coordMatch) continue;
        matchedRecordIds.add(obs.id);

        const humanOverride = getLatestHumanCorrectionsByVehicle(obs.id, intelligence.humanFeedback)[
          vehicle
        ];
        const aiItem = obs.aiResult.vehicleAssessments.find((v) => v.vehicle === vehicle);

        if (humanOverride && labelMatch) {
          hasVerifiedEvidence = true;
          if (humanOverride.correctedStatus === 'red') {
            excludedForVehicle = true;
            physicalStatus = 'red';
            exclusionReason = `Human verification (${humanOverride.contributorName}): ${humanOverride.supportingObservation}`;
            verifiedRestrictions.push(`${roadName}: ${exclusionReason}`);
          } else if (humanOverride.correctedStatus === 'amber') {
            operationalStatus = 'amber';
            operationalHazardPenalty += 7;
          }
        } else if (aiItem) {
          if (labelMatch) hasVerifiedEvidence = true;
          aiPredictions.push(
            `${roadName} (${obs.modelName}): ${aiItem.status.toUpperCase()} — ${aiItem.reason}`,
          );
          if (aiItem.status === 'red' && labelMatch) {
            excludedForVehicle = true;
            physicalStatus = 'red';
            exclusionReason = `AI Road Scan (${obs.modelName}): ${aiItem.reason}`;
          } else if (aiItem.status !== 'green') {
            operationalStatus = 'amber';
            operationalHazardPenalty += 6;
          }
        }
      }

      // 2. Evaluate real-world OSM road attributes per vehicle class (never fabricating legal bans)
      if (cues.isNarrowCue) {
        if (isHeavyVehicle || isEmergency) {
          physicalStatus = physicalStatus === 'red' ? 'red' : 'amber';
          physicalPenalty += isHeavyVehicle ? 16 : 12;
          bottlenecks.push({
            id: `osm-bn-${routeIndex}-${stepIdx}-narrow`,
            segmentId: `osm-seg-${routeIndex}-${stepIdx}`,
            segmentName: roadName,
            category: 'narrow_passage',
            severity: isHeavyVehicle ? 'high' : 'moderate',
            title: `Potential narrow local passage (${roadName})`,
            description: `OpenStreetMap road naming indicates a narrow lane/local passage; unverified width for ${vehicle}.`,
            temporaryFactor: false,
            coordinates: midpoint,
            affectedVehicles: ['car', 'bus', 'truck', 'ambulance'],
            source: 'baseline_network',
            ambulanceSpecificNote: isEmergency
              ? `Verify turning and width clearance on ${roadName} before emergency entry.`
              : undefined,
          });
          unknownConditions.push(`${roadName}: Physical width not verified in OpenStreetMap.`);
        } else if (vehicle === 'car') {
          physicalPenalty += 5;
        }
      }

      if (cues.isBridgeOrTunnelCue && (isHeavyVehicle || isEmergency)) {
        legalPenalty += isHeavyVehicle ? 10 : 4;
        unknownConditions.push(
          `${roadName}: Bridge/underpass weight & height clearance not verified — confirm posted municipal signage.`,
        );
      }

      if (cues.isSharpTurn && (isHeavyVehicle || isEmergency)) {
        operationalStatus = 'amber';
        operationalHazardPenalty += isHeavyVehicle ? 9 : 6;
        bottlenecks.push({
          id: `osm-bn-${routeIndex}-${stepIdx}-turn`,
          segmentId: `osm-seg-${routeIndex}-${stepIdx}`,
          segmentName: roadName,
          category: 'sharp_turn',
          severity: 'moderate',
          title: `Sharp maneuver onto ${roadName}`,
          description: `Tight turning geometry (${step.maneuver?.modifier}) requires extra clearance for ${vehicle}.`,
          temporaryFactor: false,
          coordinates: midpoint,
          affectedVehicles: ['bus', 'truck', 'ambulance'],
          source: 'baseline_network',
        });
      }

      if (cues.isUnnamed) {
        uncertaintyPenalty += isCompact ? 3 : 7;
        unknownConditions.push(`${roadName}: Unnamed road segment with incomplete OSM metadata.`);
      }

      // Arterial / highway preference for large & emergency vehicles
      if (cues.isHighwayOrArterialCue && (isHeavyVehicle || isEmergency)) {
        // Bonus (lower penalty) for staying on numbered highways / arterial roads
        physicalPenalty = Math.max(0, physicalPenalty - 2);
      }

      if (hasVerifiedEvidence) {
        verifiedCount += 1;
      }

      if (excludedForVehicle && exclusionReason) {
        exclusionReasons.push(`${roadName}: ${exclusionReason}`);
      }

      segments.push({
        segmentId: `osm-seg-${routeIndex}-${stepIdx}`,
        segmentName: roadName,
        fromNodeId: originNode.id,
        toNodeId: destinationNode.id,
        roadClass: cues.isHighwayOrArterialCue
          ? 'arterial'
          : cues.isBridgeOrTunnelCue
            ? 'bridge'
            : cues.isNarrowCue
              ? 'narrow_lane'
              : 'avenue',
        distanceKm: stepDistKm,
        durationMin: stepDurMin,
        geometry: stepGeom,
        physicalStatus,
        legalStatus,
        operationalStatus,
        effectiveStatus: excludedForVehicle
          ? 'red'
          : physicalStatus === 'amber' || operationalStatus === 'amber'
            ? 'amber'
            : 'green',
        excludedForVehicle,
        exclusionReason,
        evidenceFreshness: hasVerifiedEvidence ? classifyEvidenceFreshness(new Date(nowMs).toISOString(), nowMs) : 'unverified',
        isVerified: hasVerifiedEvidence,
        matchedEvidence: [],
        bottlenecks: [],
        penaltyScore: physicalPenalty + legalPenalty + operationalHazardPenalty,
      });
    });

    // 3. Apply actual retrieved Overpass OpenStreetMap way attributes with exact road-segment matching
    const routeWays = osmWaysByRoute[routeIndex] ?? [];
    const routeMidpoint =
      geometry[Math.floor(geometry.length / 2)] ?? originNode.coordinates;
    const routeStreetNames = Array.from(
      new Set(
        steps
          .map((s) => [s.name, s.ref].filter(Boolean).join(' ').trim())
          .filter((n) => n.length >= 2),
      ),
    );
    const osmEval = evaluateOsmAttributesForVehicle({
      vehicle,
      ways: routeWays,
      routeMidpoint,
      routeIndex,
      routeStreetNames,
      routeGeometry: geometry,
    });

    physicalPenalty += osmEval.physicalPenalty;
    legalPenalty += osmEval.legalPenalty;
    operationalHazardPenalty += osmEval.operationalPenalty;
    uncertaintyPenalty += osmEval.uncertaintyPenalty;

    for (const excl of osmEval.verifiedExclusions) {
      verifiedRestrictions.push(excl);
      exclusionReasons.push(excl);
    }
    for (const caut of osmEval.verifiedCautions) {
      verifiedRestrictions.push(caut);
    }
    for (const bn of osmEval.bottlenecks) {
      bottlenecks.push(bn);
    }
    for (const miss of osmEval.missingAttributes) {
      unknownConditions.push(miss);
    }

    const baseTravelCost = Number(
      (totalDistanceKm * (isCompact ? 4.5 : 3.2) + estimatedDurationMin * 1.1).toFixed(1),
    );
    const excluded = exclusionReasons.length > 0;
    const totalCompositeCost = Number(
      (
        baseTravelCost +
        physicalPenalty +
        legalPenalty +
        operationalHazardPenalty +
        uncertaintyPenalty +
        (excluded ? 500 : 0)
      ).toFixed(1),
    );

    const suitabilityScore = excluded
      ? Math.max(5, 25 - exclusionReasons.length * 10)
      : Math.max(
          20,
          Math.min(
            96,
            Math.round(
              96 -
                physicalPenalty * 1.1 -
                legalPenalty * 0.9 -
                operationalHazardPenalty * 0.9 -
                uncertaintyPenalty * 0.7 -
                Math.min(18, totalDistanceKm * 0.8),
            ),
          ),
        );

    const evidenceCoveragePercent =
      osmEval.waysInspected > 0
        ? Math.min(
            100,
            Math.max(
              Math.round((verifiedCount / Math.max(1, segments.length)) * 100),
              Math.min(85, Math.round((osmEval.recordedTagsFound.length / 8) * 70)),
            ),
          )
        : Math.round((verifiedCount / Math.max(1, segments.length)) * 100);

    const unverifiedSegments = segments
      .filter((s) => !s.isVerified)
      .map((s) => s.segmentName)
      .slice(0, 6);

    const safetyWarnings: string[] = [];
    if (isEmergency) {
      safetyWarnings.push(MANDATORY_AMBULANCE_NOTICE);
    }
    if (osmEval.waysInspected === 0 && verifiedCount === 0) {
      safetyWarnings.push(
        'Insufficient OpenStreetMap road attribute evidence and no matched community reports — confirm live clearance and posted signs.',
      );
    }

    evaluatedRoutes.push({
      routeId: `osm-route-${routeIndex + 1}`,
      corridorName,
      rank: null,
      status: excluded ? 'excluded' : 'alternative',
      excluded,
      exclusionReasons,
      nodeIds: [originNode.id, destinationNode.id],
      nodeNames: [originNode.name, destinationNode.name],
      segments,
      geometry,
      totalDistanceKm,
      estimatedDurationMin,
      evidenceCoveragePercent,
      verifiedSegmentCount: verifiedCount,
      unverifiedSegmentCount: segments.length - verifiedCount,
      unverifiedSegments,
      bottlenecks: bottlenecks.slice(0, 8),
      scoreBreakdown: {
        baseTravelCost,
        physicalPenalty,
        legalPenalty,
        operationalHazardPenalty,
        freshnessPenalty: 0,
        uncertaintyPenalty,
        totalCompositeCost,
        suitabilityScore,
      },
      safetyWarnings,
      verifiedRestrictions: Array.from(new Set(verifiedRestrictions)).slice(0, 6),
      aiPredictions: Array.from(new Set(aiPredictions)).slice(0, 6),
      unknownConditions: Array.from(new Set(unknownConditions)).slice(0, 6),
      osmAttributesSummary: {
        waysInspected: osmEval.waysInspected,
        roadClasses: osmEval.roadClasses,
        surfaces: osmEval.surfaces,
        recordedTagsFound: osmEval.recordedTagsFound,
        missingAttributes: osmEval.missingAttributes,
      },
      routingProfileUsed,
      turnByTurnSteps,
      externalNavigationLinks: buildExternalNavigationLinks(
        originNode.coordinates,
        destinationNode.coordinates,
        vehicle,
        geometry,
      ),
    });
  });

  // Assign strict Traffic Light Accessibility Status (green / orange / red) to EVERY real-world route
  // using vehicle-specific evidence requirements. Never automatically mark routes orange solely
  // because truck height/weight/width tags are unrecorded for motorcycles/autos/cars.
  for (const route of evaluatedRoutes) {
    const hasVerifiedExclusion = route.excluded;
    const waysMatched = route.osmAttributesSummary?.waysInspected ?? 0;
    const roadClasses = route.osmAttributesSummary?.roadClasses ?? [];
    const hasNarrowOrServiceClass = roadClasses.some((c) =>
      /^(service|living_street|track|unclassified)$/i.test(c),
    );
    const hasArterialSupport = roadClasses.some((c) =>
      /^(motorway|trunk|primary|secondary|tertiary)$/i.test(c),
    );
    const hasVehicleBottleneck = route.bottlenecks.some(
      (b) =>
        (b.severity === 'high' || b.severity === 'moderate') &&
        (b.affectedVehicles.length === 0 || b.affectedVehicles.includes(vehicle)),
    );
    const hasNoRoadAttributesAtAll = waysMatched === 0 && route.verifiedSegmentCount === 0;
    const isHeavy = vehicle === 'bus' || vehicle === 'truck';
    const hasUnverifiedHeavyClearanceRisk =
      isHeavy &&
      (hasNarrowOrServiceClass ||
        route.unknownConditions?.some((u) => /bridge\/underpass/i.test(u)));

    if (hasVerifiedExclusion) {
      route.accessibilityStatus = 'red';
      route.mapColor = 'red';
      route.status = 'excluded';
      route.classificationReason =
        route.exclusionReasons[0] ?? 'Recorded legal or physical restriction conflicts with this vehicle.';
    } else if (hasVehicleBottleneck) {
      route.accessibilityStatus = 'orange';
      route.mapColor = 'orange';
      route.status = 'caution';
      const bn = route.bottlenecks.find(
        (b) => b.affectedVehicles.length === 0 || b.affectedVehicles.includes(vehicle),
      ) ?? route.bottlenecks[0];
      route.classificationReason = `Moderate accessibility / caution for ${vehicle}: ${bn.title} (${bn.description})`;
    } else if (hasNoRoadAttributesAtAll) {
      route.accessibilityStatus = 'orange';
      route.mapColor = 'orange';
      route.status = 'caution';
      route.classificationReason =
        'Unverified Conditions: OpenStreetMap road attributes could not be retrieved for this corridor. Verify local road clearance and posted signs.';
    } else if (hasUnverifiedHeavyClearanceRisk) {
      route.accessibilityStatus = 'orange';
      route.mapColor = 'orange';
      route.status = 'caution';
      route.classificationReason = `Caution for ${vehicle}: route includes local/service or bridge segments where height/width/weight clearance is unrecorded in OpenStreetMap.`;
    } else {
      route.accessibilityStatus = 'green';
      route.mapColor = 'green';
      route.status = 'alternative';
      const classText = hasArterialSupport
        ? `confirmed paved road classes (${roadClasses.slice(0, 3).join(', ')})`
        : `${waysMatched} matched OpenStreetMap way(s)`;
      route.classificationReason = `Suitable for ${vehicle}: vehicle-compatible routing profile (${routingProfileUsed}) and ${classText} support this corridor with no recorded restrictions.`;
    }

    route.supportingEvidence = [
      ...(route.osmAttributesSummary?.recordedTagsFound ?? []).map((t) => `OSM tag: ${t}`),
      ...(route.aiPredictions ?? []),
    ].slice(0, 5);

    const confidenceEval = deriveEvidenceConfidence({
      waysInspected: waysMatched,
      verifiedRestrictionsCount: route.verifiedRestrictions?.length ?? 0,
      evidenceCoveragePercent: route.evidenceCoveragePercent,
      hasDirectValidation:
        (route.verifiedRestrictions?.length ?? 0) > 0 ||
        route.segments.some((s) => s.matchedEvidence.some((m) => m.sourceType === 'human_feedback')),
    });
    route.evidenceConfidence = confidenceEval.confidence;
    route.evidenceConfidenceNote = confidenceEval.claimScopeNote;
    route.distanceMeters = Math.round(route.totalDistanceKm * 1000);
    route.estimatedDurationSeconds = Math.round(route.estimatedDurationMin * 60);
    route.trafficDataAvailable = false;
    route.sourceProvenance = [
      `Routing: ${routingProfileUsed}`,
      waysMatched > 0
        ? `Road Attributes: Valhalla trace_attributes + Overpass OSM (${waysMatched} matched ways)`
        : 'Road Attributes: Unavailable from Overpass/Valhalla (unverified)',
    ];
    route.isRecommended = false;

    logInfo('evaluateRealWorldOsmRoutes.route', 'Classified real-world candidate route', {
      vehicle,
      routingProfileUsed,
      corridorName: route.corridorName,
      waysInspected: waysMatched,
      evidenceCoveragePercent: route.evidenceCoveragePercent,
      restrictionsCount: route.verifiedRestrictions?.length ?? 0,
      missingAttributesCount: route.unknownConditions?.length ?? 0,
      penalties: {
        physical: route.scoreBreakdown.physicalPenalty,
        legal: route.scoreBreakdown.legalPenalty,
        operational: route.scoreBreakdown.operationalHazardPenalty,
        uncertainty: route.scoreBreakdown.uncertaintyPenalty,
      },
      finalColor: route.accessibilityStatus,
      reason: route.classificationReason,
    });
  }

  // Rank compatible routes: GREEN routes first (shortest suitable route recommended by default),
  // then ORANGE caution routes (lowest composite cost). NEVER recommend a RED route.
  const compatible = evaluatedRoutes
    .filter((r) => !r.excluded)
    .sort((a, b) => {
      const aGreen = a.accessibilityStatus === 'green' ? 0 : 1;
      const bGreen = b.accessibilityStatus === 'green' ? 0 : 1;
      if (aGreen !== bGreen) return aGreen - bGreen;
      if (aGreen === 0 && bGreen === 0 && a.totalDistanceKm !== b.totalDistanceKm) {
        return a.totalDistanceKm - b.totalDistanceKm;
      }
      return a.scoreBreakdown.totalCompositeCost - b.scoreBreakdown.totalCompositeCost;
    });

  const excludedRoutes = evaluatedRoutes
    .filter((r) => r.excluded)
    .sort((a, b) => a.totalDistanceKm - b.totalDistanceKm);

  compatible.forEach((route, idx) => {
    route.rank = idx + 1;
    if (idx === 0) {
      route.isRecommended = true;
      route.status = route.accessibilityStatus === 'green' ? 'recommended' : 'caution';
      if (excludedRoutes.length > 0) {
        route.preferredOverAlternativeSummary = `Recommended ahead of incompatible (Red) corridor ${excludedRoutes[0].corridorName}: ${excludedRoutes[0].exclusionReasons[0]}`;
      } else if (compatible.length > 1) {
        const alt = compatible[1];
        route.preferredOverAlternativeSummary =
          route.accessibilityStatus === 'green'
            ? `Recommended shortest suitable (Green) route for ${vehicle} (${route.totalDistanceKm} km, ~${route.estimatedDurationMin} min est. free-flow). All other candidate routes remain visible and inspectable.`
            : `Best-supported caution (Orange) route for ${vehicle} (${route.totalDistanceKm} km, ~${route.estimatedDurationMin} min est. free-flow) ahead of ${alt.corridorName} (${alt.totalDistanceKm} km). Verify local clearance before departing.`;
      } else {
        route.preferredOverAlternativeSummary = `Best available OpenStreetMap route (${route.totalDistanceKm} km, ~${route.estimatedDurationMin} min est. free-flow) evaluated for ${vehicle}.`;
      }
    }
  });

  const recommendedRoute = compatible[0] ?? null;
  const allBottlenecks = [...compatible, ...excludedRoutes].flatMap((r) => r.bottlenecks).slice(0, 10);

  logInfo('evaluateRealWorldOsmRoutes', 'Evaluated real-world OpenStreetMap candidate routes', {
    vehicle,
    origin: originNode.name,
    destination: destinationNode.name,
    compatible: compatible.length,
    excluded: excludedRoutes.length,
  });

  return {
    verificationRequired: !recommendedRoute,
    verificationReason: !recommendedRoute
      ? `All ${excludedRoutes.length} OpenStreetMap candidate route(s) contain verified restrictions incompatible with ${vehicle}. Human verification is required before departing.`
      : undefined,
    recommendedRoute,
    candidateRoutes: compatible,
    excludedRoutes,
    allBottlenecks,
    lastMileAccessPoints: [],
    ambulanceGuidance: isEmergency
      ? {
          mandatorySafetyNotice: MANDATORY_AMBULANCE_NOTICE,
          bottleneckWarnings: allBottlenecks,
          alternativeApproaches: compatible.map(
            (r) =>
              `${r.corridorName} (${r.totalDistanceKm} km, ~${r.estimatedDurationMin} min OSM estimate) — confirm live traffic and clearance before dispatch.`,
          ),
        }
      : undefined,
    matchedRecordsCount: matchedRecordIds.size,
  };
}
