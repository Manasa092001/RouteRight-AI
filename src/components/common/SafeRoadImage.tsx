/**
 * Purpose: Resilient road image renderer implementing the Zero-Broken-Image Policy.
 * Use cases: Renders uploaded previews, sample photographs, or stored scan thumbnails with
 * clean fallback UI if an image fails to load or is absent.
 */

import { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface SafeRoadImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

/**
 * Renders a road photograph with `referrerPolicy="no-referrer"` and a styled dark-navy
 * fallback container if loading fails.
 */
export function SafeRoadImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel = 'Road photograph preview unavailable',
}: SafeRoadImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-[#0A1624] text-slate-400 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 text-slate-500" aria-hidden="true" />
        <span className="text-xs leading-snug max-w-[180px]">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
