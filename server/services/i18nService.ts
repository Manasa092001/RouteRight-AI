/**
 * Purpose: Server-side multilingual intelligence and cached safety translation service.
 * Use cases: Renders instant validated emergency corridor notifications in each driver's
 * independent preferred language, and optionally translates dynamic Gemini explanations
 * using Gemini 4 Neon with in-memory caching and transparent fallback.
 */

import { GoogleGenAI } from '@google/genai';
import { resolveGeminiModelName } from '../config/appConfig';
import {
  resolveLanguagePack,
  type ResolvedLanguagePack,
} from '../../shared/i18nCatalog';
import { logWarn } from '../utils/logger';

const dynamicTranslationCache = new Map<string, string>();

export interface LocalizedEmergencyMessage {
  requestedLanguage: string;
  resolvedLanguage: string;
  dir: 'ltr' | 'rtl';
  speechLocale: string;
  headline: string;
  giveWayInstruction: string;
  safetyDisclaimer: string;
  distanceLabel: string;
  etaLabel: string;
  spokenAnnouncement: string;
  translationSource: 'validated_cache' | 'fallback_english';
  fallbackUsed: boolean;
  fallbackNotice?: string;
}

/**
 * Renders an urgent emergency notification in the target driver's preferred language
 * strictly from validated, cached safety translations (zero LLM latency on safety alerts).
 */
export function renderEmergencyNotificationForLanguage(params: {
  languageCode: string;
  distanceAheadKm: number;
  etaSeconds: number;
  segmentName: string;
  stage?: 'advance' | 'proximity';
}): LocalizedEmergencyMessage {
  const resolved: ResolvedLanguagePack = resolveLanguagePack(params.languageCode);
  const { pack } = resolved;
  const isProximity = params.stage === 'proximity';
  const distText =
    params.distanceAheadKm < 1
      ? `${Math.round(params.distanceAheadKm * 1000)} m`
      : `${params.distanceAheadKm.toFixed(2)} km`;
  const etaMinutes = Math.max(1, Math.round(params.etaSeconds / 60));
  const etaText = params.etaSeconds < 90 ? `${Math.max(10, Math.round(params.etaSeconds))} s` : `~${etaMinutes} min`;

  const headline =
    isProximity && pack.emergencyProximityHeadline
      ? pack.emergencyProximityHeadline
      : isProximity
        ? `⚠️ ${pack.emergencyHeadline} (${distText})`
        : pack.emergencyHeadline;

  const spokenAnnouncement = `${headline}. ${pack.emergencyDistanceLabel}: ${distText}. ${pack.emergencyEtaLabel}: ${etaText}. ${pack.emergencyGiveWayInstruction}`;

  return {
    requestedLanguage: resolved.requestedCode || 'en',
    resolvedLanguage: resolved.resolvedCode,
    dir: resolved.dir,
    speechLocale: resolved.speechLocale,
    headline,
    giveWayInstruction: pack.emergencyGiveWayInstruction,
    safetyDisclaimer: pack.emergencySafetyDisclaimer,
    distanceLabel: `${pack.emergencyDistanceLabel}: ${distText}`,
    etaLabel: `${pack.emergencyEtaLabel}: ${etaText}`,
    spokenAnnouncement,
    translationSource: resolved.fallbackUsed ? 'fallback_english' : 'validated_cache',
    fallbackUsed: resolved.fallbackUsed,
    fallbackNotice: resolved.fallbackNotice,
  };
}

/**
 * Dynamically translates non-urgent text (e.g., route explanations or road analysis notes)
 * into the user's preferred language via Gemini 4 Neon with caching and graceful fallback.
 */
export async function translateDynamicTextWithGemini(params: {
  text: string;
  targetLanguage: string;
}): Promise<{
  translatedText: string;
  source: 'gemini-4-neon' | 'cache' | 'fallback_original';
  fallbackNotice?: string;
}> {
  const { text, targetLanguage } = params;
  const cleanedLang = targetLanguage.trim();
  if (!cleanedLang || cleanedLang.toLowerCase() === 'en' || cleanedLang.toLowerCase() === 'english') {
    return { translatedText: text, source: 'cache' };
  }

  const cacheKey = `${cleanedLang.toLowerCase()}::${text}`;
  const cached = dynamicTranslationCache.get(cacheKey);
  if (cached) {
    return { translatedText: cached, source: 'cache' };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      translatedText: text,
      source: 'fallback_original',
      fallbackNotice: `Dynamic Gemini translation to "${cleanedLang}" unavailable without GEMINI_API_KEY; showing original text.`,
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const modelName = resolveGeminiModelName();
    const response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Translate the following road safety text accurately into ${cleanedLang}. Preserve all safety cautions, never guarantee emergency clearance, and output ONLY the translated text:\n\n${text}`,
            },
          ],
        },
      ],
      config: { temperature: 0.1 },
    });

    const translated = response.text?.trim();
    if (!translated) {
      throw new Error('Empty translation response');
    }

    if (dynamicTranslationCache.size > 300) {
      const oldest = dynamicTranslationCache.keys().next().value;
      if (oldest) dynamicTranslationCache.delete(oldest);
    }
    dynamicTranslationCache.set(cacheKey, translated);
    return { translatedText: translated, source: 'gemini-4-neon' };
  } catch (error) {
    logWarn('translateDynamicTextWithGemini', 'Dynamic translation fell back to original text', {
      targetLanguage: cleanedLang,
      reason: error instanceof Error ? error.message : String(error),
    });
    return {
      translatedText: text,
      source: 'fallback_original',
      fallbackNotice: `Dynamic translation to "${cleanedLang}" temporarily unavailable; showing clear original text.`,
    };
  }
}
