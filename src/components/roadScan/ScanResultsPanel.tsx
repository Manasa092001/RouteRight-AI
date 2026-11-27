/**
 * Purpose: Structured road analysis results card renderer for RouteRight AI.
 * Use cases: Displays a self-contained analysis card for an uploaded photograph (or an
 * explicitly combined multi-angle road scan) including its thumbnail, filename, non-road
 * rejection notice OR full six-vehicle accessibility breakdown, detected hazards, mandatory
 * ambulance caution notice, and clearly separated Human Field Feedback overrides.
 */

import { AlertTriangle, Ban, Edit3, FileImage, ShieldAlert } from 'lucide-react';
import {
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type AiRoadObservationRecord,
  type HumanFeedbackRecord,
  type VehicleType,
} from '../../../shared/roadTypes';
import { getLatestHumanCorrectionsByVehicle } from '../../../shared/roadValidation';
import { SafeRoadImage } from '../common/SafeRoadImage';
import { StatusIndicator, getStatusSurfaceClass } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

interface ScanResultsPanelProps {
  observation: AiRoadObservationRecord;
  humanFeedback: readonly HumanFeedbackRecord[];
  cardIndex?: number;
  totalCards?: number;
  onOpenFeedback: (
    observation: AiRoadObservationRecord,
    vehicle: VehicleType,
    originalAiStatus: AccessibilityStatus,
  ) => void;
}

const HAZARD_CATEGORY_LABELS: Record<string, string> = {
  narrow_passage: 'Narrow passage',
  road_damage: 'Road damage',
  obstacles: 'Obstacles',
  parked_vehicles: 'Parked vehicles',
  sharp_turn: 'Sharp turn / visibility',
  visible_restriction: 'Visible restriction',
  overhead_wires: 'Overhead wires',
  surface_water: 'Surface water',
};

/**
 * Formats an ISO timestamp into a concise, readable date/time string.
 */
function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * Formats a byte count into a human-friendly KB/MB label for verified request metadata.
 */
function formatByteSize(bytes?: number): string | null {
  if (!bytes || bytes <= 0) {
    return null;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Renders an individual Road Scan AI Observation card and any separately stored Human Field Feedback.
 */
export function ScanResultsPanel({
  observation,
  humanFeedback,
  cardIndex,
  totalCards,
  onOpenFeedback,
}: ScanResultsPanelProps) {
  const { aiResult } = observation;
  const latestCorrections = getLatestHumanCorrectionsByVehicle(observation.id, humanFeedback);
  const observationFeedbackList = humanFeedback.filter((fb) => fb.observationId === observation.id);
  const primaryImage = observation.images[0];
  const displayFilename = observation.sourceFilename || primaryImage?.label || observation.roadLabel;
  const isCombinedScan = observation.analysisMode === 'combined' && observation.images.length > 1;
  const formattedSize = formatByteSize(primaryImage?.byteLength);

  // Clean non-road image rejection presentation (with thumbnail + filename, zero vehicle scores)
  if (!aiResult.isRoadImage) {
    return (
      <section
        id={`scan-card-${observation.id}`}
        aria-label={`Non-road image rejection for ${displayFilename}`}
        className="rounded-xl border border-rose-500/40 bg-[#0D1B2A] p-5 sm:p-6 space-y-5 scroll-mt-24"
        data-testid="non-road-rejection"
      >
        <div className="flex flex-col sm:flex-row items-start gap-4">
          {primaryImage?.previewUrl && (
            <div className="w-full sm:w-44 shrink-0 overflow-hidden rounded-lg border border-rose-500/35 bg-[#081423]">
              <div className="aspect-[4/3] w-full">
                <SafeRoadImage
                  src={primaryImage.previewUrl}
                  alt={displayFilename}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
              {typeof cardIndex === 'number' && typeof totalCards === 'number' && totalCards > 1 && (
                <>
                  <span className="font-mono font-semibold text-slate-200">
                    Photo {cardIndex + 1} of {totalCards}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-medium text-rose-300">Non-Road Image Rejected</span>
              <span aria-hidden="true">·</span>
              <span>{observation.modelName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatTimestamp(observation.createdAt)}</span>
              {observation.cachedHit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-300">Cached result</span>
                </>
              )}
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400">
                <Ban className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="text-lg font-semibold text-slate-100">
                  No Drivable Road Detected
                </h2>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300">
                  <FileImage className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{displayFilename}</span>
                  {primaryImage?.mimeType && (
                    <span className="text-slate-500">
                      ({primaryImage.mimeType}
                      {formattedSize ? ` · ${formattedSize}` : ''})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">
              {aiResult.rejectionReason ||
                'This image does not appear to show a street, lane, highway, or drivable path.'}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-slate-700/60 bg-[#081423] p-4 space-y-1 text-sm">
          <div className="text-xs font-medium text-slate-400">What the model observed</div>
          <p className="text-slate-200">{aiResult.sceneSummary}</p>
        </div>

        <p className="text-xs text-slate-400">
          No vehicle accessibility classifications were generated for this photograph. Upload a clear exterior photograph of a road, lane, bridge, or highway to evaluate vehicle suitability.
        </p>
      </section>
    );
  }

  return (
    <article
      id={`scan-card-${observation.id}`}
      className="space-y-6 rounded-2xl border border-slate-700/50 bg-[#0A1624] p-4 sm:p-6 scroll-mt-24"
      data-testid="scan-results-panel"
      data-observation-id={observation.id}
    >
      {/* Header Summary Card with Prominent Thumbnail + Filename */}
      <section className="rounded-xl border border-slate-700/50 bg-[#0D1B2A] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start gap-5">
          {/* Primary Photograph Thumbnail for Independent Scans */}
          {!isCombinedScan && primaryImage?.previewUrl && (
            <div className="w-full md:w-52 shrink-0 overflow-hidden rounded-lg border border-slate-700/60 bg-[#081423]">
              <div className="aspect-[4/3] w-full">
                <SafeRoadImage
                  src={primaryImage.previewUrl}
                  alt={displayFilename}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="px-2.5 py-1.5 text-[11px] font-mono text-slate-300 truncate border-t border-slate-800">
                {displayFilename}
              </div>
            </div>
          )}

          <div className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                {typeof cardIndex === 'number' && typeof totalCards === 'number' && totalCards > 1 && (
                  <>
                    <span className="font-mono font-semibold text-slate-100">
                      Photo {cardIndex + 1} of {totalCards}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="font-medium text-teal-400">
                  {isCombinedScan ? 'Combined Multi-Angle AI Observation' : 'Independent AI Observation'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{observation.modelName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatTimestamp(observation.createdAt)}</span>
                {observation.cachedHit && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-300">Cached result</span>
                  </>
                )}
              </div>

              <h2 className="text-xl font-semibold text-slate-100 break-words">
                {observation.roadLabel}
              </h2>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-mono text-slate-300">
                  <FileImage className="w-3.5 h-3.5 text-teal-400 shrink-0" aria-hidden="true" />
                  {displayFilename}
                </span>
                {primaryImage?.mimeType && !isCombinedScan && (
                  <span className="font-mono text-slate-500">
                    {primaryImage.mimeType}
                    {formattedSize ? ` · ${formattedSize}` : ''}
                  </span>
                )}
              </div>

              <p className="text-sm text-slate-300 leading-relaxed max-w-3xl">
                {aiResult.sceneSummary}
              </p>
            </div>

            <div className="flex flex-col items-start lg:items-end text-xs text-slate-400 shrink-0 space-y-1">
              <span>
                Visual confidence:{' '}
                <strong className="font-medium text-slate-200 capitalize">{aiResult.confidence}</strong>
              </span>
              <span className="font-mono tabular-nums">
                {aiResult.imageCountAnalyzed}{' '}
                {aiResult.imageCountAnalyzed === 1 ? 'photo analyzed' : 'angles combined'}
              </span>
            </div>
          </div>
        </div>

        {/* Multi-Angle Thumbnail Strip (when explicitly combined) */}
        {isCombinedScan && observation.images.some((img) => img.previewUrl) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {observation.images
              .filter((img) => img.previewUrl)
              .map((img) => (
                <div
                  key={img.id}
                  className="overflow-hidden rounded-lg border border-slate-700/60 bg-[#081423]"
                >
                  <div className="aspect-[4/3] w-full">
                    <SafeRoadImage
                      src={img.previewUrl}
                      alt={img.label}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="px-2.5 py-1.5 text-[11px] font-mono text-slate-300 truncate border-t border-slate-800">
                    {img.label}
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Qualitative Road Condition Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-800/80 pt-5 text-sm">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-400">Road character</div>
            <p className="text-slate-200 leading-relaxed">{aiResult.roadCharacter}</p>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-400">Surface condition</div>
            <p className="text-slate-200 leading-relaxed">{aiResult.surfaceCondition}</p>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-400">Turns and visibility</div>
            <p className="text-slate-200 leading-relaxed">{aiResult.turningAndVisibility}</p>
          </div>
        </div>
      </section>

      {/* Mandatory Ambulance Safety Caution Notice */}
      <div
        role="note"
        className="flex items-start gap-3.5 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] px-5 py-4"
      >
        <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 text-sm">
          <div className="font-semibold text-amber-200">Emergency & Verification Caution</div>
          <p className="text-slate-200 leading-relaxed">{aiResult.ambulanceSafetyNotice}</p>
          <p className="text-xs text-slate-400">{aiResult.limitationsNote}</p>
        </div>
      </div>

      {/* Six-Vehicle Accessibility Grid */}
      <section aria-label="Vehicle accessibility breakdown" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-semibold text-slate-100">Vehicle Accessibility Breakdown</h3>
          <span className="text-xs text-slate-400">
            AI observations and human field corrections are displayed separately
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {VEHICLE_CATALOG.map((meta) => {
            const assessment = aiResult.vehicleAssessments.find((a) => a.vehicle === meta.id);
            if (!assessment) {
              return null;
            }
            const humanOverride = latestCorrections[meta.id];

            return (
              <article
                key={meta.id}
                data-testid={`vehicle-card-${meta.id}`}
                className="flex flex-col justify-between rounded-xl border border-slate-700/55 bg-[#0D1B2A] p-5 space-y-4"
              >
                <div className="space-y-4">
                  {/* Vehicle Identity & AI Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-700/60 bg-[#081423] text-teal-400">
                        <VehicleIcon vehicle={meta.id} className="w-8 h-8" />
                      </div>
                      <div>
                        <h4 className="text-base font-semibold text-slate-100">{meta.label}</h4>
                        <div className="text-xs text-slate-400">AI Observation</div>
                      </div>
                    </div>
                  </div>

                  {/* AI Classification Box */}
                  <div
                    className={`rounded-lg border px-3.5 py-3 space-y-2 ${getStatusSurfaceClass(assessment.status)}`}
                  >
                    <div className="text-sm">
                      <StatusIndicator status={assessment.status} />
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">{assessment.reason}</p>
                    <p className="text-xs text-slate-300 border-t border-slate-700/40 pt-2">
                      <span className="font-medium text-slate-200">Driver warning:</span>{' '}
                      {assessment.driverWarning}
                    </p>
                  </div>

                  {/* Strictly Separate Human Field Feedback Block */}
                  {humanOverride && (
                    <div
                      data-testid={`human-override-${meta.id}`}
                      className="rounded-lg border border-teal-500/35 bg-[#081423] px-3.5 py-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-teal-300">Human Field Verification</span>
                        <span className="text-slate-400">
                          {humanOverride.contributorName} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatTimestamp(humanOverride.createdAt)}
                          </span>
                        </span>
                      </div>
                      <div className="text-sm">
                        <StatusIndicator status={humanOverride.correctedStatus} />
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {humanOverride.supportingObservation}
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-800/80 pt-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">
                    {humanOverride ? 'Field feedback logged' : 'Know this road?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenFeedback(observation, meta.id, assessment.status)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/60 hover:text-teal-300 transition-colors whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    Correct {meta.shortLabel}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Detected Road Hazards & Observations */}
      <section className="rounded-xl border border-slate-700/50 bg-[#0D1B2A] p-5 sm:p-6 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-100">Detected Road Conditions & Hazards</h3>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {aiResult.hazards.length} {aiResult.hazards.length === 1 ? 'finding' : 'findings'}
          </span>
        </div>

        {aiResult.hazards.length === 0 ? (
          <p className="text-sm text-slate-400">
            No major visible hazards were flagged in this photograph. Standard live road caution still applies.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {aiResult.hazards.map((hazard, index) => (
              <div key={`${hazard.category}-${index}`} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        hazard.severity === 'high'
                          ? 'text-rose-400'
                          : hazard.severity === 'moderate'
                            ? 'text-amber-400'
                            : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-slate-100">{hazard.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{HAZARD_CATEGORY_LABELS[hazard.category] ?? hazard.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{hazard.severity} impact</span>
                    <span aria-hidden="true">·</span>
                    <span>{hazard.temporaryFactor ? 'Likely temporary' : 'Structural / persistent'}</span>
                  </div>
                </div>
                <p className="text-sm text-slate-300 pl-6 leading-relaxed">{hazard.evidence}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Full Human Feedback Audit Trail for This Observation */}
      {observationFeedbackList.length > 0 && (
        <section className="rounded-xl border border-teal-500/30 bg-[#0D1B2A] p-5 sm:p-6 space-y-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-100">
              Human Field Corrections Log
            </h3>
            <span className="text-xs font-mono tabular-nums text-teal-400">
              {observationFeedbackList.length}{' '}
              {observationFeedbackList.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {observationFeedbackList.map((entry) => {
              const vMeta = VEHICLE_CATALOG.find((v) => v.id === entry.vehicle);
              return (
                <div key={entry.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100">
                        {vMeta?.label ?? entry.vehicle}
                      </span>
                      <span className="text-xs text-slate-500">AI:</span>
                      <StatusIndicator status={entry.originalAiStatus} compact />
                      <span className="text-xs text-slate-500">→ Field verified:</span>
                      <StatusIndicator status={entry.correctedStatus} compact />
                    </div>
                    <span className="text-xs text-slate-400">
                      {entry.contributorName} ·{' '}
                      <span className="font-mono tabular-nums">{formatTimestamp(entry.createdAt)}</span>
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">{entry.supportingObservation}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
}
