/**
 * Purpose: File-backed persistent JSON store for RouteRight AI road intelligence.
 * Use cases: Persists live AI road scan predictions, human verification corrections, and
 * standalone field road reports in strictly separate collections without injecting
 * hardcoded or mock analysis responses into the workflow.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_CONFIG } from '../config/appConfig';
import type {
  AiRoadObservationRecord,
  FieldRoadReportRecord,
  HumanFeedbackRecord,
  RoadIntelligenceSnapshot,
} from '../../shared/roadTypes';
import { logError, logInfo } from '../utils/logger';

/**
 * Returns an empty RoadIntelligenceSnapshot with zero fabricated or mock analysis records.
 */
function buildEmptySnapshot(): RoadIntelligenceSnapshot {
  return {
    aiObservations: [],
    humanFeedback: [],
    fieldReports: [],
  };
}

class IntelligenceStore {
  private cache: RoadIntelligenceSnapshot | null = null;

  /**
   * Ensures the server data directory exists and loads persisted intelligence safely.
   * Filters out any legacy hardcoded sample-reference records so only genuine scans
   * and verified human records exist in the store.
   */
  private load(): RoadIntelligenceSnapshot {
    if (this.cache) {
      return this.cache;
    }

    const filePath = APP_CONFIG.storage.storeFilePath;
    const dirPath = path.dirname(filePath);

    try {
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }

      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<RoadIntelligenceSnapshot>;
        const rawObservations = Array.isArray(parsed.aiObservations) ? parsed.aiObservations : [];
        const removedSampleIds = new Set(
          rawObservations
            .filter((obs) => obs.isSampleReference || obs.id.startsWith('sample-obs-'))
            .map((obs) => obs.id),
        );

        const cleanedObservations = rawObservations.filter(
          (obs) => !removedSampleIds.has(obs.id),
        );
        const cleanedFeedback = (
          Array.isArray(parsed.humanFeedback) ? parsed.humanFeedback : []
        ).filter((fb) => !removedSampleIds.has(fb.observationId) && !fb.id.startsWith('sample-fb-'));
        const cleanedReports = (
          Array.isArray(parsed.fieldReports) ? parsed.fieldReports : []
        ).filter((rep) => !rep.id.startsWith('sample-report-'));

        this.cache = {
          aiObservations: cleanedObservations,
          humanFeedback: cleanedFeedback,
          fieldReports: cleanedReports,
        };

        if (removedSampleIds.size > 0) {
          this.save(this.cache);
        }
        return this.cache;
      }

      const empty = buildEmptySnapshot();
      this.save(empty);
      return empty;
    } catch (error) {
      logError('IntelligenceStore.load', 'Failed to read persisted store; starting with empty snapshot', {
        reason: error instanceof Error ? error.message : String(error),
      });
      this.cache = buildEmptySnapshot();
      return this.cache;
    }
  }

  /**
   * Atomically writes the separated AI & human intelligence collections to disk.
   */
  private save(snapshot: RoadIntelligenceSnapshot): void {
    this.cache = snapshot;
    const filePath = APP_CONFIG.storage.storeFilePath;
    const tempPath = `${filePath}.tmp`;

    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(tempPath, JSON.stringify(snapshot, null, 2), 'utf-8');
      fs.renameSync(tempPath, filePath);
    } catch (error) {
      logError('IntelligenceStore.save', 'Failed to persist intelligence store to disk', {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Returns a defensive copy of all stored AI observations, human feedback, and field reports.
   */
  getSnapshot(): RoadIntelligenceSnapshot {
    const data = this.load();
    return {
      aiObservations: [...data.aiObservations],
      humanFeedback: [...data.humanFeedback],
      fieldReports: [...data.fieldReports],
    };
  }

  /**
   * Finds a stored AI observation by ID.
   */
  findObservationById(observationId: string): AiRoadObservationRecord | undefined {
    return this.load().aiObservations.find((obs) => obs.id === observationId);
  }

  /**
   * Appends a new AI observation record without touching any human feedback collections.
   */
  addAiObservation(record: Omit<AiRoadObservationRecord, 'id' | 'createdAt'>): AiRoadObservationRecord {
    const data = this.load();
    const created: AiRoadObservationRecord = {
      ...record,
      id: `scan-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };

    const next: RoadIntelligenceSnapshot = {
      ...data,
      aiObservations: [created, ...data.aiObservations].slice(0, 100),
    };
    this.save(next);

    logInfo('IntelligenceStore.addAiObservation', 'Saved AI observation record', {
      observationId: created.id,
      analysisMode: created.analysisMode ?? 'independent',
      sourceFilename: created.sourceFilename,
      isRoadImage: created.aiResult.isRoadImage,
      modelName: created.modelName,
      cachedHit: created.cachedHit,
    });
    return created;
  }

  /**
   * Stores human vehicle classification feedback separately from the AI observation.
   */
  addHumanFeedback(record: Omit<HumanFeedbackRecord, 'id' | 'createdAt'>): HumanFeedbackRecord {
    const data = this.load();
    const created: HumanFeedbackRecord = {
      ...record,
      id: `fb-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };

    const next: RoadIntelligenceSnapshot = {
      ...data,
      humanFeedback: [created, ...data.humanFeedback].slice(0, 250),
    };
    this.save(next);

    logInfo('IntelligenceStore.addHumanFeedback', 'Saved separate human feedback correction', {
      feedbackId: created.id,
      observationId: created.observationId,
      vehicle: created.vehicle,
      originalAiStatus: created.originalAiStatus,
      correctedStatus: created.correctedStatus,
    });
    return created;
  }

  /**
   * Stores a standalone human field report submitted via the Report Road view.
   */
  addFieldReport(record: Omit<FieldRoadReportRecord, 'id' | 'createdAt'>): FieldRoadReportRecord {
    const data = this.load();
    const created: FieldRoadReportRecord = {
      ...record,
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };

    const next: RoadIntelligenceSnapshot = {
      ...data,
      fieldReports: [created, ...data.fieldReports].slice(0, 150),
    };
    this.save(next);

    logInfo('IntelligenceStore.addFieldReport', 'Saved standalone field road report', {
      reportId: created.id,
      hazardCount: created.observedHazards.length,
      temporaryCondition: created.temporaryCondition,
    });
    return created;
  }
}

export const intelligenceStore = new IntelligenceStore();
