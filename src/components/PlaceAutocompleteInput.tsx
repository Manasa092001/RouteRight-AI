import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Mic, Volume2, X } from 'lucide-react';
import { PlaceSuggestion, SupportedLanguageCode } from '../types';
import { DEFAULT_BIAS_CENTER, searchOfflinePlaces } from '../data/indianPlaces';
import {
  getNavAnnouncementText,
  speechService,
} from '../services/speechService';
import { VoiceSearchModal } from './VoiceSearchModal';

interface Props {
  id: string;
  label: string;
  placeholder: string;
  icon: React.ReactNode;
  value: string;
  selectedPlace: PlaceSuggestion | null;
  biasCenter: { lat: number; lng: number } | null;
  language?: SupportedLanguageCode;
  fieldRole?: 'start' | 'dest';
  onInputChange: (text: string) => void;
  onSelectPlace: (place: PlaceSuggestion | null) => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

/**
 * Debounced (400 ms) India-wide place autocomplete input.
 * - Shows up to 5 suggestions with full addresses (area, city, state).
 * - User MUST tap a suggestion to lock in lat/lng.
 * - Displays the resolved full address under the field once confirmed.
 * - Falls back silently to bundled Indian cities when offline.
 */
export const PlaceAutocompleteInput: React.FC<Props> = ({
  id,
  label,
  placeholder,
  icon,
  value,
  selectedPlace,
  biasCenter,
  language = 'en',
  fieldRole = 'dest',
  onInputChange,
  onSelectPlace,
}) => {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [emptyMessage, setEmptyMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced 400 ms autocomplete search
  useEffect(() => {
    const trimmed = value.trim();
    if (selectedPlace || trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setEmptyMessage(null);
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (biasCenter) {
          params.set('lat', String(biasCenter.lat));
          params.set('lng', String(biasCenter.lng));
        }
        const resp = await fetch(`${API_BASE}/api/places/suggest?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const list: PlaceSuggestion[] = Array.isArray(data.suggestions)
          ? data.suggestions.slice(0, 5)
          : [];
        setSuggestions(list);
        setEmptyMessage(list.length === 0 && data.message ? String(data.message) : null);
        setOpen(true);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        // Offline fallback to curated Indian cities (only when network fails)
        const offline = searchOfflinePlaces(
          trimmed,
          biasCenter?.lat ?? DEFAULT_BIAS_CENTER.lat,
          biasCenter?.lng ?? DEFAULT_BIAS_CENTER.lng,
          5
        );
        setSuggestions(offline);
        setEmptyMessage(
          offline.length === 0
            ? 'No matching location found in India. Only Indian locations are supported.'
            : null
        );
        setOpen(true);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, selectedPlace, biasCenter]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    onInputChange(next);
    // Editing clears the locked selection so the user must tap a suggestion
    if (selectedPlace) {
      onSelectPlace(null);
    }
    if (next.trim().length >= 2) {
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const speakConfirmedPlace = (place: PlaceSuggestion) => {
    const event = fieldRole === 'start' ? 'start_set' : 'dest_set';
    const msg = getNavAnnouncementText(event, language, place.label);
    speechService.speak(msg, language, 'confirmation', 0.98);
  };

  const handleVoiceTranscript = (transcript: string) => {
    onSelectPlace(null);
    onInputChange(transcript);
    setOpen(true);
  };

  const handlePick = (place: PlaceSuggestion) => {
    onInputChange(place.label);
    onSelectPlace(place);
    setSuggestions([]);
    setOpen(false);
    speakConfirmedPlace(place);
  };

  const handleClear = () => {
    onInputChange('');
    onSelectPlace(null);
    setSuggestions([]);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200"
      >
        {label}
      </label>

      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2">
          {icon}
        </span>

        <input
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          onChange={handleTextChange}
          onFocus={() => {
            if (!selectedPlace && suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className={[
            'min-h-[48px] w-full rounded-xl border bg-slate-50 py-3 pl-11 pr-20 text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 dark:bg-slate-800/70 dark:text-white dark:focus:bg-slate-800',
            selectedPlace
              ? 'border-emerald-400 focus:border-emerald-500 focus:ring-emerald-500/20 dark:border-emerald-700'
              : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20 dark:border-slate-700',
          ].join(' ')}
        />

        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {searching && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}

          {!searching && value && (
            <button
              type="button"
              onClick={handleClear}
              aria-label={`Clear ${label || fieldRole}`}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            data-testid={`${id}-mic-btn`}
            aria-label="Voice search location"
            title="Voice search"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white shadow-xs transition hover:bg-blue-700 active:scale-95"
          >
            <Mic className="h-4 w-4" />
          </button>
        </div>
      </div>

      <VoiceSearchModal
        open={voiceModalOpen}
        fieldRole={fieldRole}
        language={language}
        onResult={handleVoiceTranscript}
        onClose={() => setVoiceModalOpen(false)}
      />

      {/* Resolved full address confirmation + speaker replay button */}
      {selectedPlace ? (
        <div
          data-testid={`${id}-resolved`}
          className="mt-1.5 flex items-start justify-between gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"
        >
          <span className="flex items-start gap-1.5">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{selectedPlace.full_address}</span>
          </span>
          <button
            type="button"
            data-testid={`${id}-speak-confirm-btn`}
            onClick={() => speakConfirmedPlace(selectedPlace)}
            aria-label="Replay confirmed location"
            title="Replay location confirmation"
            className="shrink-0 rounded-md p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : value.trim().length >= 2 ? (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Tap a suggestion below to confirm the exact location.
        </p>
      ) : null}

      {/* Autocomplete suggestions dropdown (up to 5) */}
      {open && !selectedPlace && (suggestions.length > 0 || searching || emptyMessage) && (
        <ul
          role="listbox"
          data-testid={`${id}-suggestions`}
          className="absolute left-0 right-0 z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {searching && suggestions.length === 0 && (
            <li className="px-3.5 py-2.5 text-sm text-slate-500 dark:text-slate-400">
              Searching places in India...
            </li>
          )}
          {!searching && emptyMessage && suggestions.length === 0 && (
            <li
              data-testid={`${id}-empty-msg`}
              className="px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300"
            >
              {emptyMessage}
            </li>
          )}
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => handlePick(item)}
                className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-blue-50 dark:hover:bg-slate-800"
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </div>
                  <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {item.full_address}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
