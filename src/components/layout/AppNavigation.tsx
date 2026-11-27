/**
 * Purpose: Top navigation bar and mobile bottom navigation for RouteRight AI.
 * Use cases: Implements the 3-zone top bar contract (Brand wordmark | 4 concise single-line
 * tabs | 1 primary CTA button) on desktop and a compact thumb-friendly bottom bar on mobile.
 */

import { Camera, Compass, Database, FileWarning } from 'lucide-react';

export type AppTab = 'navigate' | 'road-scan' | 'report-road' | 'road-intelligence';

interface AppNavigationProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onNewScanClick: () => void;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: typeof Compass;
}> = [
  { id: 'navigate', label: 'Navigate', mobileLabel: 'Navigate', icon: Compass },
  { id: 'road-scan', label: 'Road Scan', mobileLabel: 'Road Scan', icon: Camera },
  { id: 'report-road', label: 'Report Road', mobileLabel: 'Report', icon: FileWarning },
  { id: 'road-intelligence', label: 'Road Intelligence', mobileLabel: 'Intelligence', icon: Database },
];

/**
 * Renders the single-row desktop header and compact mobile bottom navigation bar.
 */
export function AppNavigation({ activeTab, onSelectTab, onNewScanClick }: AppNavigationProps) {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#07111E]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('road-scan')}
            className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:rounded-md"
          >
            <svg
              viewBox="0 0 28 28"
              fill="none"
              className="w-7 h-7 text-teal-400 shrink-0"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="24"
                height="24"
                rx="6"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M9 21L12.2 7M19 21L15.8 7M14 10V12.5M14 15.5V19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="font-display text-lg font-bold tracking-tight text-slate-50">
              RouteRight AI
            </span>
          </button>

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-teal-400'
                      : 'text-slate-300 hover:text-slate-50'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onNewScanClick}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-[#04131C] hover:bg-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              Scan Road
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (compact 60px height, <= 15% mobile viewport cap) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#07111E]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap truncate max-w-full">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
