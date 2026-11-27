/**
 * Purpose: Centralized runtime configuration for the RouteRight AI backend server.
 * Use cases: Supplies Gemini model selection, upload limits, cache parameters,
 * storage file paths, and Cloud Run server settings from one maintainable module.
 */

import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  gemini: {
    modelName: string;
    promptVersion: string;
    maxRetries: number;
    baseRetryDelayMs: number;
    requestTimeoutMs: number;
  };
  upload: {
    maxImagesPerScan: number;
    maxSingleImageBytes: number;
    jsonBodyLimit: string;
    allowedMimeTypes: readonly string[];
  };
  cache: {
    maxEntries: number;
    ttlMs: number;
  };
  storage: {
    dataDirectory: string;
    storeFilePath: string;
  };
}

const SUPPORTED_IMAGE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
] as const;

const MODEL_ALIAS_MAP: Record<string, string> = {
  'gemini-4-hydrogen': 'gemini-4-hydrogen',
  'gemini-4-flash': 'gemini-4-hydrogen',
  'gemini-flash': 'gemini-4-hydrogen',
  'gemini-hydrogen': 'gemini-4-hydrogen',
  'gemini-3.1-flash-lite': 'gemini-3.1-flash-lite',
  'gemini-flash-lite': 'gemini-3.1-flash-lite',
  'flash-lite': 'gemini-3.1-flash-lite',
  'gemini-lite': 'gemini-3.1-flash-lite',
  'gemini-4-neon': 'gemini-4-neon',
  'gemini-pro': 'gemini-4-neon',
  'gemini-4': 'gemini-4-neon',
  'gemini-neon': 'gemini-4-neon',
  'gemini-4-carbon': 'gemini-4-carbon',
  'gemini-carbon': 'gemini-4-carbon',
  'gemini-4-argon': 'gemini-4-argon',
  'gemini-argon': 'gemini-4-argon',
};

const VALID_MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,64}$/;
export const ROAD_SCAN_PROMPT_VERSION = 'road-scan-v2.0';

/**
 * Normalizes a configured Gemini model string (including human-readable display names
 * such as "Gemini 3.1 Flash-Lite" or optional "models/" prefixes) into a valid API model ID.
 */
export function normalizeGeminiModelName(rawInput?: string): string {
  const trimmed = rawInput?.trim();
  if (!trimmed) {
    return 'gemini-4-hydrogen';
  }

  const withoutPrefix = trimmed.replace(/^models\//i, '').trim();
  const slug = withoutPrefix
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (MODEL_ALIAS_MAP[slug]) {
    return MODEL_ALIAS_MAP[slug];
  }

  if (VALID_MODEL_ID_PATTERN.test(slug) && slug.startsWith('gemini-')) {
    return slug;
  }

  return 'gemini-4-hydrogen';
}

/**
 * Resolves the configured Gemini multimodal model from environment variables,
 * normalizing display names and defaulting to the fast, image-capable `gemini-4-hydrogen` model.
 */
export function resolveGeminiModelName(): string {
  return normalizeGeminiModelName(process.env.GEMINI_MODEL);
}

/**
 * Builds the immutable application configuration object for the Express server.
 */
export function loadAppConfig(): AppConfig {
  const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
  const dataDirectory = path.resolve(process.cwd(), 'server', 'data');

  return {
    port,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    gemini: {
      modelName: resolveGeminiModelName(),
      promptVersion: ROAD_SCAN_PROMPT_VERSION,
      maxRetries: 2,
      baseRetryDelayMs: 900,
      requestTimeoutMs: 45_000,
    },
    upload: {
      maxImagesPerScan: 5,
      maxSingleImageBytes: 8 * 1024 * 1024,
      jsonBodyLimit: '40mb',
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    cache: {
      maxEntries: 120,
      ttlMs: 1000 * 60 * 60 * 6, // 6 hours
    },
    storage: {
      dataDirectory,
      storeFilePath: path.resolve(dataDirectory, 'intelligence-store.json'),
    },
  };
}

export const APP_CONFIG: AppConfig = loadAppConfig();
export const CONFIGURED_MODEL_OPTIONS = SUPPORTED_IMAGE_MODELS;
