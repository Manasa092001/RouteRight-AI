/**
 * Purpose: Shared TypeScript types and Zod schemas for Phase 4 Smart Emergency Corridor
 * and Real-Time Multilingual Driver Notifications.
 * Use cases: Strictly separates simulated demonstration emergency journeys from real-world
 * emergency operations (which remain disabled pending authority verification), tracks
 * deterministic route-based alert targeting, and types SSE real-time events.
 */

import { z } from 'zod';
import type { CandidateRouteEvaluation, LatLngPoint } from './navigationTypes';

export type EmergencyJourneyMode = 'demonstration' | 'live_emergency';

export type EmergencyJourneyStatus = 'active' | 'ended';

export type DriverDirection = 'forward' | 'reverse';

export type EmergencyAlertStage = 'advance' | 'proximity' | 'cleared';

export interface CorridorStageThresholds {
  /** Configurable demo threshold (NOT a validated emergency standard) */
  advanceWarningKm: number;
  /** Configurable demo threshold (NOT a validated emergency standard) */
  proximityWarningKm: number;
  disclaimer: string;
}

export type DriverTargetReason =
  | 'alerted_advance'
  | 'alerted_proximity'
  | 'alerted_ahead'
  | 'behind_ambulance'
  | 'unrelated_road'
  | 'opposite_direction'
  | 'beyond_lookahead'
  | 'stale_location'
  | 'no_active_journey';

export interface ParticipatingDriver {
  driverId: string;
  label: string;
  segmentId: string;
  segmentName: string;
  /** 0.0 (start of segment) to 1.0 (end of segment) along the demonstration road graph */
  segmentProgress: number;
  direction: DriverDirection;
  preferredLanguage: string;
  isSimulated: true;
  locationConsent: boolean;
  coordinates: LatLngPoint;
  lastUpdatedAt: string;
}

export interface EmergencyNotificationPayload {
  alertId: string;
  journeyId: string;
  driverId: string;
  isSimulatedDemo: true;
  status: 'active' | 'expired' | 'cancelled';
  stage: EmergencyAlertStage;
  stageLabel: string;
  reason?: string;
  segmentId: string;
  segmentName: string;
  distanceAheadKm: number;
  etaSeconds: number;
  requestedLanguage: string;
  resolvedLanguage: string;
  dir: 'ltr' | 'rtl';
  speechLocale: string;
  headline: string;
  giveWayInstruction: string;
  safetyDisclaimer: string;
  distanceLabel: string;
  etaLabel: string;
  spokenAnnouncement: string;
  translationSource: 'validated_cache' | 'fallback_english';
  fallbackUsed: boolean;
  fallbackNotice?: string;
  issuedAt: string;
  expiresAt: string;
}

export interface DriverTargetEvaluation {
  driverId: string;
  label: string;
  preferredLanguage: string;
  segmentId: string;
  segmentName: string;
  direction: DriverDirection;
  coordinates: LatLngPoint;
  shouldAlert: boolean;
  alertStage: EmergencyAlertStage;
  reason: DriverTargetReason;
  distanceAheadKm: number | null;
  etaSeconds: number | null;
  activeAlert: EmergencyNotificationPayload | null;
}

export interface ActiveEmergencyJourney {
  journeyId: string;
  mode: 'demonstration';
  status: EmergencyJourneyStatus;
  operatorLabel: string;
  originNodeId: string;
  destinationNodeId: string;
  destinationName: string;
  confirmedRoute: CandidateRouteEvaluation;
  alternativeRoutes: CandidateRouteEvaluation[];
  /** Cumulative distance traveled along the confirmed route (demo km) */
  ambulanceDistanceKm: number;
  /** 0.0 to 1.0 overall progress along the confirmed route */
  progressFraction: number;
  currentSegmentId: string;
  currentSegmentName: string;
  ambulanceCoordinates: LatLngPoint;
  alertCorridorGeometry: LatLngPoint[];
  alertedDriverCount: number;
  startedAt: string;
  updatedAt: string;
  endedAt?: string;
  safetyNotice: string;
}

export interface EmergencyCorridorSnapshot {
  realEmergencyDisabledNotice: string;
  stageThresholds: CorridorStageThresholds;
  activeJourney: ActiveEmergencyJourney | null;
  drivers: ParticipatingDriver[];
  targetEvaluations: DriverTargetEvaluation[];
  serverTime: string;
}

export interface EmergencySseEvent {
  type: 'snapshot' | 'journey_update' | 'driver_alert' | 'alert_cleared';
  timestamp: string;
  snapshot?: EmergencyCorridorSnapshot;
  alert?: EmergencyNotificationPayload;
  clearedReason?: string;
  driverId?: string;
}

export const OperatorAuthorizeRequestSchema = z.object({
  operatorName: z.string().trim().min(2).max(60),
  mode: z.enum(['demonstration', 'live_emergency']).default('demonstration'),
});

export const ActivateJourneyRequestSchema = z.object({
  mode: z.enum(['demonstration', 'live_emergency']).default('demonstration'),
  corridorPreset: z.enum(['default_metro', 'bengaluru_banashankari']).optional().default('default_metro'),
  originNodeId: z.string().trim().min(1).max(80).default('central-hub'),
  destinationNodeId: z.string().trim().min(1).max(80).default('district-hospital'),
  routeId: z.string().trim().min(1).max(120).optional(),
  operatorName: z.string().trim().min(2).max(60).optional(),
  advanceWarningKm: z.number().min(0.5).max(5.0).optional(),
  proximityWarningKm: z.number().min(0.1).max(1.5).optional(),
});

export const AdvanceJourneyRequestSchema = z.object({
  stepKm: z.number().min(0.1).max(2.0).default(0.45),
});

export const SetJourneyProgressRequestSchema = z.object({
  distanceKm: z.number().min(0).max(50),
});

export const SwitchJourneyRouteRequestSchema = z.object({
  routeId: z.string().trim().min(1).max(120),
});

export const RegisterDriverRequestSchema = z.object({
  driverId: z.string().trim().min(2).max(60),
  label: z.string().trim().min(2).max(80),
  segmentId: z.string().trim().min(1).max(80),
  segmentProgress: z.number().min(0).max(1),
  direction: z.enum(['forward', 'reverse']).default('forward'),
  preferredLanguage: z.string().trim().min(2).max(40),
  locationConsent: z.boolean().default(true),
  isRealLocation: z.boolean().default(false),
});
