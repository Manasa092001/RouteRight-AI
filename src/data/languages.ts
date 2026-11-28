import { LanguageOption, SupportedLanguageCode } from '../types';

export const LANGUAGE_STORAGE_KEY = 'routeright_driver_lang';

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', speech_lang: 'en-IN', rtl: false },
  { code: 'hi', label: 'हिन्दी (Hindi)', speech_lang: 'hi-IN', rtl: false },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)', speech_lang: 'kn-IN', rtl: false },
  { code: 'ta', label: 'தமிழ் (Tamil)', speech_lang: 'ta-IN', rtl: false },
  { code: 'te', label: 'తెలుగు (Telugu)', speech_lang: 'te-IN', rtl: false },
  { code: 'mr', label: 'मराठी (Marathi)', speech_lang: 'mr-IN', rtl: false },
  { code: 'ar', label: 'العربية (Arabic)', speech_lang: 'ar-SA', rtl: true },
];

export function loadSavedLanguage(): SupportedLanguageCode {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY) as SupportedLanguageCode | null;
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function saveLanguage(code: SupportedLanguageCode): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    // Ignore storage errors
  }
}

export function getLanguageMeta(code: SupportedLanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}
