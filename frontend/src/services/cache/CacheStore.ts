/**
 * Purpose: Persistent cache store backed by MMKV with TTL freshness, ETag storage,
 * and LRU eviction. Synchronous under the hood but keeps async signature for API compat.
 */
import { mmkvCache } from './MMKVStorage';

export type CacheState = 'miss' | 'fresh' | 'stale';

export interface CacheEntry<T> {
  data: T;
  etag?: string;
  timestamp: number;
  ttlMs: number;
  version?: number;
}

export interface CacheLookup<T> {
  entry: CacheEntry<T> | null;
  state: CacheState;
}

const getCacheState = (entry: CacheEntry<unknown> | null, now: number): CacheState => {
  if (!entry) return 'miss';
  if (now - entry.timestamp > entry.ttlMs) return 'stale';
  return 'fresh';
};

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export class CacheStore {
  getState(entry: CacheEntry<unknown> | null, now: number = Date.now()): CacheState {
    return getCacheState(entry, now);
  }

  async getEntry<T>(key: string): Promise<CacheEntry<T> | null> {
    try {
      const raw = mmkvCache.getString(key);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (!parsed || typeof parsed.timestamp !== 'number' || typeof parsed.ttlMs !== 'number') {
        return null;
      }

      return parsed;
    } catch (error) {
      console.warn('[CacheStore] Failed to read cache entry:', key, error);
      return null;
    }
  }

  async getLookup<T>(key: string): Promise<CacheLookup<T>> {
    const entry = await this.getEntry<T>(key);
    return {
      entry,
      state: getCacheState(entry, Date.now()),
    };
  }

  async setEntry<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    try {
      mmkvCache.set(key, JSON.stringify(entry));
    } catch (error) {
      console.warn('[CacheStore] Failed to persist cache entry:', key, error);
    }
  }

  async touch(key: string, ttlMs?: number): Promise<void> {
    const entry = await this.getEntry<unknown>(key);
    if (!entry) return;

    const updated: CacheEntry<unknown> = {
      ...entry,
      timestamp: Date.now(),
      ttlMs: ttlMs ?? entry.ttlMs,
    };

    await this.setEntry(key, updated);
  }

  async remove(key: string): Promise<void> {
    try {
      mmkvCache.delete(key);
    } catch (error) {
      console.warn('[CacheStore] Failed to remove cache entry:', key, error);
    }
  }

  clearMemory(): void {
    mmkvCache.clearAll();
    mmkvCache.trim();
  }

  getStorageSize(): number {
    return mmkvCache.size;
  }

  trim(): void {
    mmkvCache.trim();
  }

  getAllKeys(): string[] {
    return mmkvCache.getAllKeys();
  }

  getRawValue(key: string): string | undefined {
    return mmkvCache.getString(key);
  }

  /**
   * LRU eviction: removes oldest entries (by timestamp) when storage exceeds maxBytes.
   */
  evictIfNeeded(maxBytes: number = DEFAULT_MAX_BYTES): void {
    if (mmkvCache.size <= maxBytes) return;

    const keys = mmkvCache.getAllKeys();
    const entries: { key: string; timestamp: number; size: number }[] = [];

    for (const key of keys) {
      const raw = mmkvCache.getString(key);
      if (!raw) continue;

      let timestamp = 0;
      try {
        const parsed = JSON.parse(raw);
        timestamp = typeof parsed.timestamp === 'number' ? parsed.timestamp : 0;
      } catch {
        // Corrupted entry — treat as oldest
      }

      entries.push({ key, timestamp, size: raw.length });
    }

    // Sort oldest first
    entries.sort((a, b) => a.timestamp - b.timestamp);

    let currentSize = mmkvCache.size;
    for (const entry of entries) {
      if (currentSize <= maxBytes) break;
      mmkvCache.delete(entry.key);
      currentSize -= entry.size;
    }

    mmkvCache.trim();
  }
}

export const cacheStore = new CacheStore();
