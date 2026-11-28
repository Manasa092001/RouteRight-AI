/**
 * Purpose: Express API routes for Phase 4 Smart Emergency Corridor, Real-Time SSE
 * Notifications, and Personalized Multilingual Intelligence.
 */

import { Router, type Request, type Response } from 'express';
import {
  ActivateJourneyRequestSchema,
  AdvanceJourneyRequestSchema,
  OperatorAuthorizeRequestSchema,
  RegisterDriverRequestSchema,
  SetJourneyProgressRequestSchema,
  SwitchJourneyRouteRequestSchema,
} from '../../shared/emergencyTypes';
import {
  EmergencyCorridorError,
  emergencyCorridorService,
} from '../services/emergencyCorridorService';
import { translateDynamicTextWithGemini } from '../services/i18nService';
import { universalNotificationDispatcher } from '../services/notificationDispatcher';
import { logInfo } from '../utils/logger';

export const emergencyRouter = Router();

function getOperatorToken(req: Request): string | undefined {
  const header = req.header('x-operator-token')?.trim();
  return header || undefined;
}

function handleCorridorError(res: Response, error: unknown): void {
  if (error instanceof EmergencyCorridorError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
      retryable: false,
    });
    return;
  }
  res.status(500).json({
    error: error instanceof Error ? error.message : 'Emergency corridor request failed.',
    code: 'UPSTREAM_ERROR',
    retryable: true,
  });
}

/**
 * POST /api/emergency/operator/authorize
 * Issues a demonstration-only operator token. Blocks live_emergency mode.
 */
emergencyRouter.post('/operator/authorize', (req: Request, res: Response) => {
  const parsed = OperatorAuthorizeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid operator authorization request.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const auth = emergencyCorridorService.authorizeDemoOperator(
      parsed.data.operatorName,
      parsed.data.mode,
    );
    logInfo('POST /api/emergency/operator/authorize', 'Issued demonstration operator token', {
      operatorName: auth.operatorName,
      mode: auth.mode,
    });
    res.json(auth);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * GET /api/emergency/channels
 * Lists the Universal Notification Architecture adapters (live SSE, browser voice,
 * and clearly labelled simulated SMS & voice-call preview channels) plus recent receipts.
 */
emergencyRouter.get('/channels', (_req: Request, res: Response) => {
  res.json({
    channels: universalNotificationDispatcher.listChannels(),
    recentReceipts: universalNotificationDispatcher.getRecentReceipts(12),
    telecomDisclaimer:
      'Simulated SMS and automated voice-call adapters are demonstration previews only. No real SMS, voice calls, or cell broadcasts are transmitted.',
  });
});

/**
 * GET /api/emergency/state
 * Returns the current emergency corridor snapshot (active journey, simulated drivers, targeting).
 */
emergencyRouter.get('/state', (_req: Request, res: Response) => {
  res.json(emergencyCorridorService.getSnapshot());
});

/**
 * POST /api/emergency/journey/activate
 * Activates a simulated emergency journey on a confirmed ambulance-compatible route.
 */
emergencyRouter.post('/journey/activate', (req: Request, res: Response) => {
  const parsed = ActivateJourneyRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid journey activation request.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const snapshot = emergencyCorridorService.activateJourney({
      operatorToken: getOperatorToken(req),
      mode: parsed.data.mode,
      corridorPreset: parsed.data.corridorPreset,
      originNodeId: parsed.data.originNodeId,
      destinationNodeId: parsed.data.destinationNodeId,
      routeId: parsed.data.routeId,
      advanceWarningKm: parsed.data.advanceWarningKm,
      proximityWarningKm: parsed.data.proximityWarningKm,
    });
    res.status(201).json(snapshot);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * POST /api/emergency/journey/:journeyId/progress
 * Sets the simulated ambulance's exact progress along the confirmed route (progress slider).
 */
emergencyRouter.post('/journey/:journeyId/progress', (req: Request, res: Response) => {
  const parsed = SetJourneyProgressRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid ambulance progress value.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const snapshot = emergencyCorridorService.setAmbulanceProgressKm({
      operatorToken: getOperatorToken(req),
      journeyId: String(req.params.journeyId),
      distanceKm: parsed.data.distanceKm,
    });
    res.json(snapshot);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * POST /api/emergency/journey/:journeyId/advance
 * Moves the simulated ambulance forward along the confirmed route and updates live SSE alerts.
 */
emergencyRouter.post('/journey/:journeyId/advance', (req: Request, res: Response) => {
  const parsed = AdvanceJourneyRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid ambulance step.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const snapshot = emergencyCorridorService.advanceAmbulance({
      operatorToken: getOperatorToken(req),
      journeyId: String(req.params.journeyId),
      stepKm: parsed.data.stepKm,
    });
    res.json(snapshot);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * PUT /api/emergency/journey/:journeyId/route
 * Changes the confirmed ambulance route and immediately recalculates the alert corridor.
 */
emergencyRouter.put('/journey/:journeyId/route', (req: Request, res: Response) => {
  const parsed = SwitchJourneyRouteRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid route switch request.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const snapshot = emergencyCorridorService.switchRoute({
      operatorToken: getOperatorToken(req),
      journeyId: String(req.params.journeyId),
      routeId: parsed.data.routeId,
    });
    res.json(snapshot);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * POST /api/emergency/journey/:journeyId/end
 * Ends the active emergency journey and broadcasts cancellation to all drivers.
 */
emergencyRouter.post('/journey/:journeyId/end', (req: Request, res: Response) => {
  try {
    const snapshot = emergencyCorridorService.endJourney({
      operatorToken: getOperatorToken(req),
      journeyId: String(req.params.journeyId),
    });
    res.json(snapshot);
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * POST /api/emergency/drivers/register
 * Registers or updates a participating simulated driver's location, direction, and preferred language.
 */
emergencyRouter.post('/drivers/register', (req: Request, res: Response) => {
  const parsed = RegisterDriverRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid driver registration.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }
  try {
    const driver = emergencyCorridorService.registerDriver(parsed.data);
    res.json({
      driver,
      snapshot: emergencyCorridorService.getSnapshot(),
    });
  } catch (error) {
    handleCorridorError(res, error);
  }
});

/**
 * GET /api/emergency/events
 * Real-time Server-Sent Events (SSE) stream for multi-tab Operator and Driver views.
 */
emergencyRouter.get('/events', (req: Request, res: Response) => {
  const role = req.query.role === 'operator' ? 'operator' : 'driver';
  const driverId = typeof req.query.driverId === 'string' ? req.query.driverId : undefined;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const unsubscribe = emergencyCorridorService.subscribe(role, res, driverId);
  const heartbeat = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      // Ignore
    }
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

/**
 * POST /api/emergency/i18n/translate
 * Translates dynamic non-urgent text into the user's preferred language via Gemini 4 Neon.
 */
emergencyRouter.post('/i18n/translate', async (req: Request, res: Response) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const targetLanguage =
    typeof req.body?.targetLanguage === 'string' ? req.body.targetLanguage.trim() : '';

  if (!text || !targetLanguage) {
    res.status(400).json({
      error: 'Both text and targetLanguage are required.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
    return;
  }

  const result = await translateDynamicTextWithGemini({ text, targetLanguage });
  res.json(result);
});
