/**
 * Purpose: Structured road analysis results card renderer for RouteRight AI.
 * Use cases: Displays a self-contained analysis card for an uploaded photograph (or an
 * explicitly combined multi-angle road scan) including its thumbnail, filename, non-road
 * rejection notice OR full six-vehicle accessibility breakdown, detected hazards, mandatory
 * ambulance caution notice, and clearly separated Human Field Feedback overrides.
 */

import { useState } from 'react';
import {
  AlertTriangle,
  Ban,
  ChevronDown,
  ChevronUp,
  Cpu,
  Edit3,
  FileImage,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import {
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type AiDecisionTrace,
  type AiRoadObservationRecord,
  type HumanFeedbackRecord,
  type VehicleType,
  type VerificationStatus,
} from '../../../shared/roadTypes';
import {
  deriveVerificationStatus,
  getLatestHumanCorrectionsByVehicle,
} from '../../../shared/roadValidation';
import { SafeRoadImage } from '../common/SafeRoadImage';
import { StatusIndicator, getStatusSurfaceClass } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

const VERIFICATION_BADGE_META: Record<
  VerificationStatus,
  { label: string; className: string }
> = {
  ai_screened: {
    label: 'AI Screened',
    className: 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  },
  needs_verification: {
    label: 'Needs Human Verification',
    className: 'border-amber-500/45 bg-amber-500/10 text-amber-300',
  },
  human_verified: {
    label: 'Human Verified',
    className: 'border-emerald-500/45 bg-emerald-500/10 text-emerald-300',
  },
  human_disputed: {
    label: 'Human Corrected',
    className: 'border-teal-500/45 bg-teal-500/10 text-teal-300',
  },
  rejected_non_road: {
    label: 'Rejected Non-Road',
    className: 'border-rose-500/45 bg-rose-500/10 text-rose-300',
  },
};

function DecisionTraceAccordion({ trace }: { trace: AiDecisionTrace }) {
  const [expanded, setExpanded] = useState(false);
  const decisions = trace.decisionsSummary;

  return (
    <section
      className="rounded-xl border border-slate-700/55 bg-[#0D1B2A] overflow-hidden"
      data-testid="ai-decision-trace"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Cpu className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
          <span className="text-sm font-semibold text-slate-100">AI Decision Trace</span>
          <span className="text-xs font-mono text-slate-400">
            {trace.modelsUsed.join(' → ')}
          </span>
          <span className="text-xs text-slate-500">
            · {trace.stages.length} {trace.stages.length === 1 ? 'stage' : 'stages'}
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-slate-800/80 px-5 py-4 space-y-4 text-xs">
          {/* Completed Processing Stages */}
          <div className="space-y-2">
            <div className="font-semibold uppercase tracking-wider text-slate-400">
              Processing Stages
            </div>
            <div className="space-y-2">
              {trace.stages.map((st, idx) => (
                <div
                  key={`${st.stage}-${idx}`}
                  className="rounded-lg border border-slate-800 bg-[#081423] p-3 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-100">
                      {idx + 1}. {st.stage}
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
                      <span>{st.model}</span>
                      <span>·</span>
                      <span className="capitalize text-teal-300">{st.status}</span>
                      <span>·</span>
                      <span>{st.durationMs} ms</span>
                    </div>
                  </div>
                  <p className="text-slate-300 leading-relaxed">{st.summary}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Calibrated Gemini Decisions API Signals */}
          {decisions && decisions.status === 'completed' && decisions.signals.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Calibrated Decisions API Signals ({decisions.modelName})
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {decisions.outputTokens ?? 0} output tokens · {decisions.latencyMs} ms
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {decisions.signals.map((sig) => (
                  <div
                    key={sig.questionId}
                    className={`rounded-lg border px-3 py-2 space-y-0.5 ${
                      sig.lowConfidence
                        ? 'border-amber-500/40 bg-amber-500/[0.06]'
                        : 'border-slate-800 bg-[#081423]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-slate-300">{sig.questionId}</span>
                      <span className="font-semibold text-slate-100">{sig.outcome}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                      <span>Confidence: {(sig.confidence * 100).toFixed(1)}%</span>
                      {sig.lowConfidence && (
                        <span className="text-amber-300">Low confidence</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {decisions && decisions.status !== 'completed' && decisions.fallbackReason && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.06] px-3 py-2 text-amber-200">
              Decisions API fallback: {decisions.fallbackReason}
            </div>
          )}

          {/* Evidence Sources & Assessment Reasons */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="font-semibold uppercase tracking-wider text-slate-400">
                Evidence Sources
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {trace.evidenceSources.map((src, idx) => (
                  <li key={idx} className="font-mono text-[11px] break-all">
                    {src}
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold uppercase tracking-wider text-slate-400">
                Assessment Basis
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {trace.assessmentReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          </div>

          {trace.escalationNotes.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-800/80 pt-3">
              <div className="font-semibold uppercase tracking-wider text-amber-300">
                Escalation & Uncertainty Notes
              </div>
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
                {trace.escalationNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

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
  const verificationStatus = deriveVerificationStatus(observation, humanFeedback);
  const verificationBadge = VERIFICATION_BADGE_META[verificationStatus];
  const primaryImage = observation.images[0];
  const displayFilename = observation.sourceFilename || primaryImage?.label || observation.roadLabel;
  const isCombinedScan = observation.analysisMode === 'combined' && observation.images.length > 1;
  const formattedSize = formatByteSize(primaryImage?.byteLength);
  const modelsLabel =
    observation.modelsUsed && observation.modelsUsed.length > 0
      ? observation.modelsUsed.join(' + ')
      : observation.modelName;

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

        {aiResult.decisionTrace && <DecisionTraceAccordion trace={aiResult.decisionTrace} />}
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
                <span className="font-mono">{modelsLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatTimestamp(observation.createdAt)}</span>
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${verificationBadge.className}`}
                >
                  {verificationBadge.label}
                </span>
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
                {observation.coordinates && (
                  <span className="inline-flex items-center gap-1 font-mono text-teal-300">
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {observation.coordinates.latitude.toFixed(5)},{' '}
                    {observation.coordinates.longitude.toFixed(5)} (user supplied)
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
                    className={`rounded-lg border px-3.5 py-3 space-y-2.5 ${getStatusSurfaceClass(assessment.status)}`}
                  >
                    <div className="text-sm">
                      <StatusIndicator status={assessment.status} />
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">{assessment.reason}</p>

                    {/* 3-Dimension Accessibility Breakdown */}
                    {assessment.dimensions && (
                      <div className="grid grid-cols-1 gap-1.5 border-t border-slate-700/40 pt-2 text-[11px]">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-slate-400 shrink-0">Physical:</span>
                          <StatusIndicator
                            status={assessment.dimensions.physicalAccessibility.status}
                            compact
                          />
                        </div>
                        <p className="text-slate-300 leading-snug">
                          {assessment.dimensions.physicalAccessibility.summary}
                        </p>

                        <div className="flex items-start justify-between gap-2 pt-1">
                          <span className="text-slate-400 shrink-0">Legal:</span>
                          <StatusIndicator
                            status={assessment.dimensions.legalAccessibility.status}
                            compact
                          />
                        </div>
                        <p className="text-slate-300 leading-snug">
                          {assessment.dimensions.legalAccessibility.summary}
                        </p>

                        <div className="flex items-start justify-between gap-2 pt-1">
                          <span className="text-slate-400 shrink-0">Operational safety:</span>
                          <StatusIndicator
                            status={assessment.dimensions.operationalSafety.status}
                            compact
                          />
                        </div>
                        <p className="text-slate-300 leading-snug">
                          {assessment.dimensions.operationalSafety.summary}
                        </p>
                      </div>
                    )}

                    {/* Explainable AI Details */}
                    {(assessment.supportingEvidence?.length ||
                      assessment.relevantHazards?.length ||
                      assessment.missingInformation?.length ||
                      assessment.verificationRequirements?.length) && (
                      <details className="border-t border-slate-700/40 pt-2 text-[11px] text-slate-300">
                        <summary className="cursor-pointer font-medium text-teal-300 hover:text-teal-200">
                          Evidence, Missing Info &amp; Verification Details
                        </summary>
                        <div className="mt-2 space-y-2">
                          {assessment.supportingEvidence && assessment.supportingEvidence.length > 0 && (
                            <div>
                              <div className="font-medium text-slate-200">Supporting visual evidence</div>
                              <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                                {assessment.supportingEvidence.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {assessment.relevantHazards && assessment.relevantHazards.length > 0 && (
                            <div>
                              <div className="font-medium text-slate-200">Detected hazards</div>
                              <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                                {assessment.relevantHazards.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {assessment.missingInformation && assessment.missingInformation.length > 0 && (
                            <div>
                              <div className="font-medium text-slate-200">Missing information</div>
                              <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                                {assessment.missingInformation.map((item, i) => (
                                  <li key={i}>{item}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {assessment.verificationRequirements &&
                            assessment.verificationRequirements.length > 0 && (
                              <div>
                                <div className="font-medium text-amber-200">Verification requirements</div>
                                <ul className="list-disc pl-4 text-slate-300 space-y-0.5">
                                  {assessment.verificationRequirements.map((item, i) => (
                                    <li key={i}>{item}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                        </div>
                      </details>
                    )}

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

      {/* Expandable AI Decision Trace */}
      {aiResult.decisionTrace && <DecisionTraceAccordion trace={aiResult.decisionTrace} />}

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
