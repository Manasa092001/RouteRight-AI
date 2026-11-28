import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  HelpCircle,
  Info,
  Route as RouteIcon,
  ShieldAlert,
  Star,
} from 'lucide-react';
import {
  ConfidenceLevel,
  EmergencyCorridorSnapshot,
  RouteItem,
  RouteRating,
  RoutesResponse,
} from '../types';
import { RouteMap } from './RouteMap';
import { ExplainDrawer } from './ExplainDrawer';
import { EmergencyCorridorPanel } from './EmergencyCorridorPanel';

interface Props {
  data: RoutesResponse;
  selectedRouteId: string | null;
  corridor?: EmergencyCorridorSnapshot | null;
  onSelectRoute: (routeId: string) => void;
  onChangeTrip: () => void;
  onChangeVehicle: () => void;
}

const RATING_BADGE: Record<RouteRating, string> = {
  Suitable:
    'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  Risky:
    'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  Uncertain:
    'bg-violet-100 text-violet-900 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  Unsuitable:
    'bg-red-100 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
};

const CONFIDENCE_BADGE: Record<ConfidenceLevel, string> = {
  Verified:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  Likely:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Uncertain:
    'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
};

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

/**
 * Screen 3: Route Results
 * - Pre-route warning banner when any route contains an Unsuitable segment
 * - Neutral coverage banner when routes are outside the Indiranagar-Ulsoor pilot area
 * - Soft plausibility warning for > 500 km trips on Auto/Bike/Ambulance
 * - Colour-coded Leaflet map + route cards with Coverage chip
 * - Persistent footer disclaimer
 */
export const RouteResults: React.FC<Props> = ({
  data,
  selectedRouteId,
  corridor = null,
  onSelectRoute,
  onChangeTrip,
  onChangeVehicle,
}) => {
  const isEmergency = data.vehicle === 'ambulance';
  const [explainedRoute, setExplainedRoute] = useState<RouteItem | null>(null);
  const selectedRoute =
    data.routes.find((r) => r.id === selectedRouteId) ?? data.routes[0] ?? null;

  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-5 sm:py-8">
      {/* Top action bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onChangeTrip}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Edit trip
          </button>
          <button
            type="button"
            onClick={onChangeVehicle}
            className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Switch vehicle ({data.vehicle_label})
          </button>
        </div>

        {data.demo_mode && (
          <span
            data-testid="demo-data-badge"
            className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
          >
            Demo data
          </span>
        )}
      </div>

      {/* Trip header */}
      <div className="mb-4">
        <h2 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
          Routes for {data.vehicle_label}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {data.start_label} <span className="mx-1">→</span> {data.destination_label}
        </p>
      </div>

      {/* WARNING BANNER BEFORE ANY ROUTE when an Unsuitable segment exists */}
      {data.has_unsuitable && (
        <div
          role="alert"
          data-testid="unsuitable-warning-banner"
          className="mb-4 flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <p className="text-sm font-bold">Unsuitable road segment detected</p>
            <p className="mt-0.5 text-sm leading-relaxed">{data.warning_message}</p>
          </div>
        </div>
      )}

      {/* Soft plausibility warning (> 500 km for Auto / Bike / Ambulance) */}
      {data.plausibility_warning && (
        <div
          role="status"
          data-testid="plausibility-warning-banner"
          className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="text-sm font-medium leading-relaxed">{data.plausibility_warning}</p>
        </div>
      )}

      {/* Neutral banner when routes have no local suitability coverage yet */}
      {data.coverage_notice && (
        <div
          role="status"
          data-testid="coverage-notice-banner"
          className="mb-4 flex items-start gap-3 rounded-2xl border border-slate-300 bg-slate-100 p-4 text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
          <p className="text-sm leading-relaxed">{data.coverage_notice}</p>
        </div>
      )}

      {/* Opt-in Smart Emergency Corridor panel (Ambulance only, never auto-activated) */}
      {isEmergency && (
        <EmergencyCorridorPanel
          selectedRoute={selectedRoute}
          corridor={corridor}
        />
      )}

      {/* Interactive Leaflet Map */}
      <div className="mb-5">
        <RouteMap
          routes={data.routes}
          selectedRouteId={selectedRouteId}
          ambulancePosition={corridor?.active ? corridor.ambulance_position : null}
          onSelectRoute={onSelectRoute}
        />
      </div>

      {/* Route Cards */}
      <div className="space-y-3.5">
        {data.routes.map((route) => {
          const isSelected = route.id === selectedRouteId;

          return (
            <article
              key={route.id}
              onClick={() => onSelectRoute(route.id)}
              data-testid={`route-card-${route.id}`}
              className={[
                'cursor-pointer rounded-2xl border-2 bg-white p-4 transition-all sm:p-5 dark:bg-slate-900',
                isSelected
                  ? isEmergency
                    ? 'border-red-500 shadow-md ring-2 ring-red-500/20'
                    : 'border-blue-600 shadow-md ring-2 ring-blue-500/20'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
              ].join(' ')}
            >
              {/* Top row: Badges + Distance & Time */}
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {route.recommended && route.rating !== 'Uncertain' && (
                    <span
                      data-testid="recommended-badge"
                      className={[
                        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold text-white',
                        isEmergency ? 'bg-red-600' : 'bg-blue-600',
                      ].join(' ')}
                    >
                      <Star className="h-3.5 w-3.5 fill-current" />
                      Recommended for {data.vehicle_label}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${RATING_BADGE[route.rating]}`}
                  >
                    {route.rating === 'Suitable' && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {route.rating === 'Risky' && <AlertTriangle className="h-3.5 w-3.5" />}
                    {route.rating === 'Uncertain' && <HelpCircle className="h-3.5 w-3.5" />}
                    {route.rating === 'Unsuitable' && <ShieldAlert className="h-3.5 w-3.5" />}
                    {route.rating}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${CONFIDENCE_BADGE[route.confidence]}`}
                  >
                    {route.confidence}
                  </span>
                  {/* Coverage chip */}
                  <span
                    data-testid="coverage-chip"
                    className={[
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                      route.coverage_pct > 0
                        ? 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
                    ].join(' ')}
                  >
                    <Database className="h-3 w-3" />
                    {route.coverage_label}
                  </span>
                </div>

                {/* Distance & Time */}
                <div className="flex items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-4 w-4 text-slate-400" />
                    {formatDuration(route.duration_min)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <RouteIcon className="h-4 w-4 text-slate-400" />
                    {route.distance_km} km
                  </span>
                </div>
              </div>

              {/* Route name */}
              <h3 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                {route.name}
              </h3>

              {/* One-line plain-language reason */}
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {route.reason}
              </p>

              {/* Explain this rating button (Priority 3) */}
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  data-testid={`explain-btn-${route.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExplainedRoute(route);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Explain this rating
                </button>
                {route.worst_segment?.measured_width_m != null && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Min width: ~{route.worst_segment.measured_width_m} m
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Required Footer Disclaimer */}
      <footer className="mt-8 rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-3 text-center text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
        {data.disclaimer || 'Ratings are AI estimates, not guarantees. Always use your judgement.'}
      </footer>

      {/* Explain this rating drawer */}
      <ExplainDrawer
        route={explainedRoute}
        vehicle={data.vehicle}
        onClose={() => setExplainedRoute(null)}
      />
    </section>
  );
};
