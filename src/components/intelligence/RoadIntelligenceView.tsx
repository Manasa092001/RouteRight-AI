/**
 * Purpose: Road Intelligence ledger displaying separated AI observations, human field
 * corrections, and standalone driver field reports.
 * Use cases: Lets drivers and planners search, filter by source or vehicle, inspect
 * historical scans, and verify how human feedback compares against AI observations.
 */

import { useMemo, useState } from 'react';
import { ArrowUpRight, MapPin, Search } from 'lucide-react';
import {
  VEHICLE_CATALOG,
  type AiRoadObservationRecord,
  type FieldRoadReportRecord,
  type HumanFeedbackRecord,
  type VehicleType,
  type VerificationStatus,
} from '../../../shared/roadTypes';
import { deriveVerificationStatus, summarizeAiStatuses } from '../../../shared/roadValidation';
import { SafeRoadImage } from '../common/SafeRoadImage';
import { StatusIndicator } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

const VERIFICATION_LABELS: Record<VerificationStatus, { label: string; className: string }> = {
  ai_screened: { label: 'AI Screened', className: 'text-slate-300 border-slate-600/60 bg-slate-800/70' },
  needs_verification: { label: 'Needs Verification', className: 'text-amber-300 border-amber-500/45 bg-amber-500/10' },
  human_verified: { label: 'Human Verified', className: 'text-emerald-300 border-emerald-500/45 bg-emerald-500/10' },
  human_disputed: { label: 'Human Corrected', className: 'text-teal-300 border-teal-500/45 bg-teal-500/10' },
  rejected_non_road: { label: 'Non-Road Rejected', className: 'text-rose-300 border-rose-500/45 bg-rose-500/10' },
};

type RecordFilter = 'all' | 'ai_scans' | 'human_feedback' | 'field_reports';

interface RoadIntelligenceViewProps {
  aiObservations: readonly AiRoadObservationRecord[];
  humanFeedback: readonly HumanFeedbackRecord[];
  fieldReports: readonly FieldRoadReportRecord[];
  isLoading: boolean;
  onInspectObservation: (observation: AiRoadObservationRecord) => void;
  onStartNewScan: () => void;
}

/**
 * Formats ISO dates cleanly with tabular numerals.
 */
function formatShortDate(iso: string): string {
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
 * Renders the searchable, filterable Road Intelligence directory with strict separation
 * between AI observations and verified human field records.
 */
export function RoadIntelligenceView({
  aiObservations,
  humanFeedback,
  fieldReports,
  isLoading,
  onInspectObservation,
  onStartNewScan,
}: RoadIntelligenceViewProps) {
  const [recordFilter, setRecordFilter] = useState<RecordFilter>('all');
  const [vehicleFilter, setVehicleFilter] = useState<'all' | VehicleType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAiObservations = useMemo(() => {
    return aiObservations.filter((obs) => {
      if (normalizedQuery) {
        const haystack =
          `${obs.roadLabel} ${obs.areaContext} ${obs.aiResult.sceneSummary}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      if (vehicleFilter !== 'all' && obs.aiResult.isRoadImage) {
        return obs.aiResult.vehicleAssessments.some((v) => v.vehicle === vehicleFilter);
      }
      return true;
    });
  }, [aiObservations, normalizedQuery, vehicleFilter]);

  const filteredFeedback = useMemo(() => {
    return humanFeedback.filter((fb) => {
      if (vehicleFilter !== 'all' && fb.vehicle !== vehicleFilter) {
        return false;
      }
      if (normalizedQuery) {
        const linkedObs = aiObservations.find((o) => o.id === fb.observationId);
        const haystack = `${fb.supportingObservation} ${fb.contributorName} ${linkedObs?.roadLabel ?? ''}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [humanFeedback, aiObservations, normalizedQuery, vehicleFilter]);

  const filteredFieldReports = useMemo(() => {
    return fieldReports.filter((rep) => {
      if (normalizedQuery) {
        const haystack = `${rep.roadLabel} ${rep.areaContext} ${rep.fieldNotes} ${rep.reportedBy}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }
      return true;
    });
  }, [fieldReports, normalizedQuery]);

  const showAi = recordFilter === 'all' || recordFilter === 'ai_scans';
  const showFeedback = recordFilter === 'all' || recordFilter === 'human_feedback';
  const showReports = recordFilter === 'all' || recordFilter === 'field_reports';

  return (
    <div className="space-y-8">
      {/* Header & Real Counts */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800/80 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
            Road Intelligence Ledger
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Browse stored road intelligence with clear provenance. AI photograph predictions, human
            corrections, and field road reports are stored and presented independently.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400 font-mono tabular-nums">
          <span>
            <strong className="text-slate-100">{aiObservations.length}</strong> AI scans
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-teal-300">{humanFeedback.length}</strong> human corrections
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-slate-100">{fieldReports.length}</strong> field reports
          </span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter intelligence record type"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-700/60 bg-[#0D1B2A] p-1"
        >
          {(
            [
              { id: 'all', label: 'All Records' },
              { id: 'ai_scans', label: 'AI Scans' },
              { id: 'human_feedback', label: 'Human Corrections' },
              { id: 'field_reports', label: 'Field Reports' },
            ] as const
          ).map((tab) => {
            const active = recordFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRecordFilter(tab.id)}
                className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-500 text-[#04131C] font-semibold'
                    : 'text-slate-300 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search road, area, or note..."
              aria-label="Search road intelligence"
              className="w-full sm:w-64 rounded-lg border border-slate-700/80 bg-[#0D1B2A] pl-9 pr-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="Filter by vehicle type"
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value as 'all' | VehicleType)}
            className="rounded-lg border border-slate-700/80 bg-[#0D1B2A] px-3 py-2 text-sm text-slate-200"
          >
            <option value="all">All Vehicles</option>
            {VEHICLE_CATALOG.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-44 rounded-xl border border-slate-800 bg-[#0D1B2A] p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="space-y-10">
          {/* 1. AI Road Scans Section */}
          {showAi && (
            <section aria-label="AI Road Observations" className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-100">AI Road Observations</h2>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {filteredAiObservations.length} shown
                </span>
              </div>

              {filteredAiObservations.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0D1B2A] p-8 text-center space-y-3">
                  <p className="text-sm text-slate-400">No AI road scans match your current filter.</p>
                  <button
                    type="button"
                    onClick={onStartNewScan}
                    className="rounded-lg bg-teal-500 px-4 py-2 text-xs font-semibold text-[#04131C] hover:bg-teal-400 transition-colors"
                  >
                    Run a Road Scan
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredAiObservations.map((obs) => {
                    const statusCounts = summarizeAiStatuses(obs);
                    const feedbackCount = humanFeedback.filter(
                      (fb) => fb.observationId === obs.id,
                    ).length;
                    const verification = deriveVerificationStatus(obs, humanFeedback);
                    const verificationMeta = VERIFICATION_LABELS[verification];
                    const modelsUsedText =
                      obs.modelsUsed && obs.modelsUsed.length > 0
                        ? obs.modelsUsed.join(' + ')
                        : obs.modelName;
                    const thumb = obs.images.find((img) => img.previewUrl)?.previewUrl;
                    const focusedVehicle =
                      vehicleFilter !== 'all'
                        ? obs.aiResult.vehicleAssessments.find((v) => v.vehicle === vehicleFilter)
                        : null;

                    return (
                      <article
                        key={obs.id}
                        className="flex flex-col sm:flex-row overflow-hidden rounded-xl border border-slate-700/55 bg-[#0D1B2A]"
                      >
                        {thumb && (
                          <div className="sm:w-44 shrink-0 aspect-[4/3] sm:aspect-auto bg-[#081423]">
                            <SafeRoadImage
                              src={thumb}
                              alt={obs.roadLabel}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        )}

                        <div className="flex-1 p-5 flex flex-col justify-between space-y-3.5 min-w-0">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                              <span className="font-mono text-teal-400">{obs.id}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatShortDate(obs.createdAt)}
                              </span>
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium ${verificationMeta.className}`}
                              >
                                {verificationMeta.label}
                              </span>
                            </div>

                            <h3 className="text-base font-semibold text-slate-100 truncate">
                              {obs.roadLabel}
                            </h3>
                            <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                              {obs.aiResult.sceneSummary}
                            </p>
                            {obs.aiResult.isRoadImage && (
                              <p className="text-[11px] text-slate-400 truncate">
                                <span className="text-slate-500">Characteristics:</span>{' '}
                                {obs.aiResult.roadCharacter}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                              <span>Model: {modelsUsedText}</span>
                              <span>Hash: {obs.imageHash.slice(0, 12)}</span>
                              {obs.coordinates && (
                                <span className="inline-flex items-center gap-1 text-teal-300">
                                  <MapPin className="w-3 h-3" aria-hidden="true" />
                                  {obs.coordinates.latitude.toFixed(4)},{' '}
                                  {obs.coordinates.longitude.toFixed(4)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
                            {obs.aiResult.isRoadImage ? (
                              focusedVehicle ? (
                                <div className="text-xs">
                                  <StatusIndicator status={focusedVehicle.status} />
                                </div>
                              ) : (
                                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                                  <span className="text-emerald-400">{statusCounts.green} Green</span>
                                  <span className="text-amber-400">{statusCounts.amber} Amber</span>
                                  <span className="text-rose-400">{statusCounts.red} Red</span>
                                  {feedbackCount > 0 && (
                                    <span className="text-teal-300">
                                      · {feedbackCount} human {feedbackCount === 1 ? 'note' : 'notes'}
                                    </span>
                                  )}
                                </div>
                              )
                            ) : (
                              <span className="text-xs font-medium text-rose-400">
                                Rejected non-road photo
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => onInspectObservation(obs)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-400 hover:text-teal-300 transition-colors whitespace-nowrap"
                            >
                              Inspect & Correct
                              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2. Human Field Corrections Section */}
          {showFeedback && (
            <section aria-label="Human Field Corrections" className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-100">Human Field Corrections</h2>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {filteredFeedback.length} shown
                </span>
              </div>

              {filteredFeedback.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0D1B2A] p-6 text-sm text-slate-400">
                  No human classification corrections recorded for this filter yet. Open any AI scan
                  and select “Correct” on a vehicle card to contribute field feedback.
                </div>
              ) : (
                <div
                  className="rounded-xl border border-slate-700/55 bg-[#0D1B2A] divide-y divide-slate-800/80"
                  data-testid="human-feedback-list"
                >
                  {filteredFeedback.map((fb) => {
                    const linkedObs = aiObservations.find((o) => o.id === fb.observationId);
                    const vMeta = VEHICLE_CATALOG.find((v) => v.id === fb.vehicle);
                    return (
                      <article key={fb.id} className="p-5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <VehicleIcon vehicle={fb.vehicle} className="w-6 h-6 text-teal-400" />
                            <span className="text-sm font-semibold text-slate-100">
                              {vMeta?.label ?? fb.vehicle}
                            </span>
                            <span className="text-xs text-slate-400">on</span>
                            <span className="text-sm font-medium text-slate-200">
                              {linkedObs?.roadLabel ?? fb.observationId}
                            </span>
                          </div>
                          <span className="text-xs text-slate-400">
                            {fb.contributorName} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatShortDate(fb.createdAt)}
                            </span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="text-slate-400">Original AI:</span>
                          <StatusIndicator status={fb.originalAiStatus} />
                          <span className="text-slate-500">→</span>
                          <span className="text-teal-300 font-medium">Human verified:</span>
                          <StatusIndicator status={fb.correctedStatus} />
                        </div>

                        <p className="text-sm text-slate-300 leading-relaxed">
                          {fb.supportingObservation}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 3. Standalone Field Road Reports Section */}
          {showReports && (
            <section aria-label="Standalone Field Road Reports" className="space-y-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-100">Driver Field Road Reports</h2>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {filteredFieldReports.length} shown
                </span>
              </div>

              {filteredFieldReports.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0D1B2A] p-6 text-sm text-slate-400">
                  No field road reports match your search yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="field-reports-list">
                  {filteredFieldReports.map((report) => (
                    <article
                      key={report.id}
                      className="rounded-xl border border-slate-700/55 bg-[#0D1B2A] p-5 space-y-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                          <span>
                            Human Field Report · {report.reportedBy}
                            {report.temporaryCondition ? ' · Temporary condition' : ''}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatShortDate(report.createdAt)}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-100">
                          {report.roadLabel}
                        </h3>
                        <p className="text-xs text-slate-400">{report.areaContext}</p>
                      </div>

                      <p className="text-sm text-slate-300 leading-relaxed">{report.fieldNotes}</p>

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 border-t border-slate-800/80 pt-3">
                        {VEHICLE_CATALOG.map((meta) => (
                          <div
                            key={meta.id}
                            className="flex flex-col items-center gap-1 text-center text-[11px]"
                          >
                            <VehicleIcon vehicle={meta.id} className="w-5 h-5 text-slate-300" />
                            <span className="text-slate-400">{meta.shortLabel}</span>
                            <StatusIndicator status={report.vehicleGuidance[meta.id]} compact />
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
