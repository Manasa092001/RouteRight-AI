import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  RoadPhotoAnalysisResult,
  RouteRating,
  VehicleId,
  VEHICLE_OPTIONS,
} from '../types';

interface Props {
  open: boolean;
  currentVehicle: VehicleId | null;
  onClose: () => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

const RATING_PILL: Record<RouteRating, string> = {
  Suitable: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  Risky: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
  Uncertain: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
  Unsuitable: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
};

const SAMPLE_PHOTOS = [
  { filename: '5th_cross_narrow.jpg', label: 'Narrow lane (5th Cross)' },
  { filename: '12th_main_parked.jpg', label: 'Parked street (12th Main)' },
  { filename: 'old_madras_wide.jpg', label: 'Wide arterial (Old Madras Rd)' },
];

/**
 * Optional Live Road Photo Upload & Gemini Analysis Modal (Priority 4).
 * Uses gemini-decision-1 pre-screening + gemini-4-neon vision analysis
 * with honest Likely / Uncertain confidence labels (never Verified from photo alone).
 */
export const RoadPhotoModal: React.FC<Props> = ({
  open,
  currentVehicle,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RoadPhotoAnalysisResult | null>(null);

  if (!open) return null;

  const analyzeDataUrl = async (dataUrl: string, mimeType: string, name: string) => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch(`${API_BASE}/api/analyze/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: dataUrl,
          mime_type: mimeType,
          filename: name,
        }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body?.detail || `HTTP ${resp.status}`);
      }
      setResult(body.analysis as RoadPhotoAnalysisResult);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not analyze image. Ensure backend and GEMINI_API_KEY are configured.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setPreviewUrl(dataUrl);
      void analyzeDataUrl(dataUrl, file.type || 'image/jpeg', file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSampleAnalyze = async (filename: string, label: string) => {
    setFileName(label);
    setPreviewUrl(`${API_BASE}/data/images/${filename}`);
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_filename: filename, force_refresh: false }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        throw new Error(body?.detail || `HTTP ${resp.status}`);
      }
      setResult(body.analysis as RoadPhotoAnalysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live road photo analyzer"
      data-testid="road-photo-modal"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              Optional Road Photo Scan
            </p>
            <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
              Analyze a road photo with Gemini
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close road photo analyzer"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Upload dropzone */}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          data-testid="road-photo-file-input"
          className="hidden"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => inputRef.current?.click()}
          data-testid="upload-road-photo-btn"
          className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-blue-500 hover:bg-blue-50/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-blue-500"
        >
          <Upload className="h-6 w-6 text-blue-600 dark:text-blue-400" />
          <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Upload a road photo (JPEG, PNG, WebP)
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Analyzed live with Gemini Decision 1 + Gemini 4 Neon (max 8 MB)
          </span>
        </button>

        {/* Bundled pilot samples */}
        <div className="mt-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Or test with a bundled Bengaluru pilot photo (cache-first):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PHOTOS.map((sample) => (
              <button
                key={sample.filename}
                type="button"
                disabled={loading}
                onClick={() => void handleSampleAnalyze(sample.filename, sample.label)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Preview */}
        {previewUrl && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800">
            <img
              src={previewUrl}
              alt={fileName || 'Uploaded road preview'}
              className="h-44 w-full object-cover"
            />
            <div className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 truncate font-medium">
                <Camera className="h-3.5 w-3.5 shrink-0" />
                {fileName}
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analyzing...
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Analysis Result */}
        {result && (
          <div className="mt-4 space-y-3" data-testid="road-photo-result">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                  result.confidence === 'Likely'
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
                ].join(' ')}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confidence: {result.confidence}
              </span>
              {result.is_road_image && (
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  Estimated width: {result.road_width_estimate}
                </span>
              )}
              {result.cached && (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300">
                  Cached
                </span>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Gemini Road Assessment
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {result.reasoning}
              </p>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                  Roadside parking: {result.parking_on_road ? 'Yes' : 'No'}
                </span>
                {result.obstacles.map((obs) => (
                  <span
                    key={obs}
                    className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-800"
                  >
                    {obs}
                  </span>
                ))}
              </div>
            </div>

            {/* Model / Decision Trace */}
            {(result.model_used || result.decision_model_used) && (
              <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                  <Cpu className="h-3.5 w-3.5 text-blue-500" />
                  Models:{' '}
                  {[result.decision_model_used, result.model_used].filter(Boolean).join(' → ')}
                </div>
                {result.decision_signals && result.decision_signals.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {result.decision_signals.map((sig) => (
                      <span
                        key={sig.question}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium dark:bg-slate-800"
                      >
                        {sig.question}: {sig.value} ({Math.round(sig.confidence * 100)}%)
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 6-vehicle suitability grid */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Estimated suitability by vehicle
              </p>
              <div className="grid grid-cols-3 gap-2">
                {VEHICLE_OPTIONS.map((v) => {
                  const rating = result.suitability_by_vehicle?.[v.id] ?? 'Uncertain';
                  const isSelected = v.id === currentVehicle;
                  return (
                    <div
                      key={v.id}
                      className={[
                        'rounded-xl border px-2.5 py-2 text-center',
                        isSelected
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                      ].join(' ')}
                    >
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {v.label}
                      </div>
                      <div
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${RATING_PILL[rating]}`}
                      >
                        {rating}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
          Photo estimates are AI predictions (Likely / Uncertain), never verified measurements or guarantees.
        </p>
      </div>
    </div>
  );
};
