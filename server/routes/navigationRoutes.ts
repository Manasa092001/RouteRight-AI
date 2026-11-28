/**
 * Purpose: Express API routes for Phase 3 Vehicle-Aware Navigation.
 * Use cases: Serves GET /api/navigation/network (demonstration road graph & provider status)
 * and POST /api/navigation/routes (dynamic vehicle-aware route computation, live Road
 * Intelligence matching, predictive bottlenecks, last-mile access points, and Gemini 4 Neon
 * route accessibility explanations).
 */

import { Router, type Request, type Response } from 'express';
import {
  NavigationRouteRequestSchema,
  type NavigationNetworkResponse,
  type NavigationRouteResponse,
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
 * Returns the active routing provider mode, demonstration road graph, and scenario presets.
 */
navigationRouter.get('/network', (_req: Request, res: Response) => {
  const payload: NavigationNetworkResponse = {
    providerMode: 'demonstration_graph',
    googleMapsConfigured: isGoogleMapsConfigured(),
    networkLabel: DEMO_NETWORK_LABEL,
    dataDisclaimer: DEMO_DATA_DISCLAIMER,
    nodes: [...DEMO_ROAD_NODES],
    segments: [...DEMO_ROAD_SEGMENTS],
    demoScenarios: [...DEMO_SCENARIO_PRESETS],
  };

  res.json(payload);
});

/**
 * POST /api/navigation/routes
 * Dynamically computes and ranks vehicle-aware candidate routes using live Road Intelligence.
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
    originNodeId,
    originText,
    originCoordinates,
    destinationNodeId,
    destinationText,
    includeGeminiExplanation,
    language,
  } = parsed.data;

  const originNode = resolveNetworkNode({
    nodeId: originNodeId,
    text: originText,
    coordinates: originCoordinates,
  });

  const destinationNode = resolveNetworkNode({
    nodeId: destinationNodeId,
    text: destinationText,
  });

  if (!originNode) {
    const payload: ApiErrorPayload = {
      error:
        'Starting location could not be matched to a node on the demonstration road network. Select a starting landmark or use Current Location.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  if (!destinationNode) {
    const payload: ApiErrorPayload = {
      error:
        'Destination could not be matched to a node on the demonstration road network. Select a destination landmark from the list.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  if (originNode.id === destinationNode.id) {
    const payload: ApiErrorPayload = {
      error: 'Starting location and destination must be different landmarks.',
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const intelligence = intelligenceStore.getSnapshot();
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

  const originInputMode = originCoordinates
    ? 'current_location'
    : originNodeId
      ? 'selected_node'
      : 'manual_text';

  const responsePayload: NavigationRouteResponse = {
    providerMode: 'demonstration_graph',
    googleMapsConfigured: isGoogleMapsConfigured(),
    networkLabel: DEMO_NETWORK_LABEL,
    dataDisclaimer: DEMO_DATA_DISCLAIMER,
    vehicle,
    origin: originNode,
    destination: destinationNode,
    originInputMode,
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

  logInfo('POST /api/navigation/routes', 'Computed vehicle-aware navigation routes', {
    vehicle,
    origin: originNode.id,
    destination: destinationNode.id,
    compatibleRoutes: routingResult.candidateRoutes.length,
    excludedRoutes: routingResult.excludedRoutes.length,
    verificationRequired: routingResult.verificationRequired,
    explanationSource: explanation.source,
  });

  res.json(responsePayload);
});
