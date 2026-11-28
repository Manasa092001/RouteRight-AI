import React from 'react';
import { VEHICLE_OPTIONS, VehicleId } from '../types';
import { VehicleIllustration } from './VehicleIllustration';

interface Props {
  selectedVehicle: VehicleId | null;
  onSelect: (vehicle: VehicleId) => void;
}

/**
 * Screen 1: Vehicle Picker
 * Six large picture buttons. Zero height/width/weight/turning-radius inputs.
 */
export const VehiclePicker: React.FC<Props> = ({ selectedVehicle, onSelect }) => {
  return (
    <section className="mx-auto w-full max-w-2xl px-4 py-6 sm:py-10">
      <div className="mb-6 text-center sm:mb-8">
        <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold tracking-wide text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
          Step 1 of 3
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          What vehicle are you travelling in?
        </h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-400">
          Pick your vehicle and we will recommend routes that actually fit it — no dimensions needed.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4">
        {VEHICLE_OPTIONS.map((v) => {
          const isSelected = selectedVehicle === v.id;
          const isAmbulance = v.id === 'ambulance';

          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelect(v.id)}
              data-testid={`vehicle-btn-${v.id}`}
              className={[
                'group relative flex min-h-[144px] flex-col items-center justify-center rounded-2xl border-2 p-4 text-center transition-all duration-150 active:scale-[0.98]',
                'focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/40',
                isAmbulance
                  ? 'border-red-200 bg-red-50/70 hover:border-red-400 hover:bg-red-50 dark:border-red-900/70 dark:bg-red-950/30 dark:hover:border-red-500'
                  : 'border-slate-200 bg-white hover:border-blue-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500',
                isSelected
                  ? isAmbulance
                    ? 'ring-2 ring-red-500 border-red-500'
                    : 'ring-2 ring-blue-600 border-blue-600'
                  : '',
              ].join(' ')}
            >
              <div
                className={[
                  'mb-3 flex h-16 w-20 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105',
                  isAmbulance
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-800 dark:text-slate-100',
                ].join(' ')}
              >
                <VehicleIllustration vehicle={v.id} className="h-14 w-20" />
              </div>

              <span
                className={[
                  'text-base font-bold sm:text-lg',
                  isAmbulance
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-slate-900 dark:text-white',
                ].join(' ')}
              >
                {v.label}
              </span>
              <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {v.tagline}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
