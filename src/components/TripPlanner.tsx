import React, { useEffect, useState } from 'react';
import { ArrowLeft, MapPin, Navigation, Sparkles } from 'lucide-react';
import { PlaceSuggestion, VehicleId, VEHICLE_OPTIONS } from '../types';
import {
  DEFAULT_BIAS_CENTER,
  DEMO_DEST_PLACE,
  DEMO_START_PLACE,
} from '../data/indianPlaces';
import { PlaceAutocompleteInput } from './PlaceAutocompleteInput';
import { VehicleIllustration } from './VehicleIllustration';

interface Props {
  vehicle: VehicleId;
  startText: string;
  destText: string;
  startPlace: PlaceSuggestion | null;
  destPlace: PlaceSuggestion | null;
  loading: boolean;
  onStartTextChange: (value: string) => void;
  onDestTextChange: (value: string) => void;
  onStartPlaceChange: (place: PlaceSuggestion | null) => void;
  onDestPlaceChange: (place: PlaceSuggestion | null) => void;
  onSubmit: (
    useDemoTrip: boolean,
    overrideStart?: PlaceSuggestion,
    overrideDest?: PlaceSuggestion,
    bias?: { lat: number; lng: number }
  ) => void;
  onBack: () => void;
}

/**
 * Screen 2: Trip Planner
 * - India-wide autocomplete (debounced 400 ms, biased to user location or Bengaluru)
 * - User must tap a suggestion to confirm lat/lng
 * - Displays resolved full address under each field
 * - One-tap "Use demo trip" shortcut
 */
export const TripPlanner: React.FC<Props> = ({
  vehicle,
  startText,
  destText,
  startPlace,
  destPlace,
  loading,
  onStartTextChange,
  onDestTextChange,
  onStartPlaceChange,
  onDestPlaceChange,
  onSubmit,
  onBack,
}) => {
  const vehicleInfo = VEHICLE_OPTIONS.find((v) => v.id === vehicle)!;
  const isEmergency = vehicle === 'ambulance';
  const [biasCenter, setBiasCenter] = useState(DEFAULT_BIAS_CENTER);

  // Bias autocomplete toward user's current city if browser geolocation is allowed
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBiasCenter({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        // Silently keep Bengaluru default bias
      },
      { timeout: 3000, maximumAge: 300000 }
    );
  }, []);

  const canSubmit = Boolean(startPlace && destPlace && !loading);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startPlace || !destPlace) return;
    onSubmit(false, startPlace, destPlace, biasCenter);
  };

  const handleDemoTrip = () => {
    onStartTextChange(DEMO_START_PLACE.label);
    onDestTextChange(DEMO_DEST_PLACE.label);
    onStartPlaceChange(DEMO_START_PLACE);
    onDestPlaceChange(DEMO_DEST_PLACE);
    onSubmit(true, DEMO_START_PLACE, DEMO_DEST_PLACE, biasCenter);
  };

  return (
    <section className="mx-auto w-full max-w-xl px-4 py-6 sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Change vehicle
      </button>

      <div
        className={[
          'rounded-2xl border p-5 shadow-sm sm:p-6',
          isEmergency
            ? 'border-red-200 bg-white dark:border-red-900/60 dark:bg-slate-900'
            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
        ].join(' ')}
      >
        <div className="mb-6 flex items-center gap-3.5">
          <div
            className={[
              'flex h-14 w-16 shrink-0 items-center justify-center rounded-xl',
              isEmergency
                ? 'bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
            ].join(' ')}
          >
            <VehicleIllustration vehicle={vehicle} className="h-11 w-14" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Step 2 of 3 · {vehicleInfo.label}
            </p>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Where are you heading?
            </h2>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          <PlaceAutocompleteInput
            id="start-input"
            label="Start"
            placeholder="Search any area or city in India (e.g. J P Nagar)"
            icon={<MapPin className="h-5 w-5 text-emerald-600" />}
            value={startText}
            selectedPlace={startPlace}
            biasCenter={biasCenter}
            onInputChange={onStartTextChange}
            onSelectPlace={onStartPlaceChange}
          />

          <PlaceAutocompleteInput
            id="dest-input"
            label="Destination"
            placeholder="Search destination (e.g. BTM Layout, Pune)"
            icon={<Navigation className="h-5 w-5 text-blue-600" />}
            value={destText}
            selectedPlace={destPlace}
            biasCenter={biasCenter}
            onInputChange={onDestTextChange}
            onSelectPlace={onDestPlaceChange}
          />

          <div className="pt-2 space-y-3">
            <button
              type="submit"
              disabled={!canSubmit}
              data-testid="find-route-btn"
              className={[
                'flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white shadow-sm transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50',
                isEmergency
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-blue-600 hover:bg-blue-700',
              ].join(' ')}
            >
              {loading ? 'Checking routes...' : 'Find best route'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleDemoTrip}
              data-testid="demo-trip-btn"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-200 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Sparkles className="h-4 w-4 text-amber-500" />
              Use demo trip (Indiranagar → Ulsoor Lake)
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
