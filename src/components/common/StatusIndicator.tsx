/**
 * Purpose: Color-blind-safe semantic status indicator for vehicle accessibility classifications.
 * Use cases: Displays Green (Potentially suitable), Amber (Needs verification), or Red
 * (Likely unsuitable) using paired iconography and explicit text labels without pill clutter.
 */

import { AlertTriangle, CheckCircle2, OctagonAlert } from 'lucide-react';
import { ACCESSIBILITY_META, type AccessibilityStatus } from '../../../shared/roadTypes';

interface StatusIndicatorProps {
  status: AccessibilityStatus;
  compact?: boolean;
}

const STATUS_STYLE_MAP: Record<AccessibilityStatus, string> = {
  green: 'text-emerald-400',
  amber: 'text-amber-400',
  red: 'text-rose-400',
};

/**
 * Renders an accessible accessibility status label paired with its semantic icon.
 */
export function StatusIndicator({ status, compact = false }: StatusIndicatorProps) {
  const meta = ACCESSIBILITY_META[status];
  const colorClass = STATUS_STYLE_MAP[status];

  return (
    <span className={`inline-flex items-center gap-1.5 font-medium ${colorClass}`}>
      {status === 'green' && <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
      {status === 'amber' && <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />}
      {status === 'red' && <OctagonAlert className="w-4 h-4 shrink-0" aria-hidden="true" />}
      <span className="whitespace-nowrap">{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

/**
 * Returns subtle border and tint classes for semantic status emphasis on cards/controls.
 */
export function getStatusSurfaceClass(status: AccessibilityStatus): string {
  switch (status) {
    case 'green':
      return 'border-emerald-500/30 bg-emerald-500/[0.06]';
    case 'amber':
      return 'border-amber-500/35 bg-amber-500/[0.06]';
    case 'red':
      return 'border-rose-500/35 bg-rose-500/[0.06]';
  }
}
