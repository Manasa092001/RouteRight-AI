import React from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  HelpCircle,
  Ruler,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { RouteItem, RouteRating, VehicleId, VEHICLE_OPTIONS } from '../types';

interface Props {
  route: RouteItem | null;
  vehicle: VehicleId;
  dataSource?: string;
  originCoords?: [number, number] | null;
  vehicleProfileNote?: string;
  onClose: () => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

const RATING_PILL: Record<RouteRating, string> = {
  Suitable: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  Risky: 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
  Uncertain: 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
  Unsuitable: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
};

/**
 * "Explain this rating" slide-over drawer (Priority 3).
 * Shows the bottleneck segment's road photo from /data/images, measured width
 * (if available), detected obstacles, parking status, and Gemini's reasoning.
 */
export const ExplainDrawer: React.FC<Props> = ({
  route,
  vehicle,
  dataSource,
  originCoords,
  vehicleProfileNote,
  onClose,
}) => {
  if (!route) return null;

  const seg = route.worst_segment ?? route.segments?.[0] ?? null;
  const vehicleLabel =
    VEHICLE_OPTIONS.find((v) => v.id === vehicle)?.label ?? vehicle;
  const imageSrc = seg?.image_url
    ? seg.image_url.startsWith('http')
      ? seg.image_url
      : `${API_BASE}${seg.image_url}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Explain route rating"
      data-testid="explain-drawer"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              Rating explanation · {vehicleLabel}
            </p>
            <h3 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
              {route.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation"
            data-testid="close-explain-btn"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Overall route rating summary */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${RATING_PILL[route.rating]}`}
          >
            {route.rating === 'Suitable' && <CheckCircle2 className="h-3.5 w-3.5" />}
            {route.rating === 'Risky' && <AlertTriangle className="h-3.5 w-3.5" />}
            {route.rating === 'Uncertain' && <HelpCircle className="h-3.5 w-3.5" />}
            {route.rating === 'Unsuitable' && <ShieldAlert className="h-3.5 w-3.5" />}
            Route rating: {route.rating}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Confidence: {route.confidence}
          </span>
          <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300">
            {route.coverage_label}
          </span>
        </div>

        {seg ? (
          <div className="space-y-4">
            {/* Road Photo */}
            {imageSrc ? (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800">
                <img
                  src={imageSrc}
                  alt={`Road view of ${seg.name}`}
                  className="h-48 w-full object-cover sm:h-56"
                />
                <div className="flex items-center justify-between px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Camera className="h-3.5 w-3.5" />
                    Key segment: {seg.name}
                  </span>
                  {seg.road_width_estimate && (
                    <span className="capitalize">AI width: {seg.road_width_estimate}</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400">
                No local road photo available for {seg.name}.
              </div>
            )}

            {/* Measured width vs AI override note */}
            {seg.measured_width_m != null && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-sm text-blue-950 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-100">
                <div className="flex items-center gap-2 font-bold">
                  <Ruler className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Measured width: ~{seg.measured_width_m} m (Overrides AI estimate → Verified)
                </div>
                {seg.measurement_status && (
                  <p className="mt-1 text-xs text-blue-800/80 dark:text-blue-300/80">
                    {seg.measurement_status}
                  </p>
                )}
              </div>
            )}

            {/* Gemini Reasoning */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Gemini Road Image Analysis
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {seg.ai_reasoning || seg.reason || route.reason}
              </p>

              {/* Obstacles & Parking */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                  Roadside parking: {seg.parking_on_road ? 'Yes' : 'No'}
                </span>
                {seg.obstacles?.map((obs) => (
                  <span
                    key={obs}
                    className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-800"
                  >
                    {obs}
                  </span>
                ))}
              </div>
            </div>

            {/* Vehicle-by-vehicle breakdown from Gemini */}
            {seg.suitability_by_vehicle && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  AI suitability estimate by vehicle (this segment)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {VEHICLE_OPTIONS.map((v) => {
                    const r = seg.suitability_by_vehicle?.[v.id] ?? 'Uncertain';
                    const isCurrent = v.id === vehicle;
                    return (
                      <div
                        key={v.id}
                        className={[
                          'rounded-xl border px-2.5 py-2 text-center',
                          isCurrent
                            ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
                        ].join(' ')}
                      >
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {v.label}
                        </div>
                        <div
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${RATING_PILL[r]}`}
                        >
                          {r}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
            No measured road segments or cached photos exist for this route yet. Distance and
            travel time are live, so suitability defaults to <strong>Uncertain</strong>.
          </div>
        )}

        {/* Technical & OSM Evidence Details (moved here to keep main screen clean) */}
        {(route.osm_evidence || dataSource || originCoords || vehicleProfileNote) && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
            <p className="mb-1.5 font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Evidence &amp; Technical Details
            </p>
            {route.osm_evidence && (
              <div className="space-y-1">
                <p>
                  <strong>OSM enrichment:</strong> {route.osm_evidence.source} (
                  {route.osm_evidence.edge_count} edges, {route.osm_evidence.matched_way_count}{' '}
                  ways)
                </p>
                <p>
                  <strong>Road classes:</strong> Dominant {route.osm_evidence.dominant_road_class} ·{' '}
                  {route.osm_evidence.major_share_pct}% arterial/major ·{' '}
                  {route.osm_evidence.minor_share_pct}% residential/minor
                </p>
                {route.osm_evidence.explicit_restrictions &&
                  route.osm_evidence.explicit_restrictions.length > 0 && (
                    <p>
                      <strong>Restrictions:</strong>{' '}
                      {route.osm_evidence.explicit_restrictions.join(', ')}
                    </p>
                  )}
              </div>
            )}
            {dataSource && (
              <p className="mt-1">
                <strong>Routing source:</strong> {dataSource}
              </p>
            )}
            {originCoords && (
              <p className="mt-1">
                <strong>Origin used:</strong> {originCoords[0]}, {originCoords[1]}
              </p>
            )}
            {vehicleProfileNote && (
              <p className="mt-1 text-[11px] opacity-85">{vehicleProfileNote}</p>
            )}
          </div>
        )}

        <p className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
          Ratings are AI estimates and starting profiles, not guarantees. Always verify on the road.
        </p>
      </div>
    </div>
  );
};
