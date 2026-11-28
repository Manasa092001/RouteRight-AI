/**
 * Purpose: Gemini 4 Neon route accessibility explainer for RouteRight AI Phase 3 Navigation.
 * Use cases: Produces grounded, plain-language route explanations comparing recommended vs.
 * excluded corridors, summarizing predictive bottlenecks, evidence coverage, and emergency
 * verification steps. Falls back transparently to deterministic synthesis if Gemini is unavailable.
 */

import { GoogleGenAI, Type } from '@google/genai';
import { resolveGeminiModelName } from '../config/appConfig';
import type {
  RoadNetworkNode,
  RouteGeminiExplanation,
} from '../../shared/navigationTypes';
import { VEHICLE_CATALOG, type VehicleType } from '../../shared/roadTypes';
import { MANDATORY_AMBULANCE_NOTICE } from '../../shared/roadValidation';
import { logInfo, logWarn } from '../utils/logger';
import type { ComputeVehicleRoutesResult } from './vehicleRoutingEngine';

const ROUTE_EXPLANATION_TIMEOUT_MS = 4_500;
const routeExplanationCache = new Map<string, { value: RouteGeminiExplanation; cachedAt: number }>();
const ROUTE_EXPLANATION_CACHE_TTL_MS = 1000 * 60 * 20;

const ROUTE_EXPLAINER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: '2-sentence plain-language summary of the routing outcome for the selected vehicle.',
    },
    whyPreferred: {
      type: Type.STRING,
      description: 'Concise explanation of why the recommended route is preferred or why verification is required.',
    },
    keyWarnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 4 concise warnings grounded strictly in the provided bottlenecks, restrictions, or unverified segments.',
    },
    verificationChecklist: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 3 practical driver or dispatcher checks before departing.',
    },
  },
  required: ['summary', 'whyPreferred', 'keyWarnings', 'verificationChecklist'],
};

/**
 * Builds a deterministic, strictly factual explanation when Gemini is skipped or unavailable.
 */
export function buildDeterministicRouteExplanation(params: {
  vehicle: VehicleType;
  origin: RoadNetworkNode;
  destination: RoadNetworkNode;
  result: ComputeVehicleRoutesResult;
  fallbackReason?: string;
}): RouteGeminiExplanation {
  const { vehicle, origin, destination, result, fallbackReason } = params;
  const vehicleLabel = VEHICLE_CATALOG.find((v) => v.id === vehicle)?.label ?? vehicle;

  const warnings: string[] = [];
  if (result.verificationRequired && result.verificationReason) {
    warnings.push(result.verificationReason);
  }
  for (const bn of result.allBottlenecks.slice(0, 3)) {
    warnings.push(`${bn.segmentName}: ${bn.title} (${bn.severity} severity).`);
  }
  if (vehicle === 'ambulance') {
    warnings.push(MANDATORY_AMBULANCE_NOTICE);
  }

  const checklist: string[] = [
    'Confirm live traffic, temporary roadblocks, and posted municipal signs along the corridor.',
  ];
  if (result.recommendedRoute && result.recommendedRoute.unverifiedSegmentCount > 0) {
    checklist.push(
      `Verify unverified segment(s): ${result.recommendedRoute.unverifiedSegments.join(', ')}.`,
    );
  }
  if (result.lastMileAccessPoints.length > 0) {
    const lm = result.lastMileAccessPoints[0];
    checklist.push(
      `Evaluate last-mile staging at ${lm.nodeName} (${lm.remainingDistanceKm} km from ${destination.name}).`,
    );
  }

  if (!result.recommendedRoute) {
    return {
      source: 'deterministic_fallback',
      modelName: 'deterministic-routing-engine',
      summary: `No sufficiently supported route was found for ${vehicleLabel} from ${origin.name} to ${destination.name} on the demonstration road network. ${result.excludedRoutes.length} candidate corridor(s) were excluded due to verified restrictions or hazards.`,
      whyPreferred:
        result.lastMileAccessPoints.length > 0
          ? `Rather than recommending an unsafe final segment, the engine identified ${result.lastMileAccessPoints[0].nodeName} as a potential last-mile access point for human verification.`
          : 'Human field verification is required before dispatching this vehicle.',
      keyWarnings: warnings.slice(0, 4),
      verificationChecklist: checklist.slice(0, 3),
      generatedAt: new Date().toISOString(),
      fallbackReason,
    };
  }

  const rec = result.recommendedRoute;
  return {
    source: 'deterministic_fallback',
    modelName: 'deterministic-routing-engine',
    summary: `For ${vehicleLabel} travelling from ${origin.name} to ${destination.name} on the demonstration road network, ${rec.corridorName} ranks #1 (${rec.totalDistanceKm} km, ~${rec.estimatedDurationMin} min demo estimate, suitability ${rec.scoreBreakdown.suitabilityScore}/100, ${rec.evidenceCoveragePercent}% evidence coverage).`,
    whyPreferred:
      rec.preferredOverAlternativeSummary ??
      'Selected by deterministic multi-factor scoring across vehicle restrictions, hazards, and evidence coverage.',
    keyWarnings: warnings.slice(0, 4),
    verificationChecklist: checklist.slice(0, 3),
    generatedAt: new Date().toISOString(),
    fallbackReason,
  };
}

/**
 * Generates an explainable route accessibility summary using Gemini 4 Neon,
 * falling back transparently to deterministic synthesis if credentials or quota are unavailable.
 */
export async function generateRouteExplanation(params: {
  vehicle: VehicleType;
  origin: RoadNetworkNode;
  destination: RoadNetworkNode;
  result: ComputeVehicleRoutesResult;
  includeGemini: boolean;
  language?: string;
}): Promise<RouteGeminiExplanation> {
  const { vehicle, origin, destination, result, includeGemini, language } = params;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!includeGemini || !apiKey) {
    return buildDeterministicRouteExplanation({
      vehicle,
      origin,
      destination,
      result,
      fallbackReason: !includeGemini
        ? 'Gemini explanation disabled by request'
        : 'GEMINI_API_KEY not configured',
    });
  }

  const modelName = resolveGeminiModelName();
  const vehicleLabel = VEHICLE_CATALOG.find((v) => v.id === vehicle)?.label ?? vehicle;

  const cacheKey = [
    vehicle,
    origin.id,
    destination.id,
    result.recommendedRoute?.corridorName ?? 'none',
    result.recommendedRoute?.totalDistanceKm ?? 0,
    result.excludedRoutes.length,
    language ?? 'en',
  ].join('::');

  const cached = routeExplanationCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < ROUTE_EXPLANATION_CACHE_TTL_MS) {
    return cached.value;
  }

  const compactContext = {
    networkNotice: 'Demonstration Road Network (sample graph data, not live traffic)',
    vehicle: vehicleLabel,
    origin: origin.name,
    destination: destination.name,
    verificationRequired: result.verificationRequired,
    verificationReason: result.verificationReason ?? null,
    recommendedRoute: result.recommendedRoute
      ? {
          corridorName: result.recommendedRoute.corridorName,
          distanceKm: result.recommendedRoute.totalDistanceKm,
          demoDurationMin: result.recommendedRoute.estimatedDurationMin,
          suitabilityScore: result.recommendedRoute.scoreBreakdown.suitabilityScore,
          evidenceCoveragePercent: result.recommendedRoute.evidenceCoveragePercent,
          unverifiedSegments: result.recommendedRoute.unverifiedSegments,
          preferredReason: result.recommendedRoute.preferredOverAlternativeSummary,
        }
      : null,
    alternativeRoutes: result.candidateRoutes.slice(1, 3).map((r) => ({
      corridorName: r.corridorName,
      distanceKm: r.totalDistanceKm,
      suitabilityScore: r.scoreBreakdown.suitabilityScore,
      evidenceCoveragePercent: r.evidenceCoveragePercent,
    })),
    excludedRoutes: result.excludedRoutes.slice(0, 3).map((r) => ({
      corridorName: r.corridorName,
      distanceKm: r.totalDistanceKm,
      exclusionReasons: r.exclusionReasons,
    })),
    lastMileAccessPoints: result.lastMileAccessPoints.map((lm) => ({
      nodeName: lm.nodeName,
      remainingDistanceKm: lm.remainingDistanceKm,
      approachCorridorName: lm.approachCorridorName,
    })),
    bottlenecks: result.allBottlenecks.slice(0, 5).map((b) => ({
      segmentName: b.segmentName,
      title: b.title,
      severity: b.severity,
      temporaryFactor: b.temporaryFactor,
    })),
  };

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await Promise.race([
      ai.models.generateContent({
        model: modelName,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `You are RouteRight AI's vehicle-aware navigation explainer. Explain the deterministic routing outcome below in clear, cautious, plain language${language && language !== 'en' ? ` in the user's preferred language (${language})` : ''}.
RULES:
- Never fabricate measurements, GPS coordinates, or live traffic data.
- Clearly treat distances/times as estimated free-flow or demonstration network values.
- For motorcycles/scooters, never refer to them as bicycles.
- For ambulances, NEVER guarantee emergency vehicle safety; always require live dispatch and clearance confirmation.
- Stay strictly grounded in the JSON facts below.

ROUTING DATA:
${JSON.stringify(compactContext)}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: ROUTE_EXPLAINER_SCHEMA,
          temperature: 0.2,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini explanation timed out after 4.5s')), ROUTE_EXPLANATION_TIMEOUT_MS),
      ),
    ]);

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty Gemini route explanation response');
    }

    const parsed = JSON.parse(text) as {
      summary?: string;
      whyPreferred?: string;
      keyWarnings?: string[];
      verificationChecklist?: string[];
    };

    const keyWarnings = Array.isArray(parsed.keyWarnings)
      ? parsed.keyWarnings.filter((w) => typeof w === 'string' && w.trim().length > 0).slice(0, 4)
      : [];

    if (
      vehicle === 'ambulance' &&
      !keyWarnings.some((w) => /live|dispatch|verify|guarantee/i.test(w))
    ) {
      keyWarnings.push(MANDATORY_AMBULANCE_NOTICE);
    }

    logInfo('generateRouteExplanation', 'Generated Gemini route accessibility explanation', {
      modelName,
      vehicle,
      recommendedCorridor: result.recommendedRoute?.corridorName ?? 'none',
    });

    const built: RouteGeminiExplanation = {
      source: 'gemini-4-neon',
      modelName,
      summary: parsed.summary?.trim() || 'Route evaluation completed.',
      whyPreferred:
        parsed.whyPreferred?.trim() ||
        result.recommendedRoute?.preferredOverAlternativeSummary ||
        'Ranked by deterministic vehicle-aware accessibility scoring.',
      keyWarnings,
      verificationChecklist: Array.isArray(parsed.verificationChecklist)
        ? parsed.verificationChecklist
            .filter((c) => typeof c === 'string' && c.trim().length > 0)
            .slice(0, 3)
        : ['Verify live traffic and posted local restrictions before departing.'],
      generatedAt: new Date().toISOString(),
    };
    if (routeExplanationCache.size > 120) {
      const oldest = routeExplanationCache.keys().next().value;
      if (oldest) routeExplanationCache.delete(oldest);
    }
    routeExplanationCache.set(cacheKey, { value: built, cachedAt: Date.now() });
    return built;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    logWarn('generateRouteExplanation', 'Gemini route explainer fell back to deterministic summary', {
      modelName,
      reason,
    });
    return buildDeterministicRouteExplanation({
      vehicle,
      origin,
      destination,
      result,
      fallbackReason: `Gemini explanation unavailable (${reason.slice(0, 120)})`,
    });
  }
}
