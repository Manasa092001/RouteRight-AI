import React from 'react';
import { VehicleId } from '../types';

interface Props {
  vehicle: VehicleId;
  className?: string;
}

/**
 * Simple, friendly illustrated SVG icons for the 6 vehicle buttons.
 * Designed so any user can recognize their vehicle at a glance — no specs needed.
 */
export const VehicleIllustration: React.FC<Props> = ({ vehicle, className = 'w-16 h-16' }) => {
  switch (vehicle) {
    case 'bike':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          <circle cx="19" cy="40" r="10" stroke="currentColor" strokeWidth="4" />
          <circle cx="61" cy="40" r="10" stroke="currentColor" strokeWidth="4" />
          <path
            d="M19 40L32 24H48L61 40M32 24L27 16H21M48 24L52 16H59M35 38L44 24"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="29" y="19" width="13" height="4" rx="2" fill="currentColor" />
        </svg>
      );

    case 'auto':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          {/* Classic yellow-and-green auto-rickshaw silhouette */}
          <path
            d="M16 39V22C16 15 21 12 28 12H50C57 12 63 17 65 25L67 34V39H16Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path d="M24 12V27H54L52 15" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M16 27H65" stroke="currentColor" strokeWidth="3" />
          <circle cx="24" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
          <circle cx="58" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
        </svg>
      );

    case 'car':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 38V30C12 27 14 25 17 25L23 16C25 13 28 12 31 12H49C52 12 55 13 57 16L63 25C66 25 68 27 68 30V38H12Z"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <path d="M24 24H56" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M40 12V24" stroke="currentColor" strokeWidth="3" />
          <circle cx="23" cy="40" r="7.5" fill="white" stroke="currentColor" strokeWidth="3.5" />
          <circle cx="57" cy="40" r="7.5" fill="white" stroke="currentColor" strokeWidth="3.5" />
        </svg>
      );

    case 'bus':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          <rect
            x="9"
            y="12"
            width="62"
            height="28"
            rx="5"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="3.5"
          />
          <path d="M9 26H71" stroke="currentColor" strokeWidth="3" />
          <path d="M25 12V26M41 12V26M57 12V26" stroke="currentColor" strokeWidth="3" />
          <circle cx="22" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
          <circle cx="58" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
        </svg>
      );

    case 'truck':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          <rect
            x="8"
            y="13"
            width="42"
            height="26"
            rx="3"
            fill="currentColor"
            fillOpacity="0.16"
            stroke="currentColor"
            strokeWidth="3.5"
          />
          <path
            d="M50 20H62C65 20 67 22 68 25L71 32V39H50V20Z"
            fill="currentColor"
            fillOpacity="0.12"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <circle cx="22" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
          <circle cx="60" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
        </svg>
      );

    case 'ambulance':
      return (
        <svg viewBox="0 0 80 56" fill="none" className={className} aria-hidden="true">
          {/* Emergency beacon */}
          <rect x="44" y="8" width="8" height="5" rx="2" fill="currentColor" />
          <path
            d="M10 15C10 13.3 11.3 12 13 12H50L57 21H67C69.2 21 71 22.8 71 25V39H10V15Z"
            fill="currentColor"
            fillOpacity="0.15"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          {/* Medical cross */}
          <path d="M29 19V31M23 25H35" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
          <circle cx="23" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
          <circle cx="58" cy="42" r="7" fill="white" stroke="currentColor" strokeWidth="3.5" />
        </svg>
      );
  }
};
