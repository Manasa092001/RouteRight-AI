/**
 * Purpose: Navigate feature view prepared for Phase 2 Google Maps Platform integration.
 * Use cases: Lets drivers choose one of six recognizable vehicles (without entering technical
 * dimensions), inspect known Road Intelligence hazards relevant to that vehicle, and review
 * the Phase 2 Google Maps architecture without fabricating live routes or GPS coordinates.
 */

import { useState } from 'react';
import { ArrowRight, Compass, Info, MapPin, ShieldAlert } from 'lucide-react';
import {
  VEHICLE_CATALOG,
  type AiRoadObservationRecord,
  type FieldRoadReportRecord,
  type HumanFeedbackRecord,
  type VehicleType,
} from '../../../shared/roadTypes';
import { getLatestHumanCorrectionsByVehicle } from '../../../shared/roadValidation';
import { StatusIndicator } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

interface NavigateViewProps {
  aiObservations: readonly AiRoadObservationRecord[];
  humanFeedback: readonly HumanFeedbackRecord[];
  fieldReports: readonly FieldRoadReportRecord[];
  onGoToScan: () => void;
  onInspectObservation: (observation: AiRoadObservationRecord) => void;
}

/**
 * Renders the vehicle-aware Navigate planning preview prepared for future Google Maps integration.
 */
export function NavigateView({
  aiObservations,
  humanFeedback,
  fieldReports,
  onGoToScan,
  onInspectObservation,
}: NavigateViewProps) {
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleType>('car');
  const [originInput, setOriginInput] = useState('');
  const [destinationInput, setDestinationInput] = useState('');
  const [previewRequested, setPreviewRequested] = useState(false);

  const selectedMeta = VEHICLE_CATALOG.find((v) => v.id === selectedVehicle)!;

  const roadObservations = aiObservations.filter((obs) => obs.aiResult.isRoadImage);

  return (
    <div className="space-y-8">
      {/* Section Heading */}
      <div className="space-y-2 border-b border-slate-800/80 pb-6">
        <div className="text-xs font-medium text-teal-400">
          Phase 2 Integration Architecture · Simulated Preview Only
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
          Vehicle-Aware Navigation
        </h1>
        <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
          Choose your vehicle below to preview how RouteRight AI pairs saved road intelligence with
          upcoming Google Maps route comparison. Live turn-by-turn routing is intentionally inactive
          in Phase 1 so no routes or GPS coordinates are fabricated.
        </p>
      </div>

      {/* Explicit Simulated vs Live Data Boundary Notice */}
      <div
        role="note"
        className="flex items-start gap-3.5 rounded-xl border border-teal-500/30 bg-teal-500/[0.06] px-5 py-4"
      >
        <Info className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 text-sm">
          <div className="font-semibold text-slate-100">
            Live Google Maps Routing Is Reserved for Phase 2
          </div>
          <p className="text-slate-300 leading-relaxed">
            RouteRight AI does not fabricate live routes, road distances, or GPS coordinates. In
            Phase 1, this workspace surfaces real saved AI scans and human field reports relevant to
            your selected vehicle. Phase 2 will connect Google Maps Routes API to score real
            candidate corridors against this road intelligence layer.
          </p>
        </div>
      </div>

      {/* Vehicle Selector — Large Recognizable Icons, Zero Technical Dimensions */}
      <section aria-label="Select your vehicle" className="space-y-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-100">1. Choose Your Vehicle</h2>
          <span className="text-xs text-slate-400">
            No height, width, or axle specifications required
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {VEHICLE_CATALOG.map((meta) => {
            const isActive = selectedVehicle === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                onClick={() => setSelectedVehicle(meta.id)}
                aria-pressed={isActive}
                className={`flex flex-col items-center gap-2.5 rounded-xl border p-4 text-center transition-colors ${
                  isActive
                    ? 'border-teal-400 bg-teal-500/12 text-slate-50'
                    : 'border-slate-700/55 bg-[#0D1B2A] text-slate-300 hover:border-slate-500 hover:text-slate-100'
                }`}
              >
                <VehicleIcon
                  vehicle={meta.id}
                  className={`w-10 h-10 ${isActive ? 'text-teal-300' : 'text-slate-300'}`}
                />
                <span className="text-sm font-semibold whitespace-nowrap">{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Route Planning Preview Form + Map Canvas Placeholder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-5 rounded-xl border border-slate-700/55 bg-[#0D1B2A] p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-100">
              2. Corridor Check for {selectedMeta.label}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">{selectedMeta.plainDescription}</p>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="nav-origin" className="block text-xs font-medium text-slate-300">
                  Starting area or landmark
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="nav-origin"
                    type="text"
                    value={originInput}
                    onChange={(e) => {
                      setOriginInput(e.target.value);
                      setPreviewRequested(false);
                    }}
                    placeholder="e.g., Central Station"
                    className="w-full rounded-lg border border-slate-700/80 bg-[#081423] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="nav-destination" className="block text-xs font-medium text-slate-300">
                  Destination area or landmark
                </label>
                <div className="relative">
                  <Compass
                    className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="nav-destination"
                    type="text"
                    value={destinationInput}
                    onChange={(e) => {
                      setDestinationInput(e.target.value);
                      setPreviewRequested(false);
                    }}
                    placeholder="e.g., District Hospital"
                    className="w-full rounded-lg border border-slate-700/80 bg-[#081423] pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>
              </div>
            </div>

            {selectedVehicle === 'ambulance' && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/[0.06] p-3.5 text-xs text-amber-200 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Ambulance guidance never relies on photographs alone. Always confirm active
                  dispatch clearance and live traffic before emergency routing.
                </span>
              </div>
            )}

            {previewRequested && (
              <div
                role="status"
                className="rounded-lg border border-slate-700 bg-[#081423] p-4 space-y-1.5 text-xs text-slate-300"
              >
                <div className="font-semibold text-teal-300">
                  Phase 2 Google Maps Integration Required for Live Routing
                </div>
                <p className="leading-relaxed">
                  No live route was fabricated between{' '}
                  <strong className="text-slate-100">{originInput.trim() || 'your origin'}</strong>{' '}
                  and{' '}
                  <strong className="text-slate-100">
                    {destinationInput.trim() || 'your destination'}
                  </strong>
                  . Use the saved road suitability watchlist below or scan a road photo right now.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPreviewRequested(true)}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-[#04131C] hover:bg-teal-400 transition-colors whitespace-nowrap"
            >
              Check Route Readiness
            </button>
            <button
              type="button"
              onClick={onGoToScan}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Scan a Road Photo
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Saved Vehicle Suitability Watchlist from Real Intelligence Store */}
        <section className="lg:col-span-7 rounded-xl border border-slate-700/55 bg-[#0D1B2A] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Known Road Suitability for {selectedMeta.label}
              </h2>
              <p className="text-xs text-slate-400">
                Derived from saved AI scans and separate human field observations (no live GPS overlay yet)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {roadObservations.length + fieldReports.length} records
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {roadObservations.map((obs) => {
              const aiItem = obs.aiResult.vehicleAssessments.find(
                (v) => v.vehicle === selectedVehicle,
              );
              const humanOverride = getLatestHumanCorrectionsByVehicle(obs.id, humanFeedback)[
                selectedVehicle
              ];
              if (!aiItem) {
                return null;
              }
              return (
                <div
                  key={obs.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="text-teal-400 font-medium">AI Scan</span>
                      {obs.isSampleReference && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">Sample reference</span>
                        </>
                      )}
                      {humanOverride && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-teal-300">Human field note attached</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      {obs.roadLabel}
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2">
                      {humanOverride ? humanOverride.supportingObservation : aiItem.reason}
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                    <div className="text-xs">
                      <StatusIndicator
                        status={humanOverride ? humanOverride.correctedStatus : aiItem.status}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectObservation(obs)}
                      className="text-xs font-medium text-teal-400 hover:text-teal-300 transition-colors whitespace-nowrap"
                    >
                      Inspect scan →
                    </button>
                  </div>
                </div>
              );
            })}

            {fieldReports.map((report) => (
              <div
                key={report.id}
                className="py-3.5 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-slate-400">
                    <span className="text-slate-200 font-medium">Human Field Report</span> · Reported
                    by {report.reportedBy}
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {report.roadLabel}
                  </div>
                  <p className="text-xs text-slate-300 line-clamp-2">{report.fieldNotes}</p>
                </div>
                <div className="text-xs shrink-0">
                  <StatusIndicator status={report.vehicleGuidance[selectedVehicle]} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
