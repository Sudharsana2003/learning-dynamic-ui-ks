/**
 * Purpose: Show detail cache orchestration (episodes, trailers).
 * Handles ETag validation, TTL checks, and in-flight request de-duplication.
 * Follows the same pattern as HomeCacheService.
 */
import { getEpisodesForShow } from '../../api/video';
import { getTrailersForShow } from '../../api/trailer';
import { cacheStore, CacheState } from './CacheStore';
import { cacheKeys, CacheScope } from './cacheKeys';
import { buildEtagConfig, parseCacheUntil } from './etag';
import { SHOW_CACHE_TTLS } from './cachePolicies';

export interface CacheFetchOptions {
  allowStale?: boolean;
}

interface CacheFetchResult<T> {
  data: T | null;
  state: CacheState;
  fromCache: boolean;
  notModified?: boolean;
  revalidate?: () => Promise<CacheFetchResult<T>>;
}

export class ShowCacheService {
  private episodesInFlight = new Map<string, Promise<CacheFetchResult<any[]>>>();
  private trailersInFlight = new Map<string, Promise<CacheFetchResult<any[]>>>();

  // Reads cached episode list for a show.
  async getCachedEpisodes(scope: CacheScope, showId: number) {
    const key = cacheKeys.showEpisodes(scope, showId);
    return cacheStore.getEntry<any[]>(key);
  }

  // Reads cached trailer list for a show.
  async getCachedTrailers(scope: CacheScope, showId: number) {
    const key = cacheKeys.showTrailers(scope, showId);
    return cacheStore.getEntry<any[]>(key);
  }

  // Reports staleness for episode list.
  async isEpisodesStale(scope: CacheScope, showId: number): Promise<boolean> {
    const entry = await this.getCachedEpisodes(scope, showId);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for trailer list.
  async isTrailersStale(scope: CacheScope, showId: number): Promise<boolean> {
    const entry = await this.getCachedTrailers(scope, showId);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Fetches episodes with ETag support and caches the result.
  async fetchEpisodes(
    scope: CacheScope,
    showId: number,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<any[]>> {
    const key = cacheKeys.showEpisodes(scope, showId);
    const cached = await cacheStore.getEntry<any[]>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () => this.fetchEpisodes(scope, showId, true),
      };
    }

    if (this.episodesInFlight.has(key)) {
      return this.episodesInFlight.get(key)!;
    }

    const request = (async () => {
      try {
        const response = await getEpisodesForShow(showId);

        const etag = response.headers?.etag || '';
        const cacheUntil = parseCacheUntil(response);
        const ttlMs = cacheUntil ? Math.max(cacheUntil - Date.now(), 0) : SHOW_CACHE_TTLS.episodes;
        const entry = {
          data: response.data as any[],
          etag,
          timestamp: Date.now(),
          ttlMs,
          version: 1,
          ...(cacheUntil ? { cacheUntil } : {}),
        };

        await cacheStore.setIfNoOptimisticLock(key, entry);

        return { data: response.data as any[], state: 'fresh' as CacheState, fromCache: false };
      } catch (error) {
        if (cached) {
          return { data: cached.data, state: cachedState, fromCache: true };
        }
        throw error;
      } finally {
        this.episodesInFlight.delete(key);
      }
    })();

    this.episodesInFlight.set(key, request);
    return request;
  }

  // Fetches trailers with ETag support and caches the result.
  async fetchTrailers(
    scope: CacheScope,
    showId: number,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<any[]>> {
    const key = cacheKeys.showTrailers(scope, showId);
    const cached = await cacheStore.getEntry<any[]>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () => this.fetchTrailers(scope, showId, true),
      };
    }

    if (this.trailersInFlight.has(key)) {
      return this.trailersInFlight.get(key)!;
    }

    const request = (async () => {
      try {
        const response = await getTrailersForShow(showId);

        const etag = response.headers?.etag || '';
        const entry = {
          data: response.data as any[],
          etag,
          timestamp: Date.now(),
          ttlMs: SHOW_CACHE_TTLS.trailers,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return { data: response.data as any[], state: 'fresh' as CacheState, fromCache: false };
      } catch (error) {
        if (cached) {
          return { data: cached.data, state: cachedState, fromCache: true };
        }
        throw error;
      } finally {
        this.trailersInFlight.delete(key);
      }
    })();

    this.trailersInFlight.set(key, request);
    return request;
  }

  // Optimistically marks an episode as unlocked in the MMKV cache.
  // Uses setEntry (not setIfNoOptimisticLock) so the write always succeeds,
  // and preserves cacheUntil so future fetch responses are blocked until expiry.
  async optimisticMarkUnlocked(
    scope: CacheScope,
    showId: number,
    episodeId: number
  ): Promise<boolean> {
    const key = cacheKeys.showEpisodes(scope, showId);
    const cached = await cacheStore.getEntry<any[]>(key);
    if (!cached?.data) return false;

    const updated = cached.data.map((ep: any) =>
      ep.id === episodeId ? { ...ep, locked: false } : ep
    );

    await cacheStore.setEntry(key, { ...cached, data: updated });
    return true;
  }

  // Removes the cached episode list for a show.
  async invalidateEpisodes(scope: CacheScope, showId: number): Promise<void> {
    const key = cacheKeys.showEpisodes(scope, showId);
    await cacheStore.remove(key);
  }
}

export const showCacheService = new ShowCacheService();
