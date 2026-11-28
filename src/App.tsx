/**
 * Purpose: Root React application component for RouteRight AI (Phase 1).
 * Use cases: Manages top-level navigation across Navigate, Road Scan, Report Road, and
 * Road Intelligence, synchronizes persisted AI & human intelligence from the Express API,
 * and coordinates cross-tab inspection workflows.
 */

import { useCallback, useEffect, useState } from 'react';
import type {
  AccessibilityStatus,
  AiRoadObservationRecord,
  FieldRoadReportRecord,
  HazardCategory,
  HumanFeedbackRecord,
  VehicleType,
} from '../shared/roadTypes';
import { AppNavigation, type AppTab } from './components/layout/AppNavigation';
import { RoadIntelligenceView } from './components/intelligence/RoadIntelligenceView';
import { NavigateView } from './components/navigate/NavigateView';
import { ReportRoadView } from './components/reportRoad/ReportRoadView';
import { RoadScanView } from './components/roadScan/RoadScanView';
import {
  fetchRoadIntelligence,
  fetchScannerConfig,
  submitFieldRoadReport,
  submitHumanFeedback,
  type ScannerConfigResponse,
} from './services/apiClient';

/**
 * Renders the full RouteRight AI Phase 1 application shell.
 */
export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('road-scan');
  const [scannerConfig, setScannerConfig] = useState<ScannerConfigResponse | null>(null);
  const [aiObservations, setAiObservations] = useState<AiRoadObservationRecord[]>([]);
  const [humanFeedback, setHumanFeedback] = useState<HumanFeedbackRecord[]>([]);
  const [fieldReports, setFieldReports] = useState<FieldRoadReportRecord[]>([]);
  const [activeObservations, setActiveObservations] = useState<AiRoadObservationRecord[]>([]);
  const [isLoadingIntelligence, setIsLoadingIntelligence] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  /**
   * Loads persisted road intelligence and server scanner config on application mount.
   * Never auto-populates stale observations into the active Road Scan workspace.
   */
  const loadBackendData = useCallback(async () => {
    setIsLoadingIntelligence(true);
    setLoadError(null);
    try {
      const [configData, intelligenceData] = await Promise.all([
        fetchScannerConfig(),
        fetchRoadIntelligence(),
      ]);
      setScannerConfig(configData);
      setAiObservations(intelligenceData.aiObservations);
      setHumanFeedback(intelligenceData.humanFeedback);
      setFieldReports(intelligenceData.fieldReports);
      setActiveObservations((current) => {
        if (current.length === 0) {
          return [];
        }
        return current.map(
          (obs) => intelligenceData.aiObservations.find((item) => item.id === obs.id) ?? obs,
        );
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load road intelligence from server.',
      );
    } finally {
      setIsLoadingIntelligence(false);
    }
  }, []);

  useEffect(() => {
    loadBackendData();
  }, [loadBackendData]);

  /**
   * Prepends newly completed AI road observation(s) and displays their independent cards.
   */
  function handleObservationsCreated(observations: AiRoadObservationRecord[]): void {
    const newIds = new Set(observations.map((item) => item.id));
    setAiObservations((prev) => [...observations, ...prev.filter((item) => !newIds.has(item.id))]);
    setActiveObservations(observations);
  }

  /**
   * Clears currently displayed scan results in the Road Scan workspace.
   */
  function handleClearActiveObservations(): void {
    setActiveObservations([]);
  }

  /**
   * Submits human field feedback to the server and updates local state cleanly.
   */
  async function handleSubmitHumanFeedback(payload: {
    observationId: string;
    vehicle: VehicleType;
    correctedStatus: AccessibilityStatus;
    supportingObservation: string;
    contributorName: string;
    verificationContext: HumanFeedbackRecord['verificationContext'];
  }): Promise<void> {
    const response = await submitHumanFeedback(payload);
    setHumanFeedback((prev) => [response.feedback, ...prev]);
  }

  /**
   * Submits a standalone field road report and updates local state cleanly.
   */
  async function handleSubmitFieldReport(input: {
    roadLabel: string;
    areaContext: string;
    reportedBy: string;
    observedHazards: HazardCategory[];
    vehicleGuidance: Record<VehicleType, AccessibilityStatus>;
    fieldNotes: string;
    temporaryCondition: boolean;
  }): Promise<void> {
    const response = await submitFieldRoadReport(input);
    setFieldReports((prev) => [response.report, ...prev]);
  }

  /**
   * Opens any stored AI observation in the Road Scan detail view for inspection or feedback.
   */
  function handleInspectObservation(observation: AiRoadObservationRecord): void {
    setActiveObservations([observation]);
    setActiveTab('road-scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * Navigates directly to Road Scan ready for a fresh road photograph upload.
   */
  function handleStartNewScan(): void {
    setActiveObservations([]);
    setActiveTab('road-scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen bg-[#07111E] text-slate-100 flex flex-col">
      <AppNavigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNewScanClick={handleStartNewScan}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-24 md:pb-14">
        {loadError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={loadBackendData}
              className="rounded-md border border-rose-400/40 px-3 py-1 text-xs font-medium text-rose-100 hover:bg-rose-500/20 whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'road-scan' && (
          <RoadScanView
            scannerConfig={scannerConfig}
            activeObservations={activeObservations}
            humanFeedback={humanFeedback}
            onObservationsCreated={handleObservationsCreated}
            onClearActiveObservations={handleClearActiveObservations}
            onSubmitFeedback={handleSubmitHumanFeedback}
          />
        )}

        {activeTab === 'navigate' && (
          <NavigateView
            aiObservations={aiObservations}
            humanFeedback={humanFeedback}
            fieldReports={fieldReports}
            onGoToScan={handleStartNewScan}
            onInspectObservation={handleInspectObservation}
            onSubmitFieldReport={handleSubmitFieldReport}
          />
        )}

        {activeTab === 'report-road' && (
          <ReportRoadView
            onSubmitReport={handleSubmitFieldReport}
            onOpenIntelligence={() => setActiveTab('road-intelligence')}
          />
        )}

        {activeTab === 'road-intelligence' && (
          <RoadIntelligenceView
            aiObservations={aiObservations}
            humanFeedback={humanFeedback}
            fieldReports={fieldReports}
            isLoading={isLoadingIntelligence}
            onInspectObservation={handleInspectObservation}
            onStartNewScan={handleStartNewScan}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-slate-800/80 py-6">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <span>RouteRight AI · The right road for the right vehicle.</span>
          <span>
            AI road observations are visual guidance only · Verify live clearance before driving or emergency dispatch
          </span>
        </div>
      </footer>
    </div>
  );
}
