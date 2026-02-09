/**
 * Purpose: Persistent cache store backed by AsyncStorage with in-memory fast path.
 * Handles TTL freshness, ETag storage, and safe reads/writes for cache entries.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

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

// Computes cache freshness for a given timestamp.
const getCacheState = (entry: CacheEntry<unknown> | null, now: number): CacheState => {
  if (!entry) return 'miss';
  if (now - entry.timestamp > entry.ttlMs) return 'stale';
  return 'fresh';
};

export class CacheStore {
  private memory = new Map<string, CacheEntry<unknown>>();

  // Returns cache state (miss/fresh/stale) for an entry at the given time.
  getState(entry: CacheEntry<unknown> | null, now: number = Date.now()): CacheState {
    return getCacheState(entry, now);
  }

  // Reads a cache entry from memory or AsyncStorage (validates structure).
  async getEntry<T>(key: string): Promise<CacheEntry<T> | null> {
    if (this.memory.has(key)) {
      return this.memory.get(key) as CacheEntry<T>;
    }

    try {
      const raw = await AsyncStorage.getItem(key);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (!parsed || typeof parsed.timestamp !== 'number' || typeof parsed.ttlMs !== 'number') {
        return null;
      }

      this.memory.set(key, parsed as CacheEntry<unknown>);
      return parsed;
    } catch (error) {
      console.warn('[CacheStore] Failed to read cache entry:', key, error);
      return null;
    }
  }

  // Reads entry and returns both entry and computed freshness.
  async getLookup<T>(key: string): Promise<CacheLookup<T>> {
    const entry = await this.getEntry<T>(key);
    return {
      entry,
      state: getCacheState(entry, Date.now()),
    };
  }

  // Writes entry to memory and AsyncStorage.
  async setEntry<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    this.memory.set(key, entry as CacheEntry<unknown>);
    try {
      await AsyncStorage.setItem(key, JSON.stringify(entry));
    } catch (error) {
      console.warn('[CacheStore] Failed to persist cache entry:', key, error);
    }
  }

  // Updates timestamp/TTL without changing payload (used on 304).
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

  // Removes entry from memory and AsyncStorage.
  async remove(key: string): Promise<void> {
    this.memory.delete(key);
    try {
      await AsyncStorage.removeItem(key);
    } catch (error) {
      console.warn('[CacheStore] Failed to remove cache entry:', key, error);
    }
  }

  // Clears in-memory cache (does not touch AsyncStorage).
  clearMemory(): void {
    this.memory.clear();
  }
}

export const cacheStore = new CacheStore();
