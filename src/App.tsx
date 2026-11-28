/**
 * Purpose: Root React application component for RouteRight AI 2.0 (Phases 1–4).
 * Use cases: Manages user-defined default language (first-launch selector + RTL support +
 * Settings), URL-parameterized multi-tab Emergency Corridor views, and cross-tab
 * Road Scan, Navigate, Report Road, and Road Intelligence workflows.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LANGUAGE_CATALOG,
  resolveLanguagePack,
} from '../shared/i18nCatalog';
import type {
  AccessibilityStatus,
  AiRoadObservationRecord,
  FieldRoadReportRecord,
  HazardCategory,
  HumanFeedbackRecord,
  VehicleType,
} from '../shared/roadTypes';
import { LanguageSelectionModal } from './components/common/LanguageSelectionModal';
import { EmergencyCorridorView } from './components/emergency/EmergencyCorridorView';
import { GlobalEmergencyAlertBanner } from './components/emergency/GlobalEmergencyAlertBanner';
import { RoadIntelligenceView } from './components/intelligence/RoadIntelligenceView';
import { AppNavigation, type AppTab } from './components/layout/AppNavigation';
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

const LANGUAGE_STORAGE_KEY = 'routeright_user_lang';

function readInitialUrlState(): {
  tab: AppTab;
  emergencyView: 'operator' | 'driver';
  driverId: string;
} {
  if (typeof window === 'undefined') {
    return { tab: 'navigate', emergencyView: 'operator', driverId: 'driver-ahead' };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');
  const validTabs: AppTab[] = [
    'navigate',
    'road-scan',
    'emergency',
    'report-road',
    'road-intelligence',
  ];
  const tab: AppTab = validTabs.includes(rawTab as AppTab) ? (rawTab as AppTab) : 'navigate';
  const emergencyView = params.get('view') === 'driver' ? 'driver' : 'operator';
  const driverId = params.get('driverId') || 'driver-ahead';
  return { tab, emergencyView, driverId };
}

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), []);
  const [activeTab, setActiveTab] = useState<AppTab>(initialUrl.tab);

  // User-defined default language (never hardcoded to English on first launch)
  const [userLanguage, setUserLanguage] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [languageModalOpen, setLanguageModalOpen] = useState<boolean>(() => {
    try {
      return !window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const resolvedLanguage = useMemo(() => resolveLanguagePack(userLanguage), [userLanguage]);

  // Apply Unicode direction (LTR/RTL) and document lang attribute cleanly
  useEffect(() => {
    document.documentElement.dir = resolvedLanguage.dir;
    document.documentElement.lang = resolvedLanguage.resolvedCode;
  }, [resolvedLanguage]);

  function handleSaveUserLanguage(languageCode: string): void {
    setUserLanguage(languageCode);
    setLanguageModalOpen(false);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, languageCode);
    } catch {
      // Ignore storage errors in private mode
    }
  }

  const languageBadgeLabel = useMemo(() => {
    if (!userLanguage) return 'Select Language';
    const match = LANGUAGE_CATALOG.find((l) => l.code === userLanguage);
    return match ? match.nativeName : userLanguage;
  }, [userLanguage]);

  const [scannerConfig, setScannerConfig] = useState<ScannerConfigResponse | null>(null);
  const [aiObservations, setAiObservations] = useState<AiRoadObservationRecord[]>([]);
  const [humanFeedback, setHumanFeedback] = useState<HumanFeedbackRecord[]>([]);
  const [fieldReports, setFieldReports] = useState<FieldRoadReportRecord[]>([]);
  const [activeObservations, setActiveObservations] = useState<AiRoadObservationRecord[]>([]);
  const [isLoadingIntelligence, setIsLoadingIntelligence] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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
        if (current.length === 0) return [];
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

  function handleObservationsCreated(observations: AiRoadObservationRecord[]): void {
    const newIds = new Set(observations.map((item) => item.id));
    setAiObservations((prev) => [...observations, ...prev.filter((item) => !newIds.has(item.id))]);
    setActiveObservations(observations);
  }

  function handleClearActiveObservations(): void {
    setActiveObservations([]);
  }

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

  function handleInspectObservation(observation: AiRoadObservationRecord): void {
    setActiveObservations([observation]);
    setActiveTab('road-scan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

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
        languageCode={userLanguage}
        languageLabel={languageBadgeLabel}
        translations={resolvedLanguage.pack}
        onOpenLanguageSettings={() => setLanguageModalOpen(true)}
      />

      <LanguageSelectionModal
        isOpen={languageModalOpen}
        isFirstLaunch={!userLanguage}
        currentLanguage={userLanguage}
        onSelectLanguage={handleSaveUserLanguage}
        onClose={() => setLanguageModalOpen(false)}
      />

      <GlobalEmergencyAlertBanner
        driverId={initialUrl.driverId}
        userLanguage={userLanguage}
        suppressed={activeTab === 'emergency'}
      />

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-24 lg:pb-14">
        {resolvedLanguage.fallbackUsed && resolvedLanguage.fallbackNotice && (
          <div
            role="status"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200"
          >
            <span>{resolvedLanguage.fallbackNotice}</span>
            <button
              type="button"
              onClick={() => setLanguageModalOpen(true)}
              className="underline font-medium text-amber-100"
            >
              Change Language
            </button>
          </div>
        )}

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
            preferredLanguage={userLanguage}
            aiObservations={aiObservations}
            humanFeedback={humanFeedback}
            fieldReports={fieldReports}
            onGoToScan={handleStartNewScan}
            onInspectObservation={handleInspectObservation}
            onSubmitFieldReport={handleSubmitFieldReport}
          />
        )}

        {activeTab === 'emergency' && (
          <EmergencyCorridorView
            initialView={initialUrl.emergencyView}
            initialDriverId={initialUrl.driverId}
            userLanguage={userLanguage}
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

      <footer className="border-t border-slate-800/80 py-5 pb-20 lg:pb-5">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>RouteRight AI · The right road for the right vehicle.</span>
          <span className="font-mono text-[11px] text-slate-400">
            Build v{typeof __APP_BUILD_VERSION__ !== 'undefined' ? __APP_BUILD_VERSION__ : '2.0.6'} · Commit{' '}
            {typeof __APP_GIT_COMMIT__ !== 'undefined' ? __APP_GIT_COMMIT__ : 'local'}
          </span>
        </div>
      </footer>
    </div>
  );
}
