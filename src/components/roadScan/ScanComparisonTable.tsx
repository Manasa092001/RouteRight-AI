/**
 * Purpose: Multi-photograph vehicle accessibility comparison table for RouteRight AI.
 * Use cases: Automatically rendered whenever multiple photographs are analyzed together
 * in Independent Roads mode, enabling drivers and planners to compare all six vehicle
 * classifications side by side across photographs and jump to any photograph's detailed card.
 */

import { ArrowDownRight, Ban } from 'lucide-react';
import {
  VEHICLE_CATALOG,
  type AiRoadObservationRecord,
  type HumanFeedbackRecord,
} from '../../../shared/roadTypes';
import { getLatestHumanCorrectionsByVehicle } from '../../../shared/roadValidation';
import { SafeRoadImage } from '../common/SafeRoadImage';
import { StatusIndicator } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

interface ScanComparisonTableProps {
  observations: readonly AiRoadObservationRecord[];
  humanFeedback: readonly HumanFeedbackRecord[];
  onSelectCard: (observationId: string) => void;
}

/**
 * Renders a responsive comparison matrix across multiple independently analyzed photographs.
 */
export function ScanComparisonTable({
  observations,
  humanFeedback,
  onSelectCard,
}: ScanComparisonTableProps) {
  if (observations.length < 2) {
    return null;
  }

  return (
    <section
      aria-label="Multi-photograph vehicle accessibility comparison"
      data-testid="scan-comparison-table"
      className="rounded-xl border border-slate-700/55 bg-[#0D1B2A] overflow-hidden"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800/80 px-5 py-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-slate-100">
            Side-by-Side Road Comparison ({observations.length} Photographs)
          </h2>
          <p className="text-xs text-slate-400">
            Each row reflects an independent Gemini analysis of its own photograph. Select a row to inspect full evidence and hazards.
          </p>
        </div>
        <span className="text-xs font-medium text-teal-400">Independent Roads Mode</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-[#081423] text-slate-300">
              <th scope="col" className="px-4 py-3 font-semibold w-64">
                Photograph
              </th>
              {VEHICLE_CATALOG.map((meta) => (
                <th key={meta.id} scope="col" className="px-3 py-3 font-semibold text-center">
                  <div className="inline-flex flex-col items-center gap-1">
                    <VehicleIcon vehicle={meta.id} className="w-5 h-5 text-teal-400" />
                    <span>{meta.shortLabel}</span>
                  </div>
                </th>
              ))}
              <th scope="col" className="px-4 py-3 font-semibold text-right">
                Details
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-800/80">
            {observations.map((obs, idx) => {
              const firstImage = obs.images[0];
              const filename = obs.sourceFilename || firstImage?.label || `Photo ${idx + 1}`;
              const latestOverrides = getLatestHumanCorrectionsByVehicle(obs.id, humanFeedback);

              return (
                <tr
                  key={obs.id}
                  data-testid={`comparison-row-${idx}`}
                  className="hover:bg-slate-800/35 transition-colors"
                >
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-16 shrink-0 overflow-hidden rounded-md border border-slate-700/60 bg-[#081423]">
                        <SafeRoadImage
                          src={firstImage?.previewUrl}
                          alt={filename}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div
                          className="font-semibold text-slate-100 truncate max-w-[180px]"
                          title={filename}
                        >
                          {filename}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[180px]">
                          {obs.aiResult.isRoadImage
                            ? obs.aiResult.roadCharacter
                            : 'Rejected non-road image'}
                        </div>
                      </div>
                    </div>
                  </td>

                  {!obs.aiResult.isRoadImage ? (
                    <td colSpan={VEHICLE_CATALOG.length} className="px-4 py-3.5 text-center">
                      <div className="inline-flex items-center gap-2 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-rose-200 font-medium">
                        <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                        <span>Rejected — Not a drivable road (no vehicle scores generated)</span>
                      </div>
                    </td>
                  ) : (
                    VEHICLE_CATALOG.map((meta) => {
                      const assessment = obs.aiResult.vehicleAssessments.find(
                        (v) => v.vehicle === meta.id,
                      );
                      const override = latestOverrides[meta.id];
                      const displayStatus = assessment?.status;

                      return (
                        <td key={meta.id} className="px-3 py-3.5 text-center align-middle">
                          {displayStatus ? (
                            <div className="inline-flex flex-col items-center gap-1">
                              <StatusIndicator status={displayStatus} compact />
                              {override && (
                                <span
                                  className="text-[10px] text-teal-300 font-medium"
                                  title={`Human verified: ${override.correctedStatus}`}
                                >
                                  Field note
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                      );
                    })
                  )}

                  <td className="px-4 py-3.5 text-right align-middle">
                    <button
                      type="button"
                      onClick={() => onSelectCard(obs.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 px-2.5 py-1.5 text-xs font-medium text-teal-300 hover:border-teal-400/60 hover:bg-teal-500/10 transition-colors whitespace-nowrap"
                    >
                      View card
                      <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
