/**
 * Purpose: Human feedback correction modal for RouteRight AI road observations.
 * Use cases: Lets drivers, residents, fleet operators, or responders correct a vehicle's
 * accessibility classification and add supporting field context while keeping the original
 * AI prediction intact and stored separately.
 */

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  ACCESSIBILITY_META,
  VEHICLE_CATALOG,
  type AccessibilityStatus,
  type HumanFeedbackRecord,
  type VehicleType,
} from '../../../shared/roadTypes';
import { StatusIndicator, getStatusSurfaceClass } from '../common/StatusIndicator';
import { VehicleIcon } from '../common/VehicleIcon';

interface FeedbackModalProps {
  isOpen: boolean;
  observationId: string;
  roadLabel: string;
  vehicle: VehicleType;
  originalAiStatus: AccessibilityStatus;
  onClose: () => void;
  onSubmitFeedback: (payload: {
    observationId: string;
    vehicle: VehicleType;
    correctedStatus: AccessibilityStatus;
    supportingObservation: string;
    contributorName: string;
    verificationContext: HumanFeedbackRecord['verificationContext'];
  }) => Promise<void>;
}

const CONTEXT_OPTIONS: Array<{
  value: HumanFeedbackRecord['verificationContext'];
  label: string;
}> = [
  { value: 'local_driver', label: 'Local driver' },
  { value: 'resident', label: 'Area resident' },
  { value: 'fleet_operator', label: 'Bus / truck fleet operator' },
  { value: 'emergency_responder', label: 'Emergency responder' },
  { value: 'other', label: 'Other field observer' },
];

/**
 * Renders the human verification correction form tied to a specific AI scan & vehicle.
 */
export function FeedbackModal({
  isOpen,
  observationId,
  roadLabel,
  vehicle,
  originalAiStatus,
  onClose,
  onSubmitFeedback,
}: FeedbackModalProps) {
  const [correctedStatus, setCorrectedStatus] = useState<AccessibilityStatus>(originalAiStatus);
  const [supportingObservation, setSupportingObservation] = useState('');
  const [contributorName, setContributorName] = useState('');
  const [verificationContext, setVerificationContext] =
    useState<HumanFeedbackRecord['verificationContext']>('local_driver');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  const vehicleMeta = VEHICLE_CATALOG.find((v) => v.id === vehicle)!;

  /**
   * Validates and submits the separate human feedback record to the backend.
   */
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (supportingObservation.trim().length < 5) {
      setFormError('Please provide at least a short field observation explaining your assessment.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitFeedback({
        observationId,
        vehicle,
        correctedStatus,
        supportingObservation: supportingObservation.trim(),
        contributorName: contributorName.trim() || 'Field Contributor',
        verificationContext,
      });
      setSupportingObservation('');
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save human feedback.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B14]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700/60 bg-[#0D1B2A] overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/50 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <VehicleIcon vehicle={vehicle} className="w-7 h-7 text-teal-400 shrink-0" />
            <div className="min-w-0">
              <h2 id="feedback-modal-title" className="text-base font-semibold text-slate-100 truncate">
                Correct {vehicleMeta.label} Assessment
              </h2>
              <p className="text-xs text-slate-400 truncate">{roadLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Preserved AI prediction reference */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-700/50 bg-[#081423] px-4 py-3 text-sm">
            <span className="text-slate-400">Original AI Observation</span>
            <StatusIndicator status={originalAiStatus} />
          </div>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-slate-200">
              Your field-verified classification
            </legend>
            <div className="grid grid-cols-1 gap-2">
              {(['green', 'amber', 'red'] as const).map((option) => {
                const isSelected = correctedStatus === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setCorrectedStatus(option)}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? `${getStatusSurfaceClass(option)} ring-1 ring-teal-400/70`
                        : 'border-slate-700/60 bg-[#081423] hover:border-slate-600'
                    }`}
                  >
                    <StatusIndicator status={option} />
                    <span className="text-xs text-slate-400 text-right">
                      {ACCESSIBILITY_META[option].shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="feedback-observation" className="block text-sm font-medium text-slate-200">
              Supporting field observation
            </label>
            <textarea
              id="feedback-observation"
              rows={3}
              required
              value={supportingObservation}
              onChange={(e) => setSupportingObservation(e.target.value)}
              placeholder="Explain what drivers actually encounter here (e.g., tight corner beyond camera view, temporary daytime parking, low overhang)..."
              maxLength={600}
              className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="feedback-name" className="block text-xs font-medium text-slate-300">
                Your name or initials (optional)
              </label>
              <input
                id="feedback-name"
                type="text"
                value={contributorName}
                onChange={(e) => setContributorName(e.target.value)}
                placeholder="e.g., R. Patel"
                maxLength={80}
                className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feedback-context" className="block text-xs font-medium text-slate-300">
                Observer role
              </label>
              <select
                id="feedback-context"
                value={verificationContext}
                onChange={(e) =>
                  setVerificationContext(e.target.value as HumanFeedbackRecord['verificationContext'])
                }
                className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3 py-2 text-sm text-slate-100"
              >
                {CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Stored separately as human field feedback so the original AI scan remains auditable.
          </p>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
            >
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-teal-500 px-5 py-2 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isSubmitting ? 'Saving...' : 'Save Field Feedback'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
