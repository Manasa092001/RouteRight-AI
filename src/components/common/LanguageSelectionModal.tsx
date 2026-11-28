/**
 * Purpose: First-launch and Settings searchable Language Selection screen for RouteRight AI 2.0.
 * Use cases: Lets users choose their own personal default language across Indian and international
 * languages (including regional Unicode scripts and RTL languages) or request an additional
 * language without ever hardcoding English as the default.
 */

import { useMemo, useState } from 'react';
import { Check, Globe, Search, X } from 'lucide-react';
import {
  LANGUAGE_CATALOG,
  resolveLanguagePack,
} from '../../../shared/i18nCatalog';

interface LanguageSelectionModalProps {
  isOpen: boolean;
  isFirstLaunch: boolean;
  currentLanguage: string | null;
  onSelectLanguage: (languageCode: string) => void;
  onClose?: () => void;
}

/**
 * Renders the searchable language picker modal (full-screen onboarding on first launch,
 * dismissible Settings dialog afterwards).
 */
export function LanguageSelectionModal({
  isOpen,
  isFirstLaunch,
  currentLanguage,
  onSelectLanguage,
  onClose,
}: LanguageSelectionModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingSelection, setPendingSelection] = useState<string>(currentLanguage ?? '');
  const [requestedLanguage, setRequestedLanguage] = useState('');

  const resolvedPreview = useMemo(
    () => resolveLanguagePack(pendingSelection || currentLanguage),
    [pendingSelection, currentLanguage],
  );

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return LANGUAGE_CATALOG;
    return LANGUAGE_CATALOG.filter(
      (lang) =>
        lang.englishName.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q) ||
        lang.region.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const indianLanguages = filteredLanguages.filter((l) => l.region === 'Indian');
  const internationalLanguages = filteredLanguages.filter((l) => l.region === 'International');

  if (!isOpen) {
    return null;
  }

  function handleSaveSelected(): void {
    if (!pendingSelection.trim()) {
      return;
    }
    onSelectLanguage(pendingSelection.trim());
  }

  function handleSaveRequested(): void {
    const custom = requestedLanguage.trim();
    if (!custom) {
      return;
    }
    onSelectLanguage(custom);
    setRequestedLanguage('');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="language-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B14]/85 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700/80 bg-[#0D1B2A] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-teal-400">
              <Globe className="w-4 h-4" aria-hidden="true" />
              <span>RouteRight AI · Personalized Multilingual Intelligence</span>
            </div>
            <h2 id="language-modal-title" className="text-xl font-bold text-slate-50">
              {resolvedPreview.pack.chooseLanguageTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {resolvedPreview.pack.chooseLanguageSubtitle}
            </p>
          </div>
          {!isFirstLaunch && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close language settings"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Search */}
        <div className="px-6 pt-4 pb-2">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={resolvedPreview.pack.searchLanguagePlaceholder}
              className="w-full rounded-lg border border-slate-700 bg-[#081423] pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Language Grid */}
        <div className="px-6 py-3 max-h-[340px] overflow-y-auto space-y-5">
          {indianLanguages.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                Indian Languages
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {indianLanguages.map((lang) => {
                  const isSelected = pendingSelection === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setPendingSelection(lang.code)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-teal-400 bg-teal-500/15 text-slate-50'
                          : 'border-slate-700/70 bg-[#081423] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{lang.nativeName}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {lang.englishName} {lang.dir === 'rtl' ? '· RTL' : ''}
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-teal-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {internationalLanguages.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                International Languages
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {internationalLanguages.map((lang) => {
                  const isSelected = pendingSelection === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setPendingSelection(lang.code)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-teal-400 bg-teal-500/15 text-slate-50'
                          : 'border-slate-700/70 bg-[#081423] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{lang.nativeName}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {lang.englishName} {lang.dir === 'rtl' ? '· RTL' : ''}
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-teal-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Request Additional Language */}
          <div className="rounded-xl border border-slate-700/60 bg-[#081423] p-4 space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              {resolvedPreview.pack.requestLanguageTitle}
            </div>
            <p className="text-[11px] text-slate-400">
              Enter any additional language. Your preference is saved without being overwritten; if
              validated safety strings are not yet available, a clear readable fallback is shown.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <input
                type="text"
                value={requestedLanguage}
                onChange={(e) => setRequestedLanguage(e.target.value)}
                placeholder={resolvedPreview.pack.requestLanguagePlaceholder}
                className="flex-1 min-w-[200px] rounded-lg border border-slate-700 bg-[#0D1B2A] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                disabled={!requestedLanguage.trim()}
                onClick={handleSaveRequested}
                className="rounded-lg border border-teal-500/40 bg-teal-500/10 px-3.5 py-2 text-xs font-semibold text-teal-300 hover:bg-teal-500/20 disabled:opacity-40"
              >
                {resolvedPreview.pack.requestLanguageButton}
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800 px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-[#091525]">
          <span className="text-xs text-slate-400">
            {pendingSelection
              ? `Selected: ${
                  LANGUAGE_CATALOG.find((l) => l.code === pendingSelection)?.nativeName ??
                  pendingSelection
                }`
              : 'Please pick a language above to continue'}
          </span>
          <button
            type="button"
            disabled={!pendingSelection.trim()}
            onClick={handleSaveSelected}
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-teal-500 px-5 py-2 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-40 transition-colors"
          >
            {resolvedPreview.pack.saveLanguageButton}
          </button>
        </div>
      </div>
    </div>
  );
}
