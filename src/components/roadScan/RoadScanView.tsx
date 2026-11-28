/**
 * Purpose: Primary Road Scan feature view combining image intake, Independent vs Combined
 * analysis mode orchestration, stale-result clearing, side-by-side comparison table,
 * per-photograph analysis cards, and separate human feedback submission.
 * Use cases: Main Phase 1 workspace where drivers upload/capture one or multiple road
 * photographs, inspect independent six-vehicle classifications per photo, and submit
 * human field corrections.
 */

import { useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import type {
  AccessibilityStatus,
  AiRoadObservationRecord,
  AnalyzeRoadRequestImage,
  HumanFeedbackRecord,
  ScanAnalysisMode,
  VehicleType,
} from '../../../shared/roadTypes';
import type { SampleRoadImage } from '../../data/sampleImages';
import {
  ApiClientError,
  analyzeRoadPhotos,
  type ScannerConfigResponse,
} from '../../services/apiClient';
import { CameraCaptureModal } from './CameraCaptureModal';
import { FeedbackModal } from './FeedbackModal';
import { ImageIntakePanel } from './ImageIntakePanel';
import { ScanComparisonTable } from './ScanComparisonTable';
import { ScanResultsPanel } from './ScanResultsPanel';

interface RoadScanViewProps {
  scannerConfig: ScannerConfigResponse | null;
  activeObservations: readonly AiRoadObservationRecord[];
  humanFeedback: readonly HumanFeedbackRecord[];
  onObservationsCreated: (observations: AiRoadObservationRecord[]) => void;
  onClearActiveObservations: () => void;
  onSubmitFeedback: (payload: {
    observationId: string;
    vehicle: VehicleType;
    correctedStatus: AccessibilityStatus;
    supportingObservation: string;
    contributorName: string;
    verificationContext: HumanFeedbackRecord['verificationContext'];
  }) => Promise<void>;
}

/**
 * Renders the interactive Road Scan feature tab with independent per-image analysis,
 * multi-photo comparison table, stale-result clearing, and human feedback workflows.
 */
export function RoadScanView({
  scannerConfig,
  activeObservations,
  humanFeedback,
  onObservationsCreated,
  onClearActiveObservations,
  onSubmitFeedback,
}: RoadScanViewProps) {
  const resultsAnchorRef = useRef<HTMLDivElement | null>(null);
  const [queuedImages, setQueuedImages] = useState<AnalyzeRoadRequestImage[]>([]);
  const [analysisMode, setAnalysisMode] = useState<ScanAnalysisMode>('independent');
  const [roadLabel, setRoadLabel] = useState('');
  const [areaContext, setAreaContext] = useState('');
  const [latitudeInput, setLatitudeInput] = useState('');
  const [longitudeInput, setLongitudeInput] = useState('');
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanError, setScanError] = useState<ApiClientError | null>(null);
  const [feedbackTarget, setFeedbackTarget] = useState<{
    observation: AiRoadObservationRecord;
    vehicle: VehicleType;
    originalAiStatus: AccessibilityStatus;
  } | null>(null);

  const maxImages = scannerConfig?.maxImagesPerScan ?? 5;

  /**
   * Appends newly uploaded, captured, or fetched photographs and clears outdated results
   * immediately so previous scan outputs are never confused with newly selected images.
   */
  function handleAddImages(incoming: AnalyzeRoadRequestImage[]): void {
    setScanError(null);
    onClearActiveObservations();
    setQueuedImages((prev) => [...prev, ...incoming].slice(0, maxImages));
  }

  /**
   * Removes a photograph from the queue and clears outdated results.
   */
  function handleRemoveImage(idx: number): void {
    setScanError(null);
    onClearActiveObservations();
    setQueuedImages((prev) => prev.filter((_, i) => i !== idx));
  }

  /**
   * Switches between Independent Roads and Same Road, Multiple Angles and clears outdated results.
   */
  function handleAnalysisModeChange(nextMode: ScanAnalysisMode): void {
    if (nextMode === analysisMode) {
      return;
    }
    setAnalysisMode(nextMode);
    setScanError(null);
    onClearActiveObservations();
  }

  /**
   * Adds a sample photograph into the queue and clears any previous results immediately.
   */
  function handleSelectSamplePreset(
    _sample: SampleRoadImage,
    prepared: AnalyzeRoadRequestImage,
  ): void {
    setScanError(null);
    onClearActiveObservations();
    setQueuedImages((prev) => [...prev, prepared].slice(0, maxImages));
  }

  /**
   * Submits queued road photographs to the server-side Gemini multimodal route using the
   * active analysis mode ('independent' by default, or 'combined' when explicitly chosen).
   */
  async function handleAnalyze(): Promise<void> {
    if (queuedImages.length === 0) {
      return;
    }

    setIsAnalyzing(true);
    setScanError(null);
    onClearActiveObservations();

    try {
      const parsedLat = Number.parseFloat(latitudeInput.trim());
      const parsedLng = Number.parseFloat(longitudeInput.trim());
      const suppliedCoordinates =
        latitudeInput.trim().length > 0 &&
        longitudeInput.trim().length > 0 &&
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        parsedLng >= -180 &&
        parsedLng <= 180
          ? { latitude: parsedLat, longitude: parsedLng }
          : undefined;

      const response = await analyzeRoadPhotos({
        images: queuedImages,
        analysisMode,
        roadLabel: roadLabel.trim() || undefined,
        areaContext: areaContext.trim() || undefined,
        ...(suppliedCoordinates ? { coordinates: suppliedCoordinates } : {}),
      });
      const resultList =
        Array.isArray(response.observations) && response.observations.length > 0
          ? response.observations
          : [response.observation];

      onObservationsCreated(resultList);
      requestAnimationFrame(() => {
        resultsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setScanError(err);
      } else {
        setScanError(
          new ApiClientError({
            error: err instanceof Error ? err.message : 'Road scan failed unexpectedly.',
            code: 'UPSTREAM_ERROR',
            retryable: true,
          }),
        );
      }
    } finally {
      setIsAnalyzing(false);
    }
  }

  /**
   * Clears the current intake queue, outdated scan results, and error banner for a fresh scan.
   */
  function handleResetQueue(): void {
    setQueuedImages([]);
    setRoadLabel('');
    setAreaContext('');
    setLatitudeInput('');
    setLongitudeInput('');
    setScanError(null);
    onClearActiveObservations();
  }

  /**
   * Smoothly scrolls from a comparison table row to its corresponding independent result card.
   */
  function handleScrollToCard(observationId: string): void {
    const el = document.getElementById(`scan-card-${observationId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="space-y-8">
      {/* Page Intro Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
            Road Accessibility Scan
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            The right road for the right vehicle. Inspect any road photograph to detect narrow
            passages, road damage, obstacles, sharp turns, and vehicle suitability before committing
            to a route.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
          <span>Green: Potentially suitable</span>
          <span aria-hidden="true">·</span>
          <span>Amber: Needs verification</span>
          <span aria-hidden="true">·</span>
          <span>Red: Likely unsuitable</span>
        </div>
      </div>

      {/* Intake Panel */}
      <ImageIntakePanel
        queuedImages={queuedImages}
        maxImages={maxImages}
        analysisMode={analysisMode}
        roadLabel={roadLabel}
        areaContext={areaContext}
        latitudeInput={latitudeInput}
        longitudeInput={longitudeInput}
        isAnalyzing={isAnalyzing}
        onAnalysisModeChange={handleAnalysisModeChange}
        onAddImages={handleAddImages}
        onRemoveImage={handleRemoveImage}
        onClearAll={handleResetQueue}
        onRoadLabelChange={setRoadLabel}
        onAreaContextChange={setAreaContext}
        onLatitudeChange={setLatitudeInput}
        onLongitudeChange={setLongitudeInput}
        onOpenCamera={() => setIsCameraOpen(true)}
        onAnalyze={handleAnalyze}
        onSelectSamplePreset={handleSelectSamplePreset}
      />

      {/* Structured Error / Quota Handling */}
      {scanError && (
        <div
          role="alert"
          data-testid="scan-error-banner"
          className="rounded-xl border border-rose-500/45 bg-rose-500/[0.08] p-5 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-rose-200">{scanError.message}</h3>
                {scanError.guidance && (
                  <p className="text-xs text-slate-300 leading-relaxed">{scanError.guidance}</p>
                )}
              </div>
            </div>
            {scanError.retryable && queuedImages.length > 0 && (
              <button
                type="button"
                onClick={handleAnalyze}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry Scan
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading Skeleton during Gemini Analysis */}
      {isAnalyzing && (
        <section
          aria-live="polite"
          aria-label="Analyzing road photographs"
          className="rounded-xl border border-slate-700/50 bg-[#0D1B2A] p-6 space-y-5"
        >
          <div className="space-y-2">
            <div className="text-sm font-medium text-teal-400">
              {queuedImages.length > 1 && analysisMode === 'independent'
                ? `Independently analyzing ${queuedImages.length} photographs with Gemini multimodal intelligence...`
                : 'Analyzing road width, surface, obstacles, turns, and vehicle clearance...'}
            </div>
            <div className="h-3 w-3/4 rounded bg-slate-800 animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-slate-800 animate-pulse" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-44 rounded-xl border border-slate-800 bg-[#081423] p-5 space-y-3"
              >
                <div className="h-8 w-36 rounded bg-slate-800 animate-pulse" />
                <div className="h-3 w-full rounded bg-slate-800 animate-pulse" />
                <div className="h-3 w-5/6 rounded bg-slate-800 animate-pulse" />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Observation Results: Comparison Table (when > 1 photo) + Individual Cards */}
      {!isAnalyzing && activeObservations.length > 0 && (
        <div
          ref={resultsAnchorRef}
          className="space-y-6 scroll-mt-20"
          data-testid="active-scan-results"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">
              Showing {activeObservations.length}{' '}
              {activeObservations.length === 1
                ? 'analysis result'
                : 'independent photograph results'}
            </span>
            <button
              type="button"
              onClick={onClearActiveObservations}
              className="text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              Clear results
            </button>
          </div>

          {activeObservations.length > 1 && (
            <ScanComparisonTable
              observations={activeObservations}
              humanFeedback={humanFeedback}
              onSelectCard={handleScrollToCard}
            />
          )}

          <div className="space-y-8">
            {activeObservations.map((obs, idx) => (
              <ScanResultsPanel
                key={obs.id}
                observation={obs}
                humanFeedback={humanFeedback}
                cardIndex={idx}
                totalCards={activeObservations.length}
                onOpenFeedback={(observation, vehicle, originalAiStatus) =>
                  setFeedbackTarget({ observation, vehicle, originalAiStatus })
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* Modals */}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={(img) => handleAddImages([img])}
      />

      {feedbackTarget && (
        <FeedbackModal
          isOpen={true}
          observationId={feedbackTarget.observation.id}
          roadLabel={feedbackTarget.observation.roadLabel}
          vehicle={feedbackTarget.vehicle}
          originalAiStatus={feedbackTarget.originalAiStatus}
          onClose={() => setFeedbackTarget(null)}
          onSubmitFeedback={onSubmitFeedback}
        />
      )}
    </div>
  );
}
