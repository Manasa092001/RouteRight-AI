/**
 * Purpose: Top navigation bar and mobile bottom navigation for RouteRight AI.
 * Use cases: Implements the top bar with localized labels across Navigate, Road Scan,
 * Emergency Corridor, Report Road, and Road Intelligence, plus a Language Settings trigger.
 */

import { Camera, Compass, Database, FileWarning, Globe, Siren } from 'lucide-react';
import type { UiTranslationPack } from '../../../shared/i18nCatalog';

export type AppTab =
  | 'navigate'
  | 'road-scan'
  | 'emergency'
  | 'report-road'
  | 'road-intelligence';

interface AppNavigationProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onNewScanClick: () => void;
  languageCode: string | null;
  languageLabel: string;
  translations: UiTranslationPack;
  onOpenLanguageSettings: () => void;
}

/**
 * Renders the single-row desktop header and compact mobile bottom navigation bar.
 */
export function AppNavigation({
  activeTab,
  onSelectTab,
  onNewScanClick,
  languageLabel,
  translations,
  onOpenLanguageSettings,
}: AppNavigationProps) {
  const navItems: Array<{
    id: AppTab;
    label: string;
    mobileLabel: string;
    icon: typeof Compass;
  }> = [
    { id: 'navigate', label: translations.navNavigate, mobileLabel: translations.navNavigate, icon: Compass },
    { id: 'road-scan', label: translations.navRoadScan, mobileLabel: translations.navRoadScan, icon: Camera },
    { id: 'emergency', label: translations.navEmergency, mobileLabel: 'Emergency', icon: Siren },
    { id: 'report-road', label: translations.navReportRoad, mobileLabel: 'Report', icon: FileWarning },
    { id: 'road-intelligence', label: translations.navIntelligence, mobileLabel: 'Intel', icon: Database },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#07111E]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand Wordmark */}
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

          {/* Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? item.id === 'emergency'
                        ? 'text-rose-400'
                        : 'text-teal-400'
                      : 'text-slate-300 hover:text-slate-50'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-0 bottom-0 h-0.5 ${
                        item.id === 'emergency' ? 'bg-rose-400' : 'bg-teal-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Language Settings + Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenLanguageSettings}
              title="Language Settings"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0D1B2A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-400/60 hover:text-teal-300 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-teal-400 shrink-0" aria-hidden="true" />
              <span className="max-w-[96px] truncate">{languageLabel}</span>
            </button>

            <button
              type="button"
              onClick={onNewScanClick}
              className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-teal-500 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#04131C] hover:bg-teal-400 transition-colors whitespace-nowrap shrink-0"
            >
              {translations.ctaScanRoad}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#07111E]/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium transition-colors ${
                  isActive
                    ? item.id === 'emergency'
                      ? 'text-rose-400'
                      : 'text-teal-400'
                    : 'text-slate-400 hover:text-slate-200'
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
