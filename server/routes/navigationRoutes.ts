/**
 * Purpose: Express API routes for Vehicle Accessibility Intelligence Layer Navigation.
 * Use cases: Automatically retrieves real-world OpenStreetMap (Nominatim + OSRM) candidate
 * routes for any user-entered origin/destination or GPS location, evaluates them with
 * vehicle-aware road attributes + Gemini intelligence + Road Memory, and also preserves
 * the Demonstration Road Network scenarios when selected or offline.
 */

import { Router, type Request, type Response } from 'express';
import {
  NavigationRouteRequestSchema,
  type NavigationNetworkResponse,
  type NavigationRouteResponse,
  type RoadNetworkNode,
} from '../../shared/navigationTypes';
import type { ApiErrorPayload } from '../../shared/roadTypes';
import {
  DEMO_DATA_DISCLAIMER,
  DEMO_NETWORK_LABEL,
  DEMO_ROAD_NODES,
  DEMO_ROAD_SEGMENTS,
  DEMO_SCENARIO_PRESETS,
} from '../services/demoRoadNetwork';
import { generateRouteExplanation } from '../services/geminiRouteExplainer';
import { intelligenceStore } from '../services/intelligenceStore';
import {
  evaluateRealWorldOsmRoutes,
  fetchOsrmCandidateRoutes,
  OSM_DATA_DISCLAIMER,
  OSM_NETWORK_LABEL,
  VALHALLA_NETWORK_LABEL,
} from '../services/osmRoutingProvider';
import {
  fetchOsmRoadAttributesForRoutesBatch,
  type OsmWayAttributeRecord,
} from '../services/overpassAttributeService';
import {
  importSharedMapLink,
  searchPlacesIntelligently,
} from '../services/placeSearchService';
import {
  fetchValhallaTraceAttributes,
  fetchValhallaVehicleRoutes,
} from '../services/valhallaRoutingProvider';
import {
  computeVehicleAwareRoutes,
  resolveNetworkNode,
} from '../services/vehicleRoutingEngine';
import { logInfo } from '../utils/logger';

export const navigationRouter = Router();

function isGoogleMapsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim());
}

/**
 * GET /api/navigation/network
 * Returns provider status, demonstration graph nodes/segments, and live demo presets.
 */
navigationRouter.get('/network', (_req: Request, res: Response) => {
  const payload: NavigationNetworkResponse = {
    providerMode: 'osm_osrm',
    googleMapsConfigured: isGoogleMapsConfigured(),
    networkLabel: OSM_NETWORK_LABEL,
    dataDisclaimer: OSM_DATA_DISCLAIMER,
    nodes: [...DEMO_ROAD_NODES],
    segments: [...DEMO_ROAD_SEGMENTS],
    demoScenarios: [...DEMO_SCENARIO_PRESETS],
  };

  res.json(payload);
});

/**
 * GET /api/navigation/places/search?q=...&lat=...&lng=...
 * Intelligent multi-provider place search with normalization and progressive fallback.
 */
navigationRouter.get('/places/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) {
    res.status(400).json({
      error: 'Enter at least 2 characters to search for a place or address.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }

  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const biasCoords =
    Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
      ? { lat, lng }
      : undefined;

  const result = await searchPlacesIntelligently(q, biasCoords);
  res.json(result);
});

/**
 * POST /api/navigation/import-link
 * Securely resolves and extracts coordinates/place info from pasted Google Maps or OSM links.
 */
navigationRouter.post('/import-link', async (req: Request, res: Response) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!url) {
    res.status(400).json({
      error: 'Paste a Google Maps or OpenStreetMap link to import.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }

  try {
    const imported = await importSharedMapLink(url);
    res.json(imported);
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'Unable to import the provided map link.',
      code: 'URL_BLOCKED',
      retryable: false,
    });
  }
});

/**
 * POST /api/navigation/routes
 * Automatically retrieves real-world OpenStreetMap candidate routes (or Demonstration Graph
 * routes when a demo preset is requested) and ranks them for the selected vehicle.
 */
navigationRouter.post('/routes', async (req: Request, res: Response) => {
  const parsed = NavigationRouteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const payload: ApiErrorPayload = {
      error: parsed.error.issues[0]?.message ?? 'Invalid navigation route request.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const {
    vehicle,
    routingMode,
    originNodeId,
    originText,
    originCoordinates,
    destinationNodeId,
    destinationText,
    destinationCoordinates,
    includeGeminiExplanation,
    language,
  } = parsed.data;

  const intelligence = intelligenceStore.getSnapshot();

  // Decide whether to use Real-World OSM Routing vs. Demonstration Road Network
  const hasRealWorldQuery =
    routingMode === 'real_world_osm' ||
    (routingMode === 'auto' &&
      Boolean(
        (originText && originText.trim().length > 0) ||
          (destinationText && destinationText.trim().length > 0) ||
          destinationCoordinates ||
          (originCoordinates && !destinationNodeId),
      ));

  if (hasRealWorldQuery) {
    let originNode: RoadNetworkNode | null = null;
    if (originCoordinates) {
      originNode = {
        id: 'user-gps-origin',
        name: originText?.trim() || 'Current GPS Location',
        area: `${originCoordinates.lat.toFixed(4)}, ${originCoordinates.lng.toFixed(4)}`,
        kind: 'hub',
        coordinates: originCoordinates,
        description: 'Confirmed starting location.',
      };
    } else if (originText?.trim()) {
      const originSearch = await searchPlacesIntelligently(originText);
      const top = originSearch.candidates[0];
      if (top) {
        originNode = {
          id: top.id,
          name: top.name,
          area: top.area,
          kind: 'hub',
          coordinates: top.coordinates,
          description: top.displayName,
        };
      }
    } else if (originNodeId) {
      originNode = resolveNetworkNode({ nodeId: originNodeId });
    }

    let destinationNode: RoadNetworkNode | null = null;
    if (destinationCoordinates) {
      destinationNode = {
        id: 'confirmed-dest-pin',
        name: destinationText?.trim() || 'Selected Destination Pin',
        area: `${destinationCoordinates.lat.toFixed(4)}, ${destinationCoordinates.lng.toFixed(4)}`,
        kind: 'hub',
        coordinates: destinationCoordinates,
        description: destinationText?.trim() || 'Confirmed map destination pin.',
      };
    } else if (destinationText?.trim()) {
      const destSearch = await searchPlacesIntelligently(destinationText, originNode?.coordinates);
      const top = destSearch.candidates[0];
      if (top) {
        destinationNode = {
          id: top.id,
          name: top.name,
          area: top.area,
          kind: 'hub',
          coordinates: top.coordinates,
          description: top.displayName,
        };
      }
    } else if (destinationNodeId) {
      destinationNode = resolveNetworkNode({ nodeId: destinationNodeId });
    }

    if (!originNode) {
      const payload: ApiErrorPayload = {
        error:
          'Could not resolve that starting location. Use Search Suggestions, click Use Current GPS, or drop a pin on the map.',
        code: 'INVALID_INPUT',
        retryable: true,
      };
      res.status(400).json(payload);
      return;
    }

    if (!destinationNode) {
      const payload: ApiErrorPayload = {
        error:
          'Could not resolve that destination. Try selecting a suggested match, pasting a Google Maps link, or clicking the map to drop a destination pin.',
        code: 'INVALID_INPUT',
        retryable: true,
      };
      res.status(400).json(payload);
      return;
    }

    const tRouteStart = Date.now();
    // 1. Prefer Valhalla vehicle-specific costing profiles (motorcycle, auto, bus, truck)
    //    returning multiple genuine candidate routes; fallback to OSRM only if unavailable.
    const valhallaResult = await fetchValhallaVehicleRoutes({
      vehicle,
      origin: originNode.coordinates,
      destination: destinationNode.coordinates,
    });

    let candidateRawRoutes = valhallaResult.routes;
    let activeProviderMode: 'valhalla_osm' | 'osm_osrm' = 'valhalla_osm';
    let activeNetworkLabel = VALHALLA_NETWORK_LABEL;
    let activeProfileUsed = valhallaResult.profileUsed;

    if (candidateRawRoutes.length === 0) {
      candidateRawRoutes = await fetchOsrmCandidateRoutes(
        originNode.coordinates,
        destinationNode.coordinates,
      );
      activeProviderMode = 'osm_osrm';
      activeNetworkLabel = OSM_NETWORK_LABEL;
      activeProfileUsed = 'osrm:driving (fallback)';
    }
    const routingMs = Date.now() - tRouteStart;

    if (candidateRawRoutes.length === 0) {
      const payload: ApiErrorPayload = {
        error:
          'Neither Valhalla nor OSRM could retrieve drivable routes between those locations right now. Try closer landmarks or adjust your pinned destination.',
        code: 'UPSTREAM_ERROR',
        retryable: true,
      };
      res.status(502).json(payload);
      return;
    }

    const tEvidenceStart = Date.now();
    // 2. Retrieve actual OpenStreetMap road attributes from BOTH Valhalla trace_attributes
    //    (exact edge_walk along each route polyline) AND Overpass (for extra maxheight/maxweight/hgv tags)
    const [valhallaEdgeWaysByRoute, overpassWaysByRoute] = await Promise.all([
      activeProviderMode === 'valhalla_osm'
        ? Promise.all(
            valhallaResult.encodedShapes.map((shape) =>
              fetchValhallaTraceAttributes(shape, activeProfileUsed.split(':')[1] || 'auto'),
            ),
          )
        : Promise.resolve(candidateRawRoutes.map(() => [] as OsmWayAttributeRecord[])),
      fetchOsmRoadAttributesForRoutesBatch(
        candidateRawRoutes.map((route) =>
          route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
        ),
      ),
    ]);
    const evidenceEnrichmentMs = Date.now() - tEvidenceStart;

    // Merge Valhalla edge attributes + Overpass restriction tags cleanly per route
    const osmWaysByRoute: OsmWayAttributeRecord[][] = candidateRawRoutes.map((_, idx) => {
      const merged = new Map<number, OsmWayAttributeRecord>();
      for (const w of valhallaEdgeWaysByRoute[idx] ?? []) {
        merged.set(w.id, w);
      }
      for (const ow of overpassWaysByRoute[idx] ?? []) {
        const existing = merged.get(ow.id);
        merged.set(ow.id, existing ? { ...existing, ...ow, exactRouteEdge: true } : ow);
      }
      return Array.from(merged.values());
    });

    const routingResult = evaluateRealWorldOsmRoutes({
      vehicle,
      originNode,
      destinationNode,
      osrmRoutes: candidateRawRoutes,
      intelligence,
      osmWaysByRoute,
      routingProfileUsed: activeProfileUsed,
    });

    // Transparently disclose single-route or limited-evidence provider conditions
    const limitationNotes: string[] = [];
    if (candidateRawRoutes.length === 1) {
      limitationNotes.push(
        `Only 1 candidate route was returned by ${activeProviderMode === 'valhalla_osm' ? 'Valhalla' : 'OSRM'} for this corridor.`,
      );
    }
    if (osmWaysByRoute.every((w) => w.length === 0)) {
      limitationNotes.push(
        'OpenStreetMap road attribute tags could not be retrieved from Overpass; vehicle compatibility relies on routing profile and matched community intelligence.',
      );
    }

    const tGeminiStart = Date.now();
    const explanation = await generateRouteExplanation({
      vehicle,
      origin: originNode,
      destination: destinationNode,
      result: routingResult,
      includeGemini: includeGeminiExplanation,
      language,
    });
    const geminiExplanationMs = Date.now() - tGeminiStart;

    const responsePayload: NavigationRouteResponse = {
      providerMode: activeProviderMode,
      googleMapsConfigured: isGoogleMapsConfigured(),
      networkLabel: activeNetworkLabel,
      dataDisclaimer: OSM_DATA_DISCLAIMER,
      vehicle,
      origin: originNode,
      destination: destinationNode,
      originInputMode: originCoordinates ? 'current_location' : 'manual_text',
      userSuppliedStartCoords: originCoordinates,
      verificationRequired: routingResult.verificationRequired,
      verificationReason: routingResult.verificationReason,
      providerLimitationsNote:
        limitationNotes.length > 0 ? limitationNotes.join(' ') : undefined,
      routingProfileUsed: activeProfileUsed,
      recommendedRoute: routingResult.recommendedRoute,
      candidateRoutes: routingResult.candidateRoutes,
      excludedRoutes: routingResult.excludedRoutes,
      allBottlenecks: routingResult.allBottlenecks,
      ambulanceGuidance: routingResult.ambulanceGuidance,
      lastMileAccessPoints: routingResult.lastMileAccessPoints,
      intelligenceSummary: {
        aiObservationsConsidered: intelligence.aiObservations.length,
        humanFeedbackConsidered: intelligence.humanFeedback.length,
        fieldReportsConsidered: intelligence.fieldReports.length,
        matchedRecordsCount: routingResult.matchedRecordsCount,
      },
      explanation,
      timingMs: {
        geocodingMs: 0,
        routingMs,
        evidenceEnrichmentMs,
        geminiExplanationMs,
        totalMs: routingMs + evidenceEnrichmentMs + geminiExplanationMs,
      },
      computedAt: new Date().toISOString(),
    };

    logInfo('POST /api/navigation/routes', 'Computed real-world vehicle-specific OSM routes', {
      providerMode: activeProviderMode,
      routingProfileUsed: activeProfileUsed,
      vehicle,
      origin: originNode.name,
      destination: destinationNode.name,
      compatibleRoutes: routingResult.candidateRoutes.length,
      excludedRoutes: routingResult.excludedRoutes.length,
    });

    res.json(responsePayload);
    return;
  }

  // Demonstration Road Network path (for deterministic hackathon showcase presets)
  const originNode = resolveNetworkNode({
    nodeId: originNodeId,
    text: originText,
    coordinates: originCoordinates,
  });

  const destinationNode = resolveNetworkNode({
    nodeId: destinationNodeId,
    text: destinationText,
  });

  if (!originNode || !destinationNode) {
    const payload: ApiErrorPayload = {
      error: 'Enter both a starting location and destination to find suitable routes.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  if (originNode.id === destinationNode.id) {
    const payload: ApiErrorPayload = {
      error: 'Starting location and destination must be different.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const routingResult = computeVehicleAwareRoutes({
    vehicle,
    originNode,
    destinationNode,
    intelligence,
  });

  const explanation = await generateRouteExplanation({
    vehicle,
    origin: originNode,
    destination: destinationNode,
    result: routingResult,
    includeGemini: includeGeminiExplanation,
    language,
  });

  const responsePayload: NavigationRouteResponse = {
    providerMode: 'demonstration_graph',
    googleMapsConfigured: isGoogleMapsConfigured(),
    networkLabel: DEMO_NETWORK_LABEL,
    dataDisclaimer: DEMO_DATA_DISCLAIMER,
    vehicle,
    origin: originNode,
    destination: destinationNode,
    originInputMode: originCoordinates
      ? 'current_location'
      : originNodeId
        ? 'selected_node'
        : 'manual_text',
    userSuppliedStartCoords: originCoordinates,
    verificationRequired: routingResult.verificationRequired,
    verificationReason: routingResult.verificationReason,
    recommendedRoute: routingResult.recommendedRoute,
    candidateRoutes: routingResult.candidateRoutes,
    excludedRoutes: routingResult.excludedRoutes,
    allBottlenecks: routingResult.allBottlenecks,
    ambulanceGuidance: routingResult.ambulanceGuidance,
    lastMileAccessPoints: routingResult.lastMileAccessPoints,
    intelligenceSummary: {
      aiObservationsConsidered: intelligence.aiObservations.length,
      humanFeedbackConsidered: intelligence.humanFeedback.length,
      fieldReportsConsidered: intelligence.fieldReports.length,
      matchedRecordsCount: routingResult.matchedRecordsCount,
    },
    explanation,
    computedAt: new Date().toISOString(),
  };

  res.json(responsePayload);
});
