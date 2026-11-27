/**
 * Purpose: Large, instantly recognizable vector vehicle icons for RouteRight AI.
 * Use cases: Renders unmistakable silhouettes for Bike, Auto-rickshaw, Car, Bus, Truck,
 * and Ambulance across Road Scan results, Navigate selection, Report Road, and Road Intelligence.
 */

import type { VehicleType } from '../../../shared/roadTypes';

interface VehicleIconProps {
  vehicle: VehicleType;
  className?: string;
}

/**
 * Renders a crisp, high-contrast vector icon for the specified vehicle class.
 */
export function VehicleIcon({ vehicle, className = 'w-9 h-9' }: VehicleIconProps) {
  switch (vehicle) {
    case 'bike':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="33" r="6.5" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="36" cy="33" r="6.5" stroke="currentColor" strokeWidth="2.5" />
          <path
            d="M12 33L18 22H27L36 33M27 22L31 14H36M19 22L16 17H12M22 28H29"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'auto':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M9 32V20C9 15.5 12.5 12 17 12H28C32.5 12 36 15.5 36.8 20L39 27V32H9Z"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M23 12V32M9 24H38" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="15" cy="35" r="4" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="34" cy="35" r="4" stroke="currentColor" strokeWidth="2.4" />
          <path d="M27 17H33" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'car':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M8 31V25.5L13 17.5C14.2 15.6 16.3 14.5 18.5 14.5H29.5C31.7 14.5 33.8 15.6 35 17.5L40 25.5V31H8Z"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M12 24.5H36" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="15" cy="33.5" r="4" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="33" cy="33.5" r="4" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      );
    case 'bus':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <rect x="6" y="12" width="36" height="20" rx="3.5" stroke="currentColor" strokeWidth="2.4" />
          <path d="M6 23H42M16 12V23M26 12V23M35 12V32" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="14.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="34.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      );
    case 'truck':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="13" width="24" height="19" rx="2" stroke="currentColor" strokeWidth="2.4" />
          <path
            d="M29 19H36.5L42 25V32H29V19Z"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M33 23H39.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="13.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="35.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      );
    case 'ambulance':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M6 16C6 14.3 7.3 13 9 13H29L35 19.5H40C41.1 19.5 42 20.4 42 21.5V32H6V16Z"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M22 10H26" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M18 18.5V26.5M14 22.5H22" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="14.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
          <circle cx="34.5" cy="35" r="3.8" stroke="currentColor" strokeWidth="2.4" />
        </svg>
      );
  }
}
