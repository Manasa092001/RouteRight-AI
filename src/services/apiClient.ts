/**
 * Purpose: Typed HTTP client for communicating with the RouteRight AI Express backend.
 * Use cases: Calls server-side Gemini road scan, authorized URL fetch, road intelligence
 * retrieval, human feedback submission, standalone field reports, and Phase 3 navigation APIs.
 */

import type {
  DriverDirection,
  EmergencyCorridorSnapshot,
  EmergencyJourneyMode,
  ParticipatingDriver,
} from '../../shared/emergencyTypes';
import type {
  ImportedMapLinkResponse,
  LatLngPoint,
  NavigationNetworkResponse,
  NavigationRouteRequest,
  NavigationRouteResponse,
  PlaceSearchResponse,
} from '../../shared/navigationTypes';
import type {
  AccessibilityStatus,
  AnalyzeRoadApiResponse,
  AnalyzeRoadRequestPayload,
  ApiErrorPayload,
  FieldRoadReportRecord,
  HazardCategory,
  HumanFeedbackRecord,
  RoadIntelligenceSnapshot,
  VehicleType,
} from '../../shared/roadTypes';

export class ApiClientError extends Error {
  public readonly code: ApiErrorPayload['code'] | 'NETWORK_ERROR';
  public readonly retryable: boolean;
  public readonly guidance?: string;

  constructor(payload: {
    error: string;
    code: ApiErrorPayload['code'] | 'NETWORK_ERROR';
    retryable: boolean;
    guidance?: string;
  }) {
    super(payload.error);
    this.name = 'ApiClientError';
    this.code = payload.code;
    this.retryable = payload.retryable;
    this.guidance = payload.guidance;
  }
}

export interface ScannerConfigResponse {
  modelName: string;
  decisionModelName?: string;
  decisionsEnabled?: boolean;
  promptVersion?: string;
  defaultAnalysisMode?: 'independent' | 'combined';
  maxImagesPerScan: number;
  maxSingleImageMb: number;
  allowedMimeTypes: string[];
  cachedEntries: number;
}

/**
 * Parses an Express JSON response and raises a structured ApiClientError on non-2xx responses.
 */
async function parseJsonResponse<T>(response: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errPayload = body as Partial<ApiErrorPayload> | null;
    throw new ApiClientError({
      error: errPayload?.error ?? `Request failed with status ${response.status}.`,
      code: errPayload?.code ?? 'UPSTREAM_ERROR',
      retryable: Boolean(errPayload?.retryable),
      guidance: errPayload?.guidance,
    });
  }

  return body as T;
}

/**
 * Fetches non-sensitive server scanner configuration (configured Gemini model and limits).
 */
export async function fetchScannerConfig(): Promise<ScannerConfigResponse> {
  const response = await fetch('/api/road-scan/config');
  return parseJsonResponse<ScannerConfigResponse>(response);
}

/**
 * Sends one or more road photographs to the server-side Gemini multimodal analysis route.
 */
export async function analyzeRoadPhotos(
  payload: AnalyzeRoadRequestPayload,
): Promise<AnalyzeRoadApiResponse> {
  try {
    const response = await fetch('/api/road-scan/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await parseJsonResponse<AnalyzeRoadApiResponse>(response);
  } catch (error) {
    if (error instanceof ApiClientError) {
      throw error;
    }
    throw new ApiClientError({
      error: 'Unable to reach the RouteRight AI analysis server.',
      code: 'NETWORK_ERROR',
      retryable: true,
      guidance: 'Check your connection and retry the scan.',
    });
  }
}

/**
 * Fetches an authorized online road image via the server-side SSRF-protected proxy.
 */
export async function fetchOnlineRoadImage(url: string): Promise<{
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  label: string;
}> {
  const response = await fetch('/api/road-scan/fetch-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return parseJsonResponse(response);
}

/**
 * Loads the persisted Road Intelligence snapshot (AI observations, human feedback, field reports).
 */
export async function fetchRoadIntelligence(): Promise<RoadIntelligenceSnapshot> {
  const response = await fetch('/api/intelligence');
  return parseJsonResponse<RoadIntelligenceSnapshot>(response);
}

/**
 * Submits a human vehicle accessibility correction stored separately from the AI observation.
 */
export async function submitHumanFeedback(input: {
  observationId: string;
  vehicle: VehicleType;
  correctedStatus: AccessibilityStatus;
  supportingObservation: string;
  contributorName: string;
  verificationContext: HumanFeedbackRecord['verificationContext'];
}): Promise<{ feedback: HumanFeedbackRecord }> {
  const response = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonResponse(response);
}

/**
 * Submits a standalone human field report from the Report Road or Navigate views.
 */
export async function submitFieldRoadReport(input: {
  roadLabel: string;
  areaContext: string;
  reportedBy: string;
  observedHazards: HazardCategory[];
  vehicleGuidance: Record<VehicleType, AccessibilityStatus>;
  fieldNotes: string;
  temporaryCondition: boolean;
  attachedPhotoPreview?: string;
}): Promise<{ report: FieldRoadReportRecord }> {
  const response = await fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return parseJsonResponse(response);
}

/**
 * Loads the Phase 3 demonstration road network, provider status, and scenario presets.
 */
export async function fetchNavigationNetwork(): Promise<NavigationNetworkResponse> {
  const response = await fetch('/api/navigation/network');
  return parseJsonResponse<NavigationNetworkResponse>(response);
}

/**
 * Computes dynamic vehicle-aware candidate routes, bottlenecks, last-mile staging points,
 * and Gemini 4 Neon route accessibility explanations.
 */
export async function computeNavigationRoutes(
  payload: NavigationRouteRequest,
  signal?: AbortSignal,
): Promise<NavigationRouteResponse> {
  const response = await fetch('/api/navigation/routes', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonResponse<NavigationRouteResponse>(response);
}

/**
 * Searches real-world places/addresses with normalization and progressive fallback.
 */
export async function searchNavigationPlaces(
  query: string,
  biasCoords?: LatLngPoint,
): Promise<PlaceSearchResponse> {
  const params = new URLSearchParams({ q: query });
  if (biasCoords) {
    params.set('lat', String(biasCoords.lat));
    params.set('lng', String(biasCoords.lng));
  }
  const response = await fetch(`/api/navigation/places/search?${params.toString()}`);
  return parseJsonResponse<PlaceSearchResponse>(response);
}

/**
 * Imports a user-pasted Google Maps or OpenStreetMap shared link safely.
 */
export async function importSharedMapLinkApi(url: string): Promise<ImportedMapLinkResponse> {
  const response = await fetch('/api/navigation/import-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return parseJsonResponse<ImportedMapLinkResponse>(response);
}

/**
 * Authorizes a demonstration-only emergency operator session token.
 */
export async function authorizeDemoOperator(
  operatorName: string,
  mode: EmergencyJourneyMode = 'demonstration',
): Promise<{ token: string; operatorName: string; mode: 'demonstration' }> {
  const response = await fetch('/api/emergency/operator/authorize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operatorName, mode }),
  });
  return parseJsonResponse(response);
}

/**
 * Fetches the current Smart Emergency Corridor snapshot.
 */
export async function fetchEmergencyState(): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch('/api/emergency/state');
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Activates a simulated emergency corridor journey on a confirmed route.
 */
export async function activateEmergencyJourney(
  operatorToken: string,
  payload: {
    mode?: EmergencyJourneyMode;
    corridorPreset?: 'default_metro' | 'bengaluru_banashankari';
    originNodeId: string;
    destinationNodeId: string;
    routeId?: string;
    advanceWarningKm?: number;
    proximityWarningKm?: number;
  },
): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch('/api/emergency/journey/activate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-operator-token': operatorToken,
    },
    body: JSON.stringify({ mode: payload.mode ?? 'demonstration', ...payload }),
  });
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Sets the simulated ambulance's exact progress along its confirmed route (for progress slider).
 */
export async function setEmergencyProgressKm(
  operatorToken: string,
  journeyId: string,
  distanceKm: number,
): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch(`/api/emergency/journey/${encodeURIComponent(journeyId)}/progress`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-operator-token': operatorToken,
    },
    body: JSON.stringify({ distanceKm }),
  });
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Moves the simulated ambulance forward along its confirmed route.
 */
export async function advanceEmergencyJourney(
  operatorToken: string,
  journeyId: string,
  stepKm: number = 0.55,
): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch(`/api/emergency/journey/${encodeURIComponent(journeyId)}/advance`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-operator-token': operatorToken,
    },
    body: JSON.stringify({ stepKm }),
  });
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Switches the active ambulance route and recalculates the alert corridor.
 */
export async function switchEmergencyRoute(
  operatorToken: string,
  journeyId: string,
  routeId: string,
): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch(`/api/emergency/journey/${encodeURIComponent(journeyId)}/route`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-operator-token': operatorToken,
    },
    body: JSON.stringify({ routeId }),
  });
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Ends the active emergency journey and cancels all driver notifications.
 */
export async function endEmergencyJourney(
  operatorToken: string,
  journeyId: string,
): Promise<EmergencyCorridorSnapshot> {
  const response = await fetch(`/api/emergency/journey/${encodeURIComponent(journeyId)}/end`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-operator-token': operatorToken,
    },
    body: JSON.stringify({}),
  });
  return parseJsonResponse<EmergencyCorridorSnapshot>(response);
}

/**
 * Registers or updates a simulated driver's location, direction, and independent preferred language.
 */
export async function registerEmergencyDriver(payload: {
  driverId: string;
  label: string;
  segmentId: string;
  segmentProgress: number;
  direction: DriverDirection;
  preferredLanguage: string;
  locationConsent: boolean;
  isRealLocation?: boolean;
}): Promise<{ driver: ParticipatingDriver; snapshot: EmergencyCorridorSnapshot }> {
  const response = await fetch('/api/emergency/drivers/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}
