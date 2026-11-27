/**
 * Purpose: Express API routes for persistent road intelligence, human feedback corrections,
 * and standalone field road reports.
 * Use cases: Serves GET /api/intelligence, POST /api/feedback, and POST /api/reports while
 * preserving strict separation between AI observations and human field records.
 */

import { Router, type Request, type Response } from 'express';
import {
  CreateFeedbackRequestSchema,
  CreateFieldReportRequestSchema,
} from '../../shared/roadValidation';
import type { ApiErrorPayload } from '../../shared/roadTypes';
import { intelligenceStore } from '../services/intelligenceStore';
import { logInfo } from '../utils/logger';

export const intelligenceRouter = Router();

/**
 * GET /api/intelligence
 * Returns separated arrays of AI road observations, human corrections, and field reports.
 */
intelligenceRouter.get('/intelligence', (_req: Request, res: Response) => {
  const snapshot = intelligenceStore.getSnapshot();
  logInfo('GET /api/intelligence', 'Serving road intelligence snapshot', {
    aiObservations: snapshot.aiObservations.length,
    humanFeedback: snapshot.humanFeedback.length,
    fieldReports: snapshot.fieldReports.length,
  });
  res.json(snapshot);
});

/**
 * POST /api/feedback
 * Persists a human accessibility correction linked to an AI observation without mutating
 * the original AI prediction.
 */
intelligenceRouter.post('/feedback', (req: Request, res: Response) => {
  const parsed = CreateFeedbackRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid feedback submission.';
    const payload: ApiErrorPayload = {
      error: firstIssue,
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const {
    observationId,
    vehicle,
    correctedStatus,
    supportingObservation,
    contributorName,
    verificationContext,
  } = parsed.data;

  const targetObservation = intelligenceStore.findObservationById(observationId);
  if (!targetObservation) {
    const payload: ApiErrorPayload = {
      error: 'The referenced AI road scan could not be found.',
      code: 'NOT_FOUND',
      retryable: false,
    };
    res.status(404).json(payload);
    return;
  }

  const aiVehicle = targetObservation.aiResult.vehicleAssessments.find((v) => v.vehicle === vehicle);
  const originalAiStatus = aiVehicle?.status ?? 'amber';

  const saved = intelligenceStore.addHumanFeedback({
    observationId,
    vehicle,
    originalAiStatus,
    correctedStatus,
    supportingObservation,
    contributorName,
    verificationContext,
  });

  res.status(201).json({ feedback: saved });
});

/**
 * POST /api/reports
 * Persists a standalone driver/field road condition report in the separate fieldReports collection.
 */
intelligenceRouter.post('/reports', (req: Request, res: Response) => {
  const parsed = CreateFieldReportRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid road report submission.';
    const payload: ApiErrorPayload = {
      error: firstIssue,
      code: 'INVALID_INPUT',
      retryable: false,
    };
    res.status(400).json(payload);
    return;
  }

  const saved = intelligenceStore.addFieldReport(parsed.data);
  res.status(201).json({ report: saved });
});
