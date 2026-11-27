/**
 * Purpose: TTL-bounded in-memory LRU cache for road image analysis results.
 * Use cases: Prevents duplicate Gemini API requests when the same road photograph
 * set is analyzed repeatedly, conserving quota and returning instant responses.
 */

import { APP_CONFIG } from '../config/appConfig';
import type { RoadScanResult } from '../../shared/roadTypes';
import { logInfo } from '../utils/logger';

interface CacheEntry {
  result: RoadScanResult;
  modelName: string;
  promptVersion: string;
  cachedAt: number;
  expiresAt: number;
}

class RoadAnalysisCache {
  private readonly store = new Map<string, CacheEntry>();

  /**
   * Retrieves a non-expired road scan result for a given content cache key.
   */
  get(cacheKey: string): { result: RoadScanResult; modelName: string; promptVersion: string } | null {
    const entry = this.store.get(cacheKey);
    if (!entry) {
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(cacheKey);
      return null;
    }

    // Refresh LRU order
    this.store.delete(cacheKey);
    this.store.set(cacheKey, entry);

    logInfo('RoadAnalysisCache.get', 'Cache hit for road image analysis key', {
      cacheKeyPrefix: cacheKey.slice(0, 16),
      modelName: entry.modelName,
      promptVersion: entry.promptVersion,
    });
    return {
      result: entry.result,
      modelName: entry.modelName,
      promptVersion: entry.promptVersion,
    };
  }

  /**
   * Stores a validated Gemini road scan result with TTL and bounded LRU eviction.
   */
  set(cacheKey: string, result: RoadScanResult, modelName: string, promptVersion: string): void {
    if (this.store.size >= APP_CONFIG.cache.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) {
        this.store.delete(oldestKey);
      }
    }

    const now = Date.now();
    this.store.set(cacheKey, {
      result,
      modelName,
      promptVersion,
      cachedAt: now,
      expiresAt: now + APP_CONFIG.cache.ttlMs,
    });

    logInfo('RoadAnalysisCache.set', 'Cached road scan result', {
      cacheKeyPrefix: cacheKey.slice(0, 16),
      modelName,
      promptVersion,
      cacheSize: this.store.size,
    });
  }

  /**
   * Clears all cached entries (useful in tests or forced invalidation).
   */
  clear(): void {
    this.store.clear();
  }

  /**
   * Returns current number of active cached entries.
   */
  size(): number {
    return this.store.size;
  }
}

export const roadAnalysisCache = new RoadAnalysisCache();
