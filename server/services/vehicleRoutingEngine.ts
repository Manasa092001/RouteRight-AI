/**
 * Purpose: Deterministic vehicle-aware graph routing, evidence matching, predictive bottleneck
 * detection, and emergency last-mile accessibility engine for RouteRight AI (Phase 3).
 * Use cases: Computes candidate simple paths across the road graph, overlays geographically
 * matched Gemini AI observations, separate human feedback overrides, and field road reports,
 * excludes verified incompatible segments, penalizes uncertainty/hazards/stale evidence,
 * and recalculates route rankings dynamically whenever vehicle or road evidence changes.
 */

import type {
  AccessibilityStatus,
  AiRoadObservationRecord,
  FieldRoadReportRecord,
  HumanFeedbackRecord,
  RoadIntelligenceSnapshot,
  VehicleType,
} from '../../shared/roadTypes';
import {
  getLatestHumanCorrectionsByVehicle,
  MANDATORY_AMBULANCE_NOTICE,
} from '../../shared/roadValidation';
import type {
  BottleneckWarning,
  CandidateRouteEvaluation,
  EvidenceFreshness,
  LastMileAccessPoint,
  LatLngPoint,
  MatchedRoadEvidence,
  RoadNetworkNode,
  RoadNetworkSegment,
  RouteScoreBreakdown,
  SegmentEvaluation,
} from '../../shared/navigationTypes';
import {
  DEMO_ROAD_NODES,
  DEMO_ROAD_SEGMENTS,
  getSegmentMidpoint,
} from './demoRoadNetwork';

const EARTH_RADIUS_METERS = 6_371_000;
/**
 * Phase 4 tightened road-evidence proximity threshold (reviewed down from 450 m).
 * Proximity alone is NEVER treated as verified road-segment identity — uncorroborated
 * coordinates within 120 m are downgraded to an advisory warning requiring verification.
 */
export const COORDINATE_MATCH_RADIUS_METERS = 120;
const MAX_SIMPLE_PATHS = 8;
const MAX_PATH_HOPS = 6;

const STATUS_RANK: Record<AccessibilityStatus, number> = {
  green: 0,
  amber: 1,
  red: 2,
};

/**
 * Computes Haversine distance in meters between two WGS-84 coordinates.
 */
export function haversineDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes minimum perpendicular distance in meters from a coordinate to a polyline segment
 * (projected locally in meters around the point's latitude).
 */
export function distanceToSegmentMeters(point: LatLngPoint, segment: RoadNetworkSegment): number {
  if (segment.geometry.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  if (segment.geometry.length === 1) {
    return haversineDistanceMeters(point, segment.geometry[0]);
  }

  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * cosLat;

  const toXY = (p: LatLngPoint) => ({
    x: (p.lng - point.lng) * metersPerDegLng,
    y: (p.lat - point.lat) * metersPerDegLat,
  });

  let minDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < segment.geometry.length - 1; i++) {
    const a = toXY(segment.geometry[i]);
    const b = toXY(segment.geometry[i + 1]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lenSq));
    }
    const projX = a.x + t * dx;
    const projY = a.y + t * dy;
    const dist = Math.hypot(projX, projY);
    if (dist < minDistance) {
      minDistance = dist;
    }
  }
  return minDistance;
}

/**
 * Classifies evidence freshness based on timestamp age relative to `nowMs`.
 */
export function classifyEvidenceFreshness(isoTimestamp: string | undefined, nowMs: number): EvidenceFreshness {
  if (!isoTimestamp) {
    return 'unverified';
  }
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) {
    return 'unverified';
  }
  const ageHours = Math.max(0, (nowMs - parsed) / (1000 * 60 * 60));
  if (ageHours <= 24) {
    return 'fresh';
  }
  if (ageHours <= 24 * 7) {
    return 'recent';
  }
  if (ageHours <= 24 * 30) {
    return 'aging';
  }
  return 'stale';
}

function normalizeLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks whether a road label or area context explicitly references a specific road segment.
 */
export function matchesSegmentByLabel(
  roadLabel: string,
  areaContext: string | undefined,
  segment: RoadNetworkSegment,
): boolean {
  const segName = normalizeLabel(segment.name);
  const normRoadLabel = normalizeLabel(roadLabel);
  const combined = normalizeLabel(`${roadLabel} ${areaContext ?? ''}`);
  if (!combined || !segName || normRoadLabel.length < 5) {
    return false;
  }
  if (combined.includes(segName)) {
    return true;
  }
  // Match at least 2 distinctive non-generic tokens (e.g. "canal bridge", "old market", "temple alley")
  const genericStopWords = new Set([
    'road',
    'street',
    'lane',
    'avenue',
    'boulevard',
    'scan',
    'sample',
    'photo',
    'image',
    'urban',
    'rural',
    'highway',
    'main',
    'link',
    'approach',
  ]);
  const segTokens = segName
    .split(' ')
    .filter((t) => t.length >= 4 && !genericStopWords.has(t));
  if (segTokens.length >= 2) {
    const matchedTokens = segTokens.filter((token) => combined.includes(token));
    return matchedTokens.length >= 2;
  }
  return false;
}

/**
 * Finds the nearest road network node to a user-supplied coordinate or text query.
 */
export function resolveNetworkNode(
  options: {
    nodeId?: string;
    text?: string;
    coordinates?: LatLngPoint;
  },
  nodes: readonly RoadNetworkNode[] = DEMO_ROAD_NODES,
): RoadNetworkNode | null {
  if (options.nodeId) {
    const byId = nodes.find((n) => n.id === options.nodeId);
    if (byId) {
      return byId;
    }
  }

  if (options.coordinates) {
    let bestNode: RoadNetworkNode | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const node of nodes) {
      const dist = haversineDistanceMeters(options.coordinates, node.coordinates);
      if (dist < bestDist) {
        bestDist = dist;
        bestNode = node;
      }
    }
    if (bestNode) {
      return bestNode;
    }
  }

  if (options.text && options.text.trim().length > 0) {
    const query = normalizeLabel(options.text);
    const exact = nodes.find(
      (n) =>
        normalizeLabel(n.name) === query ||
        normalizeLabel(n.name).includes(query) ||
        query.includes(normalizeLabel(n.name)),
    );
    if (exact) {
      return exact;
    }
    const queryWords = query.split(' ').filter((w) => w.length >= 3);
    let bestMatch: RoadNetworkNode | null = null;
    let bestScore = 0;
    for (const node of nodes) {
      const hay = normalizeLabel(`${node.name} ${node.area} ${node.description}`);
      const score = queryWords.filter((w) => hay.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        bestMatch = node;
      }
    }
    if (bestMatch && bestScore > 0) {
      return bestMatch;
    }
  }

  return null;
}

function worstStatus(a: AccessibilityStatus, b: AccessibilityStatus): AccessibilityStatus {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

/**
 * Evaluates a single road segment for a specific vehicle, merging baseline verified network
 * restrictions with geographically or explicitly label-matched AI scans, human feedback
 * overrides, and standalone field reports.
 */
export function evaluateSegmentForVehicle(
  segment: RoadNetworkSegment,
  vehicle: VehicleType,
  intelligence: RoadIntelligenceSnapshot,
  nowMs: number = Date.now(),
): SegmentEvaluation {
  let physicalStatus: AccessibilityStatus = 'green';
  let legalStatus: AccessibilityStatus = 'green';
  let operationalStatus: AccessibilityStatus = 'green';
  let exclusionReason: string | undefined;

  const matchedEvidence: MatchedRoadEvidence[] = [];
  const bottlenecks: BottleneckWarning[] = [];
  const midpoint = getSegmentMidpoint(segment.geometry);

  // 1. Baseline verified network restrictions & hazards
  if (segment.baselineVerified) {
    let baselineVehicleStatus: AccessibilityStatus = 'green';
    for (const restriction of segment.baseRestrictions) {
      if (!restriction.vehicleTypes.includes(vehicle)) {
        continue;
      }
      baselineVehicleStatus = worstStatus(baselineVehicleStatus, restriction.status);
      if (restriction.dimension === 'physical') {
        physicalStatus = worstStatus(physicalStatus, restriction.status);
      } else if (restriction.dimension === 'legal') {
        legalStatus = worstStatus(legalStatus, restriction.status);
      } else {
        operationalStatus = worstStatus(operationalStatus, restriction.status);
      }
      if (restriction.status === 'red' && !exclusionReason) {
        exclusionReason = restriction.reason;
      }
    }

    matchedEvidence.push({
      sourceType: 'baseline_network',
      recordId: `baseline-${segment.id}`,
      label: segment.name,
      matchedBy: 'baseline',
      matchConfidence: 'baseline',
      recordedAt: segment.baselineVerifiedAt ?? new Date(nowMs).toISOString(),
      freshness: classifyEvidenceFreshness(segment.baselineVerifiedAt, nowMs),
      vehicleStatus: baselineVehicleStatus,
      summary: segment.baselineSummary,
    });
  }

  for (const hazard of segment.baseHazards) {
    bottlenecks.push({
      id: `bn-base-${segment.id}-${hazard.category}`,
      segmentId: segment.id,
      segmentName: segment.name,
      category: hazard.category,
      severity: hazard.severity,
      title: hazard.title,
      description: hazard.details,
      temporaryFactor: hazard.temporaryFactor,
      coordinates: midpoint,
      affectedVehicles: segment.baseRestrictions.flatMap((r) => r.vehicleTypes),
      source: 'baseline_network',
      ambulanceSpecificNote:
        vehicle === 'ambulance'
          ? `Emergency caution on ${segment.name}: ${hazard.title.toLowerCase()} requires live dispatch verification.`
          : undefined,
    });
  }

  // 2. Match persisted AI observations (Gemini 4 Neon + Decisions API) + separate Human Feedback overrides
  const validObservations = intelligence.aiObservations.filter((obs) => obs.aiResult.isRoadImage);
  for (const obs of validObservations) {
    const labelMatches = matchesSegmentByLabel(obs.roadLabel, obs.areaContext, segment);
    let withinRadius = false;
    let distanceMeters: number | undefined;

    // Only use verified user-supplied coordinates; never fabricate or match unrelated photos.
    // Proximity alone (<= 120 m) is treated as an advisory match, NEVER verified segment identity.
    if (obs.coordinates && obs.coordinates.source === 'user_supplied') {
      const dist = distanceToSegmentMeters(
        { lat: obs.coordinates.latitude, lng: obs.coordinates.longitude },
        segment,
      );
      if (dist <= COORDINATE_MATCH_RADIUS_METERS) {
        withinRadius = true;
        distanceMeters = Math.round(dist);
      }
    }

    if (!withinRadius && !labelMatches) {
      continue;
    }

    const matchedBy: MatchedRoadEvidence['matchedBy'] =
      withinRadius && labelMatches
        ? 'coordinates_corroborated'
        : labelMatches
          ? 'road_label'
          : 'coordinates_advisory';

    const isCorroboratedIdentity = matchedBy !== 'coordinates_advisory';
    const matchConfidence: MatchedRoadEvidence['matchConfidence'] = isCorroboratedIdentity
      ? 'verified_corroborated'
      : 'proximity_advisory';

    const aiAssessment = obs.aiResult.vehicleAssessments.find((v) => v.vehicle === vehicle);
    const humanOverrides = getLatestHumanCorrectionsByVehicle(obs.id, intelligence.humanFeedback);
    const humanOverride = humanOverrides[vehicle];

    if (humanOverride) {
      const freshness = classifyEvidenceFreshness(humanOverride.createdAt, nowMs);
      matchedEvidence.push({
        sourceType: 'human_feedback',
        recordId: humanOverride.id,
        label: obs.roadLabel,
        matchedBy,
        matchConfidence,
        distanceMeters,
        recordedAt: humanOverride.createdAt,
        freshness,
        vehicleStatus: humanOverride.correctedStatus,
        summary: isCorroboratedIdentity
          ? `Human field verification (${humanOverride.contributorName}): ${humanOverride.supportingObservation}`
          : `Nearby proximity advisory (${distanceMeters} m, road identity unverified): ${humanOverride.supportingObservation}`,
      });

      if (isCorroboratedIdentity) {
        // Corroborated human verification overrides AI status for this segment
        physicalStatus = worstStatus(physicalStatus, humanOverride.correctedStatus);
        if (humanOverride.correctedStatus === 'red') {
          exclusionReason = `Human field verification marked ${segment.name} unsuitable: ${humanOverride.supportingObservation}`;
        }
      } else if (humanOverride.correctedStatus !== 'green') {
        // Proximity-only match never hard-excludes a segment; flags amber caution instead
        operationalStatus = worstStatus(operationalStatus, 'amber');
      }
    } else if (aiAssessment) {
      const freshness = classifyEvidenceFreshness(obs.createdAt, nowMs);
      matchedEvidence.push({
        sourceType: 'ai_scan',
        recordId: obs.id,
        label: obs.roadLabel,
        matchedBy,
        matchConfidence,
        distanceMeters,
        recordedAt: obs.createdAt,
        freshness,
        vehicleStatus: aiAssessment.status,
        summary: isCorroboratedIdentity
          ? aiAssessment.reason
          : `Nearby proximity advisory (${distanceMeters} m, road identity unverified): ${aiAssessment.reason}`,
        modelsUsed: obs.modelsUsed ?? [obs.modelName],
      });

      if (isCorroboratedIdentity) {
        // Use the reconciled overall vehicle assessment status so "no sign visible in photo"
        // (legalAccessibility='amber') does not falsely downgrade an otherwise suitable green road.
        if (aiAssessment.status === 'red') {
          physicalStatus = 'red';
          exclusionReason = `AI Road Scan (${obs.modelName}) flagged ${segment.name} unsuitable: ${aiAssessment.reason}`;
        } else if (aiAssessment.status === 'amber') {
          operationalStatus = worstStatus(operationalStatus, 'amber');
        }
      } else if (aiAssessment.status !== 'green') {
        operationalStatus = worstStatus(operationalStatus, 'amber');
      }
    }

    // Surface AI-detected hazards as predictive bottlenecks
    for (const h of obs.aiResult.hazards) {
      bottlenecks.push({
        id: `bn-ai-${obs.id}-${h.category}`,
        segmentId: segment.id,
        segmentName: segment.name,
        category: h.category,
        severity: h.severity,
        title: h.title,
        description: h.evidence,
        temporaryFactor: h.temporaryFactor,
        coordinates: midpoint,
        affectedVehicles: [vehicle],
        source: 'ai_scan',
        ambulanceSpecificNote:
          vehicle === 'ambulance'
            ? `Visual scan detected ${h.title.toLowerCase()} — confirm live clearance before emergency dispatch.`
            : undefined,
      });
    }
  }

  // 3. Match standalone human field reports (e.g., live road reports triggering re-ranking)
  for (const report of intelligence.fieldReports) {
    if (!matchesSegmentByLabel(report.roadLabel, report.areaContext, segment)) {
      continue;
    }

    const reportStatus = report.vehicleGuidance[vehicle];
    const freshness = classifyEvidenceFreshness(report.createdAt, nowMs);

    matchedEvidence.push({
      sourceType: 'field_report',
      recordId: report.id,
      label: report.roadLabel,
      matchedBy: 'road_label',
      matchConfidence: 'verified_corroborated',
      recordedAt: report.createdAt,
      freshness,
      vehicleStatus: reportStatus,
      summary: `Field report by ${report.reportedBy}: ${report.fieldNotes}`,
      temporaryCondition: report.temporaryCondition,
    });

    if (reportStatus === 'red') {
      if (report.observedHazards.includes('visible_restriction')) {
        legalStatus = 'red';
      } else if (report.temporaryCondition) {
        operationalStatus = 'red';
      } else {
        physicalStatus = 'red';
      }
      exclusionReason = `Live field report (${report.reportedBy}) flagged ${segment.name} impassable: ${report.fieldNotes}`;
    } else if (reportStatus === 'amber') {
      operationalStatus = worstStatus(operationalStatus, 'amber');
    }

    for (const cat of report.observedHazards) {
      bottlenecks.push({
        id: `bn-rep-${report.id}-${cat}`,
        segmentId: segment.id,
        segmentName: segment.name,
        category: cat,
        severity: reportStatus === 'red' ? 'high' : reportStatus === 'amber' ? 'moderate' : 'low',
        title: `${cat.replace(/_/g, ' ')} reported on ${segment.name}`,
        description: report.fieldNotes,
        temporaryFactor: report.temporaryCondition,
        coordinates: midpoint,
        affectedVehicles: [vehicle],
        source: 'field_report',
        ambulanceSpecificNote:
          vehicle === 'ambulance'
            ? `Active field report on ${segment.name}: ${report.fieldNotes} — verify alternate approach.`
            : undefined,
      });
    }
  }

  // Determine overall segment status & freshness
  const effectiveStatus = worstStatus(worstStatus(physicalStatus, legalStatus), operationalStatus);
  const excludedForVehicle = effectiveStatus === 'red';

  const isVerified = matchedEvidence.length > 0;
  const freshnessPriority: EvidenceFreshness[] = ['fresh', 'recent', 'aging', 'stale', 'unverified'];
  let bestFreshness: EvidenceFreshness = 'unverified';
  for (const item of matchedEvidence) {
    if (freshnessPriority.indexOf(item.freshness) < freshnessPriority.indexOf(bestFreshness)) {
      bestFreshness = item.freshness;
    }
  }

  // Deterministic segment penalty
  let penaltyScore = 0;
  if (physicalStatus === 'amber') penaltyScore += 10;
  if (legalStatus === 'amber') penaltyScore += 6;
  if (operationalStatus === 'amber') penaltyScore += 8;
  if (excludedForVehicle) penaltyScore += 100;

  if (!isVerified) {
    penaltyScore += 12; // Explicit penalty for missing road intelligence
  } else if (bestFreshness === 'aging') {
    penaltyScore += 4;
  } else if (bestFreshness === 'stale') {
    penaltyScore += 8;
  }

  for (const bn of bottlenecks) {
    const appliesToVehicle =
      bn.affectedVehicles.length === 0 || bn.affectedVehicles.includes(vehicle);
    if (!appliesToVehicle) {
      continue;
    }
    if (bn.severity === 'high') penaltyScore += 12;
    else if (bn.severity === 'moderate') penaltyScore += 6;
    else penaltyScore += 2;
  }

  return {
    segmentId: segment.id,
    segmentName: segment.name,
    fromNodeId: segment.fromNodeId,
    toNodeId: segment.toNodeId,
    roadClass: segment.roadClass,
    distanceKm: segment.distanceKm,
    durationMin: segment.baseDurationMin,
    geometry: segment.geometry,
    physicalStatus,
    legalStatus,
    operationalStatus,
    effectiveStatus,
    excludedForVehicle,
    exclusionReason,
    evidenceFreshness: bestFreshness,
    isVerified,
    matchedEvidence,
    bottlenecks,
    penaltyScore,
  };
}

interface DirectedEdge {
  segment: RoadNetworkSegment;
  fromNodeId: string;
  toNodeId: string;
  geometry: LatLngPoint[];
}

/**
 * Enumerates simple paths (no repeated nodes) between origin and destination up to MAX_PATH_HOPS.
 */
export function findSimplePaths(
  originNodeId: string,
  destinationNodeId: string,
  segments: readonly RoadNetworkSegment[] = DEMO_ROAD_SEGMENTS,
): DirectedEdge[][] {
  if (originNodeId === destinationNodeId) {
    return [];
  }

  const adjacency = new Map<string, DirectedEdge[]>();
  for (const seg of segments) {
    const forward: DirectedEdge = {
      segment: seg,
      fromNodeId: seg.fromNodeId,
      toNodeId: seg.toNodeId,
      geometry: seg.geometry,
    };
    adjacency.set(seg.fromNodeId, [...(adjacency.get(seg.fromNodeId) ?? []), forward]);

    if (seg.bidirectional) {
      const reverse: DirectedEdge = {
        segment: seg,
        fromNodeId: seg.toNodeId,
        toNodeId: seg.fromNodeId,
        geometry: [...seg.geometry].reverse(),
      };
      adjacency.set(seg.toNodeId, [...(adjacency.get(seg.toNodeId) ?? []), reverse]);
    }
  }

  const foundPaths: DirectedEdge[][] = [];

  function dfs(currentNodeId: string, visited: Set<string>, currentPath: DirectedEdge[]): void {
    if (currentPath.length > MAX_PATH_HOPS) {
      return;
    }
    if (currentNodeId === destinationNodeId) {
      foundPaths.push([...currentPath]);
      return;
    }

    const edges = adjacency.get(currentNodeId) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.toNodeId)) {
        continue;
      }
      visited.add(edge.toNodeId);
      currentPath.push(edge);
      dfs(edge.toNodeId, visited, currentPath);
      currentPath.pop();
      visited.delete(edge.toNodeId);
    }
  }

  dfs(originNodeId, new Set([originNodeId]), []);

  // Sort deterministically by total distance before limiting to MAX_SIMPLE_PATHS
  foundPaths.sort((a, b) => {
    const distA = a.reduce((sum, e) => sum + e.segment.distanceKm, 0);
    const distB = b.reduce((sum, e) => sum + e.segment.distanceKm, 0);
    return distA - distB;
  });

  return foundPaths.slice(0, MAX_SIMPLE_PATHS);
}

function deriveCorridorName(segments: readonly SegmentEvaluation[]): string {
  const hasNarrow = segments.some((s) => s.segmentId === 'seg-old-market-lane');
  const hasMainBridge = segments.some((s) => s.segmentId === 'seg-canal-bridge');
  const hasNorthRing =
    segments.some((s) => s.segmentId === 'seg-hub-north-ring') &&
    segments.some((s) => s.segmentId === 'seg-north-ring-hospital');

  if (hasNarrow) return 'Route A — Narrow Road (Old Market Narrow Lane)';
  if (hasMainBridge) return 'Route B — Main Road (Old Canal Bridge Avenue)';
  if (hasNorthRing) return 'Route C — Wider Bypass (North Ring Arterial)';

  const landmark =
    segments.find((s) => s.roadClass === 'bridge' || s.roadClass === 'narrow_lane' || s.roadClass === 'alley') ??
    segments.find((s) => s.roadClass === 'arterial') ??
    segments[0];
  return landmark ? `Via ${landmark.segmentName}` : 'Direct Corridor';
}

/**
 * Evaluates a single candidate path into a fully scored CandidateRouteEvaluation.
 */
function scoreCandidatePath(
  pathEdges: DirectedEdge[],
  index: number,
  vehicle: VehicleType,
  segmentEvalMap: Map<string, SegmentEvaluation>,
  nodeMap: Map<string, RoadNetworkNode>,
): CandidateRouteEvaluation {
  const segments: SegmentEvaluation[] = pathEdges.map((edge) => {
    const baseEval = segmentEvalMap.get(edge.segment.id)!;
    return {
      ...baseEval,
      fromNodeId: edge.fromNodeId,
      toNodeId: edge.toNodeId,
      geometry: edge.geometry,
    };
  });

  const nodeIds = [pathEdges[0].fromNodeId, ...pathEdges.map((e) => e.toNodeId)];
  const nodeNames = nodeIds.map((id) => nodeMap.get(id)?.name ?? id);

  const geometry: LatLngPoint[] = [];
  for (const seg of segments) {
    for (const pt of seg.geometry) {
      const prev = geometry[geometry.length - 1];
      if (!prev || prev.lat !== pt.lat || prev.lng !== pt.lng) {
        geometry.push(pt);
      }
    }
  }

  const totalDistanceKm = Number(
    segments.reduce((sum, s) => sum + s.distanceKm, 0).toFixed(2),
  );
  const estimatedDurationMin = Math.round(
    segments.reduce((sum, s) => sum + s.durationMin, 0),
  );

  const verifiedSegmentCount = segments.filter((s) => s.isVerified).length;
  const unverifiedSegments = segments.filter((s) => !s.isVerified).map((s) => s.segmentName);
  const unverifiedSegmentCount = unverifiedSegments.length;
  const evidenceCoveragePercent = Math.round(
    (verifiedSegmentCount / Math.max(1, segments.length)) * 100,
  );

  const exclusionReasons: string[] = [];
  let physicalPenalty = 0;
  let legalPenalty = 0;
  let operationalHazardPenalty = 0;
  let freshnessPenalty = 0;
  let uncertaintyPenalty = 0;

  for (const seg of segments) {
    if (seg.excludedForVehicle && seg.exclusionReason) {
      exclusionReasons.push(`${seg.segmentName}: ${seg.exclusionReason}`);
    }
    if (seg.physicalStatus === 'amber') physicalPenalty += 12;
    if (seg.legalStatus === 'amber') legalPenalty += 6;
    if (seg.operationalStatus === 'amber') operationalHazardPenalty += 9;

    if (!seg.isVerified) {
      uncertaintyPenalty += 14;
    } else if (seg.evidenceFreshness === 'aging') {
      freshnessPenalty += 4;
    } else if (seg.evidenceFreshness === 'stale') {
      freshnessPenalty += 9;
    }

    for (const bn of seg.bottlenecks) {
      const appliesToVehicle =
        bn.affectedVehicles.length === 0 || bn.affectedVehicles.includes(vehicle);
      if (!appliesToVehicle) {
        continue;
      }
      if (bn.severity === 'high') operationalHazardPenalty += 10;
      else if (bn.severity === 'moderate') operationalHazardPenalty += 5;
      else operationalHazardPenalty += 2;
    }
  }

  // Base travel cost: weighted combination of demonstration distance & estimated duration
  const baseTravelCost = Number((totalDistanceKm * 4 + estimatedDurationMin * 1.2).toFixed(1));
  const excluded = exclusionReasons.length > 0;
  const totalCompositeCost = Number(
    (
      baseTravelCost +
      physicalPenalty +
      legalPenalty +
      operationalHazardPenalty +
      freshnessPenalty +
      uncertaintyPenalty +
      (excluded ? 500 : 0)
    ).toFixed(1),
  );

  const rawSuitability = excluded
    ? Math.max(0, 20 - exclusionReasons.length * 10)
    : Math.max(
        15,
        Math.min(
          98,
          Math.round(
            100 -
              physicalPenalty * 1.1 -
              legalPenalty * 0.9 -
              operationalHazardPenalty * 0.9 -
              freshnessPenalty -
              uncertaintyPenalty * 0.85 -
              totalDistanceKm * 1.5,
          ),
        ),
      );

  const bottlenecks = segments.flatMap((s) => s.bottlenecks);
  const safetyWarnings: string[] = [];

  if (unverifiedSegmentCount > 0) {
    safetyWarnings.push(
      `${unverifiedSegmentCount} unverified segment(s) (${unverifiedSegments.join(', ')}) — confirm live conditions.`,
    );
  }
  if (vehicle === 'ambulance') {
    safetyWarnings.push(MANDATORY_AMBULANCE_NOTICE);
  }

  return {
    routeId: `route-${index + 1}-${segments.map((s) => s.segmentId).join('_').slice(0, 24)}`,
    corridorName: deriveCorridorName(segments),
    rank: null,
    status: excluded ? 'excluded' : 'alternative',
    excluded,
    exclusionReasons,
    nodeIds,
    nodeNames,
    segments,
    geometry,
    totalDistanceKm,
    estimatedDurationMin,
    evidenceCoveragePercent,
    verifiedSegmentCount,
    unverifiedSegmentCount,
    unverifiedSegments,
    bottlenecks,
    scoreBreakdown: {
      baseTravelCost,
      physicalPenalty,
      legalPenalty,
      operationalHazardPenalty,
      freshnessPenalty,
      uncertaintyPenalty,
      totalCompositeCost,
      suitabilityScore: rawSuitability,
    },
    safetyWarnings,
  };
}

export interface ComputeVehicleRoutesResult {
  verificationRequired: boolean;
  verificationReason?: string;
  recommendedRoute: CandidateRouteEvaluation | null;
  candidateRoutes: CandidateRouteEvaluation[];
  excludedRoutes: CandidateRouteEvaluation[];
  allBottlenecks: BottleneckWarning[];
  lastMileAccessPoints: LastMileAccessPoint[];
  ambulanceGuidance?: {
    mandatorySafetyNotice: string;
    bottleneckWarnings: BottleneckWarning[];
    alternativeApproaches: string[];
  };
  matchedRecordsCount: number;
}

/**
 * Main deterministic vehicle-aware routing & ranking engine.
 * Finds candidate paths, overlays road intelligence, excludes incompatible routes,
 * ranks remaining routes, detects verification-required states, and identifies
 * supported last-mile access points when the destination is unreachable.
 */
export function computeVehicleAwareRoutes(params: {
  vehicle: VehicleType;
  originNode: RoadNetworkNode;
  destinationNode: RoadNetworkNode;
  intelligence: RoadIntelligenceSnapshot;
  nodes?: readonly RoadNetworkNode[];
  segments?: readonly RoadNetworkSegment[];
  nowMs?: number;
}): ComputeVehicleRoutesResult {
  const {
    vehicle,
    originNode,
    destinationNode,
    intelligence,
    nodes = DEMO_ROAD_NODES,
    segments = DEMO_ROAD_SEGMENTS,
    nowMs = Date.now(),
  } = params;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const segmentEvalMap = new Map<string, SegmentEvaluation>();
  const matchedRecordIds = new Set<string>();

  for (const seg of segments) {
    const evaluated = evaluateSegmentForVehicle(seg, vehicle, intelligence, nowMs);
    segmentEvalMap.set(seg.id, evaluated);
    for (const ev of evaluated.matchedEvidence) {
      if (ev.sourceType !== 'baseline_network') {
        matchedRecordIds.add(ev.recordId);
      }
    }
  }

  const rawPaths = findSimplePaths(originNode.id, destinationNode.id, segments);
  let scoredRoutes = rawPaths.map((pathEdges, idx) =>
    scoreCandidatePath(pathEdges, idx, vehicle, segmentEvalMap, nodeMap),
  );

  // For the primary 3-route controlled demonstration (Central Hub -> District Hospital),
  // present the 3 clean distinct corridors (Route A — Narrow Road, Route B — Main Road, Route C — Wider Bypass)
  if (originNode.id === 'central-hub' && destinationNode.id === 'district-hospital') {
    const primaryThree = scoredRoutes.filter((r) =>
      /^Route (A|B|C) — /.test(r.corridorName) &&
      !r.segments.some((s) => s.segmentId === 'seg-north-ring-civic' || s.segmentId === 'seg-canal-south'),
    );
    if (primaryThree.length === 3) {
      scoredRoutes = primaryThree;
    }
  }

  // Assign independent Traffic Light Accessibility Status (green / orange / red) to EVERY route
  // strictly from deterministic segment evaluations (never hardcoded by vehicle)
  for (const route of scoredRoutes) {
    const hasRed = route.excluded;
    const hasAmber = route.segments.some((s) => s.effectiveStatus === 'amber');
    const hasUnverified = route.unverifiedSegmentCount > 0;

    if (hasRed) {
      route.accessibilityStatus = 'red';
      route.mapColor = 'red';
      route.status = 'excluded';
      route.classificationReason =
        route.exclusionReasons[0] ?? 'Recorded physical or legal incompatibility for this vehicle.';
    } else if (hasAmber || hasUnverified) {
      route.accessibilityStatus = 'orange';
      route.mapColor = 'orange';
      route.status = 'caution';
      const amberSeg = route.segments.find((s) => s.effectiveStatus === 'amber');
      route.classificationReason = amberSeg
        ? `Moderate accessibility / caution on ${amberSeg.segmentName}: ${amberSeg.matchedEvidence[0]?.summary ?? 'tight clearance or temporary hazard requires careful maneuvering.'}`
        : `Unverified conditions on ${route.unverifiedSegments.join(', ')} — verify live road conditions before proceeding.`;
    } else {
      route.accessibilityStatus = 'green';
      route.mapColor = 'green';
      route.status = 'alternative';
      route.classificationReason = `Suitable for ${vehicle}: all traversed segments (${route.segments.map((s) => s.segmentName).join(', ')}) are verified compatible with no recorded restrictions.`;
    }

    route.supportingEvidence = route.segments
      .flatMap((s) => s.matchedEvidence.map((e) => `${s.segmentName}: ${e.summary}`))
      .slice(0, 4);
    route.verifiedRestrictions = route.exclusionReasons;
    route.unknownConditions =
      route.unverifiedSegments.length > 0
        ? [`Unverified segments: ${route.unverifiedSegments.join(', ')}`]
        : ['Live traffic, temporary parked vehicles, and active roadwork must always be confirmed visually.'];
    route.isRecommended = false;
  }

  // Rank compatible routes: prefer GREEN routes first (shortest suitable route wins),
  // then ORANGE caution routes sorted by lowest composite hazard/uncertainty cost.
  const compatible = scoredRoutes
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

  const excludedRoutes = scoredRoutes
    .filter((r) => r.excluded)
    .sort((a, b) => a.totalDistanceKm - b.totalDistanceKm);

  const shortestExcluded = excludedRoutes[0];
  compatible.forEach((route, idx) => {
    route.rank = idx + 1;
    if (idx === 0) {
      route.isRecommended = true;
      route.status = route.accessibilityStatus === 'green' ? 'recommended' : 'caution';

      if (shortestExcluded && shortestExcluded.totalDistanceKm < route.totalDistanceKm) {
        route.preferredOverAlternativeSummary = `Recommended (${route.accessibilityStatus?.toUpperCase()}) over the shorter ${shortestExcluded.corridorName} (${shortestExcluded.totalDistanceKm} km) because that route is incompatible for ${vehicle}: ${shortestExcluded.exclusionReasons[0]}`;
      } else if (compatible.length > 1) {
        const runnerUp = compatible[1];
        route.preferredOverAlternativeSummary =
          route.accessibilityStatus === 'green' && runnerUp.accessibilityStatus === 'green'
            ? `Recommended shortest suitable (Green) route (${route.totalDistanceKm} km, ~${route.estimatedDurationMin} min demo est.). Other suitable routes remain bright green and selectable.`
            : `Recommended best-supported route (${route.totalDistanceKm} km, ${route.accessibilityStatus}) ahead of ${runnerUp.corridorName} (${runnerUp.totalDistanceKm} km, ${runnerUp.accessibilityStatus}).`;
      } else {
        route.preferredOverAlternativeSummary = `Best-supported compatible corridor (${route.totalDistanceKm} km, ${route.evidenceCoveragePercent}% evidence coverage).`;
      }
    }
  });

  const recommendedRoute = compatible[0] ?? null;

  // Determine whether verification is required (no safe supported route)
  let verificationRequired = false;
  let verificationReason: string | undefined;

  if (!recommendedRoute) {
    verificationRequired = true;
    verificationReason =
      excludedRoutes.length > 0
        ? `All ${excludedRoutes.length} candidate route(s) to ${destinationNode.name} contain verified physical, legal, or reported restrictions incompatible with ${vehicle}. Human verification or a last-mile staging plan is required instead of proceeding.`
        : `No supported route could be computed between ${originNode.name} and ${destinationNode.name}. Local verification is required.`;
  } else if (recommendedRoute.evidenceCoveragePercent < 50) {
    verificationRequired = true;
    verificationReason = `Best available corridor (${recommendedRoute.corridorName}) has only ${recommendedRoute.evidenceCoveragePercent}% verified road evidence coverage. Verify unverified segments before committing.`;
  }

  // Last-mile access points: when destination is inaccessible, find nearest reachable nodes
  const lastMileAccessPoints: LastMileAccessPoint[] = [];
  if (!recommendedRoute && originNode.id !== destinationNode.id) {
    // Check direct neighbors of destinationNode first (supported by graph edges)
    const neighborCandidates: Array<{ node: RoadNetworkNode; remainingDistanceKm: number }> = [];
    for (const seg of segments) {
      if (seg.toNodeId === destinationNode.id && seg.fromNodeId !== originNode.id) {
        const n = nodeMap.get(seg.fromNodeId);
        if (n) neighborCandidates.push({ node: n, remainingDistanceKm: seg.distanceKm });
      } else if (seg.bidirectional && seg.fromNodeId === destinationNode.id && seg.toNodeId !== originNode.id) {
        const n = nodeMap.get(seg.toNodeId);
        if (n) neighborCandidates.push({ node: n, remainingDistanceKm: seg.distanceKm });
      }
    }

    for (const candidate of neighborCandidates) {
      const subPaths = findSimplePaths(originNode.id, candidate.node.id, segments);
      const subScored = subPaths
        .map((p, idx) => scoreCandidatePath(p, idx, vehicle, segmentEvalMap, nodeMap))
        .filter((r) => !r.excluded)
        .sort((a, b) => a.scoreBreakdown.totalCompositeCost - b.scoreBreakdown.totalCompositeCost);

      if (subScored.length > 0) {
        const bestApproach = subScored[0];
        lastMileAccessPoints.push({
          nodeId: candidate.node.id,
          nodeName: candidate.node.name,
          area: candidate.node.area,
          coordinates: candidate.node.coordinates,
          remainingDistanceKm: candidate.remainingDistanceKm,
          approachRouteId: bestApproach.routeId,
          approachCorridorName: bestApproach.corridorName,
          approachDistanceKm: bestApproach.totalDistanceKm,
          approachDurationMin: bestApproach.estimatedDurationMin,
          reason: `${candidate.node.name} is reachable for ${vehicle} via ${bestApproach.corridorName} (${bestApproach.totalDistanceKm} km), leaving ${candidate.remainingDistanceKm} km last-mile access to ${destinationNode.name}.`,
          verificationNotice:
            vehicle === 'ambulance'
              ? 'Potential emergency staging / stretcher transfer point on demonstration graph — confirm live dispatch and local access before use.'
              : 'Potential last-mile drop-off or transfer point supported by demonstration graph — verify local parking and access.',
        });
      }
    }
  }

  // Deduplicate all bottlenecks across evaluated candidate + excluded routes
  const bottleneckMap = new Map<string, BottleneckWarning>();
  for (const route of [...compatible, ...excludedRoutes]) {
    for (const bn of route.bottlenecks) {
      if (!bottleneckMap.has(bn.id)) {
        bottleneckMap.set(bn.id, bn);
      }
    }
  }
  const allBottlenecks = Array.from(bottleneckMap.values());

  // Ambulance-specific emergency guidance
  const ambulanceGuidance =
    vehicle === 'ambulance'
      ? {
          mandatorySafetyNotice: MANDATORY_AMBULANCE_NOTICE,
          bottleneckWarnings: allBottlenecks,
          alternativeApproaches: [
            ...compatible.map(
              (r) =>
                `${r.corridorName} (${r.totalDistanceKm} km, ~${r.estimatedDurationMin} min demo estimate, ${r.evidenceCoveragePercent}% evidence coverage) — requires live dispatch confirmation.`,
            ),
            ...lastMileAccessPoints.map(
              (lm) =>
                `Last-mile staging option: ${lm.nodeName} (${lm.remainingDistanceKm} km from ${destinationNode.name}) via ${lm.approachCorridorName}.`,
            ),
          ],
        }
      : undefined;

  return {
    verificationRequired,
    verificationReason,
    recommendedRoute,
    candidateRoutes: compatible,
    excludedRoutes,
    allBottlenecks,
    lastMileAccessPoints,
    ambulanceGuidance,
    matchedRecordsCount: matchedRecordIds.size,
  };
}
