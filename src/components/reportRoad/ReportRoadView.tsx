/**
 * Purpose: Human field road observation submission form for RouteRight AI.
 * Use cases: Allows drivers, residents, and fleet operators to report real-world road
 * conditions and per-vehicle suitability directly into the separate fieldReports collection.
 */

import { useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import {
  ACCESSIBILITY_META,
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type HazardCategory,
  type VehicleType,
} from '../../../shared/roadTypes';
import { StatusIndicator } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

interface ReportRoadViewProps {
  onSubmitReport: (input: {
    roadLabel: string;
    areaContext: string;
    reportedBy: string;
    observedHazards: HazardCategory[];
    vehicleGuidance: Record<VehicleType, AccessibilityStatus>;
    fieldNotes: string;
    temporaryCondition: boolean;
  }) => Promise<void>;
  onOpenIntelligence: () => void;
}

const HAZARD_CHECKLIST: Array<{ id: HazardCategory; label: string }> = [
  { id: 'narrow_passage', label: 'Narrow passage / tight walls' },
  { id: 'road_damage', label: 'Potholes / broken surface' },
  { id: 'obstacles', label: 'Roadwork / debris / barricade' },
  { id: 'parked_vehicles', label: 'Parked vehicles narrowing lane' },
  { id: 'sharp_turn', label: 'Sharp blind turn' },
  { id: 'visible_restriction', label: 'Weight / height / entry sign' },
  { id: 'overhead_wires', label: 'Low overhead cables / branches' },
  { id: 'surface_water', label: 'Flooding / standing water' },
];

const INITIAL_GUIDANCE: Record<VehicleType, AccessibilityStatus> = {
  bike: 'green',
  auto: 'green',
  car: 'amber',
  bus: 'red',
  truck: 'red',
  ambulance: 'amber',
};

/**
 * Renders the standalone Report Road form for recording verified field information separately from AI scans.
 */
export function ReportRoadView({ onSubmitReport, onOpenIntelligence }: ReportRoadViewProps) {
  const [roadLabel, setRoadLabel] = useState('');
  const [areaContext, setAreaContext] = useState('');
  const [reportedBy, setReportedBy] = useState('');
  const [observedHazards, setObservedHazards] = useState<HazardCategory[]>([]);
  const [vehicleGuidance, setVehicleGuidance] =
    useState<Record<VehicleType, AccessibilityStatus>>(INITIAL_GUIDANCE);
  const [fieldNotes, setFieldNotes] = useState('');
  const [temporaryCondition, setTemporaryCondition] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedTitle, setSubmittedTitle] = useState<string | null>(null);

  /**
   * Toggles a visible road hazard condition in the report checklist.
   */
  function toggleHazard(hazard: HazardCategory): void {
    setObservedHazards((prev) =>
      prev.includes(hazard) ? prev.filter((item) => item !== hazard) : [...prev, hazard],
    );
  }

  /**
   * Updates the field-reported accessibility classification for one vehicle class.
   */
  function updateVehicleStatus(vehicle: VehicleType, status: AccessibilityStatus): void {
    setVehicleGuidance((prev) => ({ ...prev, [vehicle]: status }));
  }

  /**
   * Validates and submits the field road report to the backend store.
   */
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);
    setSubmittedTitle(null);

    if (roadLabel.trim().length < 2) {
      setFormError('Enter a road name or recognizable landmark.');
      return;
    }
    if (areaContext.trim().length < 2) {
      setFormError('Enter a neighbourhood, town, or area description.');
      return;
    }
    if (fieldNotes.trim().length < 8) {
      setFormError('Add a short plain-language description of what drivers should expect.');
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanTitle = roadLabel.trim();
      await onSubmitReport({
        roadLabel: cleanTitle,
        areaContext: areaContext.trim(),
        reportedBy: reportedBy.trim() || 'Driver Report',
        observedHazards,
        vehicleGuidance,
        fieldNotes: fieldNotes.trim(),
        temporaryCondition,
      });

      setSubmittedTitle(cleanTitle);
      setRoadLabel('');
      setAreaContext('');
      setObservedHazards([]);
      setVehicleGuidance(INITIAL_GUIDANCE);
      setFieldNotes('');
      setTemporaryCondition(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save field report.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2 border-b border-slate-800/80 pb-6">
        <div className="text-xs font-medium text-teal-400">
          Human Field Information · Stored Separately from AI Predictions
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-50">
          Report a Road Condition
        </h1>
        <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
          Share on-the-ground knowledge about narrow lanes, broken surfaces, sharp turns, or
          temporary blockages so other drivers know which vehicles can pass safely.
        </p>
      </div>

      {submittedTitle && (
        <div
          role="status"
          data-testid="report-success-banner"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.08] px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <div className="font-semibold text-emerald-200">
                Field report saved for “{submittedTitle}”
              </div>
              <p className="text-slate-300">
                Your observation is stored under Human Field Reports in Road Intelligence.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenIntelligence}
            className="rounded-lg border border-emerald-400/40 px-4 py-2 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/15 transition-colors whitespace-nowrap shrink-0"
          >
            View in Road Intelligence
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-700/55 bg-[#0D1B2A] p-5 sm:p-6 space-y-7"
      >
        {/* Road & Area Details */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="report-road-label" className="block text-sm font-medium text-slate-200">
              Road name or landmark
            </label>
            <input
              id="report-road-label"
              type="text"
              required
              value={roadLabel}
              onChange={(e) => setRoadLabel(e.target.value)}
              placeholder="e.g., Old Post Office Street"
              maxLength={120}
              className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-area-context" className="block text-sm font-medium text-slate-200">
              Neighbourhood / area
            </label>
            <input
              id="report-area-context"
              type="text"
              required
              value={areaContext}
              onChange={(e) => setAreaContext(e.target.value)}
              placeholder="e.g., West Market Zone"
              maxLength={180}
              className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-author" className="block text-sm font-medium text-slate-200">
              Your name or initials (optional)
            </label>
            <input
              id="report-author"
              type="text"
              value={reportedBy}
              onChange={(e) => setReportedBy(e.target.value)}
              placeholder="e.g., S. Verma"
              maxLength={80}
              className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Observed Conditions Checklist */}
        <fieldset className="space-y-3 border-t border-slate-800/80 pt-6">
          <legend className="text-sm font-semibold text-slate-100">
            Observed road conditions (select all that apply)
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {HAZARD_CHECKLIST.map((item) => {
              const checked = observedHazards.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleHazard(item.id)}
                  aria-pressed={checked}
                  className={`min-h-[42px] rounded-lg border px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                    checked
                      ? 'border-teal-400 bg-teal-500/15 text-teal-200'
                      : 'border-slate-700/70 bg-[#081423] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Per-Vehicle Accessibility Selector */}
        <fieldset className="space-y-3.5 border-t border-slate-800/80 pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <legend className="text-sm font-semibold text-slate-100">
              Vehicle accessibility from your field observation
            </legend>
            <span className="text-xs text-slate-400">
              Tap Suitable, Verify, or Unsuitable for each vehicle
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {VEHICLE_CATALOG.map((meta) => {
              const current = vehicleGuidance[meta.id];
              return (
                <div
                  key={meta.id}
                  className="rounded-lg border border-slate-700/60 bg-[#081423] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <VehicleIcon vehicle={meta.id} className="w-7 h-7 text-teal-400" />
                      <span className="text-sm font-semibold text-slate-100">{meta.label}</span>
                    </div>
                    <div className="text-xs">
                      <StatusIndicator status={current} compact />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['green', 'amber', 'red'] as const).map((status) => {
                      const active = current === status;
                      const activeColors =
                        status === 'green'
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                          : status === 'amber'
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-rose-400 bg-rose-500/20 text-rose-200';
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => updateVehicleStatus(meta.id, status)}
                          aria-pressed={active}
                          aria-label={`Set ${meta.shortLabel} to ${ACCESSIBILITY_META[status].label}`}
                          className={`min-h-[36px] rounded-md border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? activeColors
                              : 'border-slate-700/70 bg-[#0D1B2A] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ACCESSIBILITY_META[status].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </fieldset>

        {/* Plain-Language Notes & Temporary Toggle */}
        <div className="space-y-4 border-t border-slate-800/80 pt-6">
          <div className="space-y-1.5">
            <label htmlFor="report-field-notes" className="block text-sm font-medium text-slate-200">
              Plain-language driver notes
            </label>
            <textarea
              id="report-field-notes"
              rows={3}
              required
              value={fieldNotes}
              onChange={(e) => setFieldNotes(e.target.value)}
              placeholder="Explain what drivers should watch out for (e.g., narrow corner near school gate, waterlogging after rain, market carts blocking mornings)..."
              maxLength={800}
              className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={temporaryCondition}
              onChange={(e) => setTemporaryCondition(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-[#081423] accent-teal-500"
            />
            <span>This is a temporary condition (e.g., parked vehicles, roadwork, market hours)</span>
          </label>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            {formError}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-teal-500 px-6 py-2.5 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isSubmitting ? 'Saving Field Report...' : 'Submit Field Road Report'}
          </button>
        </div>
      </form>
    </div>
  );
}
