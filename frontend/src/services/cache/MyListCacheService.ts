import {
  getFollowingShows,
  getReservedShows,
  getWatchHistory,
  getComingSoonShows,
} from '../../api/mylist';
import type { FollowingShow, ReservationItem, HistoryItem, TrendingShow } from '../../types/myList';
import { cacheStore, CacheState } from './CacheStore';
import { cacheKeys, CacheScope } from './cacheKeys';
import { buildEtagConfig, parseCacheUntil } from './etag';
import { MYLIST_CACHE_TTLS } from './cachePolicies';

export interface CacheFetchOptions {
  allowStale?: boolean;
}

interface CacheFetchResult<T> {
  data: T | null;
  state: CacheState;
  fromCache: boolean;
  notModified?: boolean;
  trending?: TrendingShow[];
  revalidate?: () => Promise<CacheFetchResult<T>>;
}

interface WatchHistoryResponse {
  results: HistoryItem[];
  page: number;
  has_next: boolean;
}

export class MyListCacheService {
  private followingInFlight = new Map<string, Promise<CacheFetchResult<FollowingShow[]>>>();
  private reservedInFlight = new Map<string, Promise<CacheFetchResult<ReservationItem[]>>>();
  private historyInFlight = new Map<string, Promise<CacheFetchResult<WatchHistoryResponse>>>();
  private comingSoonInFlight = new Map<string, Promise<CacheFetchResult<TrendingShow[]>>>();

  // Reads cached following shows list
  async getCachedFollowing(scope: CacheScope) {
    const key = cacheKeys.myListFollowing(scope);
    return cacheStore.getEntry<FollowingShow[]>(key);
  }

  // Reads cached reserved shows list
  async getCachedReserved(scope: CacheScope) {
    const key = cacheKeys.myListReserved(scope);
    return cacheStore.getEntry<ReservationItem[]>(key);
  }

  // Reads cached watch history for a specific page
  async getCachedHistory(scope: CacheScope, page: number) {
    const key = cacheKeys.myListHistory(scope, page);
    return cacheStore.getEntry<WatchHistoryResponse>(key);
  }

  // Reads cached coming soon shows
  async getCachedComingSoon(scope: CacheScope) {
    const key = cacheKeys.myListComingSoon(scope);
    return cacheStore.getEntry<TrendingShow[]>(key);
  }

  // Reports staleness for following shows
  async isFollowingStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.myListFollowing(scope);
    const entry = await cacheStore.getEntry<FollowingShow[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for reserved shows
  async isReservedStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.myListReserved(scope);
    const entry = await cacheStore.getEntry<ReservationItem[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for watch history
  async isHistoryStale(scope: CacheScope, page: number): Promise<boolean> {
    const key = cacheKeys.myListHistory(scope, page);
    const entry = await cacheStore.getEntry<WatchHistoryResponse>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for coming soon shows
  async isComingSoonStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.myListComingSoon(scope);
    const entry = await cacheStore.getEntry<TrendingShow[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Fetches following shows with ETag support and caches the result
  async fetchFollowing(
    scope: CacheScope,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<FollowingShow[]>> {
    const key = cacheKeys.myListFollowing(scope);

    // SWR: return stale data immediately before hitting network
    if (!forceRefresh && options?.allowStale) {
      const cached = await cacheStore.getEntry<FollowingShow[]>(key);
      const cachedState = cacheStore.getState(cached);
      if (cachedState === 'stale' && cached) {
        return {
          data: cached.data,
          state: 'stale',
          fromCache: true,
          revalidate: () => this.fetchFollowing(scope, true),
        };
      }
    }

    // De-duplicate in-flight requests
    if (this.followingInFlight.has(key)) {
      return this.followingInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<FollowingShow[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getFollowingShows(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, MYLIST_CACHE_TTLS.following);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const cacheUntil = parseCacheUntil(response);
        const now = Date.now();
        const ttlMs = cacheUntil ? cacheUntil - now : MYLIST_CACHE_TTLS.following;
        const followingData = Array.isArray(response.data?.following)
          ? response.data.following
          : Array.isArray(response.data)
            ? response.data
            : [];

        const trendingData = Array.isArray(response.data?.trending)
          ? (response.data.trending as TrendingShow[])
          : [];

        const entry = {
          data: followingData as FollowingShow[],
          etag,
          timestamp: now,
          ttlMs,
          version: 1,
          cacheUntil: cacheUntil ?? undefined,
        };

        await cacheStore.setIfNoOptimisticLock(key, entry);

        return {
          data: followingData as FollowingShow[],
          state: 'fresh' as CacheState,
          fromCache: false,
          trending: trendingData,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<FollowingShow[]>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.followingInFlight.delete(key);
      }
    })();

    this.followingInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Fetches reserved shows with ETag support and caches the result
  async fetchReserved(
    scope: CacheScope,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<ReservationItem[]>> {
    const key = cacheKeys.myListReserved(scope);

    // SWR: return stale data immediately before hitting network
    if (!forceRefresh && options?.allowStale) {
      const cached = await cacheStore.getEntry<ReservationItem[]>(key);
      const cachedState = cacheStore.getState(cached);
      if (cachedState === 'stale' && cached) {
        return {
          data: cached.data,
          state: 'stale',
          fromCache: true,
          revalidate: () => this.fetchReserved(scope, true),
        };
      }
    }

    // De-duplicate in-flight requests
    if (this.reservedInFlight.has(key)) {
      return this.reservedInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<ReservationItem[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getReservedShows(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, MYLIST_CACHE_TTLS.reserved);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const cacheUntil = parseCacheUntil(response);
        const now = Date.now();
        const ttlMs = cacheUntil ? cacheUntil - now : MYLIST_CACHE_TTLS.reserved;
        const entry = {
          data: response.data as ReservationItem[],
          etag,
          timestamp: now,
          ttlMs,
          version: 1,
          cacheUntil: cacheUntil ?? undefined,
        };

        await cacheStore.setIfNoOptimisticLock(key, entry);

        return {
          data: response.data as ReservationItem[],
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<ReservationItem[]>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.reservedInFlight.delete(key);
      }
    })();

    this.reservedInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Fetches watch history with ETag support and caches the result
  async fetchHistory(
    scope: CacheScope,
    page: number = 1,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<WatchHistoryResponse>> {
    const key = cacheKeys.myListHistory(scope, page);

    // SWR: return stale data immediately before hitting network
    if (!forceRefresh && options?.allowStale) {
      const cached = await cacheStore.getEntry<WatchHistoryResponse>(key);
      const cachedState = cacheStore.getState(cached);
      if (cachedState === 'stale' && cached) {
        return {
          data: cached.data,
          state: 'stale',
          fromCache: true,
          revalidate: () => this.fetchHistory(scope, page, true),
        };
      }
    }

    // De-duplicate in-flight requests
    if (this.historyInFlight.has(key)) {
      return this.historyInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<WatchHistoryResponse>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getWatchHistory(page, buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, MYLIST_CACHE_TTLS.history);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const historyData: WatchHistoryResponse = {
          results: response.data.history || [],
          page: response.data.pagination?.current_page || page,
          has_next: response.data.pagination?.has_next || false,
        };

        const entry = {
          data: historyData,
          etag,
          timestamp: Date.now(),
          ttlMs: MYLIST_CACHE_TTLS.history,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return { data: historyData, state: 'fresh' as CacheState, fromCache: false };
      } catch (error) {
        const cached = await cacheStore.getEntry<WatchHistoryResponse>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.historyInFlight.delete(key);
      }
    })();

    this.historyInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Fetches coming soon shows with ETag support and caches the result
  async fetchComingSoon(
    scope: CacheScope,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<TrendingShow[]>> {
    const key = cacheKeys.myListComingSoon(scope);

    // SWR: return stale data immediately before hitting network
    if (!forceRefresh && options?.allowStale) {
      const cached = await cacheStore.getEntry<TrendingShow[]>(key);
      const cachedState = cacheStore.getState(cached);
      if (cachedState === 'stale' && cached) {
        return {
          data: cached.data,
          state: 'stale',
          fromCache: true,
          revalidate: () => this.fetchComingSoon(scope, true),
        };
      }
    }

    // De-duplicate in-flight requests
    if (this.comingSoonInFlight.has(key)) {
      return this.comingSoonInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<TrendingShow[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getComingSoonShows(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, MYLIST_CACHE_TTLS.comingSoon);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const comingSoonData = Array.isArray(response.data?.items)
          ? response.data.items
          : Array.isArray(response.data)
            ? response.data
            : [];

        const entry = {
          data: comingSoonData as TrendingShow[],
          etag,
          timestamp: Date.now(),
          ttlMs: MYLIST_CACHE_TTLS.comingSoon,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return {
          data: comingSoonData as TrendingShow[],
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<TrendingShow[]>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.comingSoonInFlight.delete(key);
      }
    })();

    this.comingSoonInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Invalidate following cache (call after bookmark/unbookmark operations)
  async invalidateFollowing(scope: CacheScope): Promise<void> {
    const key = cacheKeys.myListFollowing(scope);
    await cacheStore.remove(key);
  }

  // Invalidate reserved cache (call after reserve/unreserve operations)
  async invalidateReserved(scope: CacheScope): Promise<void> {
    const reservedKey = cacheKeys.myListReserved(scope);
    const comingSoonKey = cacheKeys.myListComingSoon(scope);
    await Promise.all([cacheStore.remove(reservedKey), cacheStore.remove(comingSoonKey)]);
  }

  /**
   * Optimistically add a show to the following MMKV cache.
   * Appends to the cached array so next screen read sees the update immediately.
   */
  async optimisticAddFollowing(
    scope: CacheScope,
    show: {
      id: number;
      title?: string;
      description?: string | null;
      thumbnail?: string | null;
      genre?: { name?: string } | null;
      episode_count?: number;
    }
  ): Promise<void> {
    const key = cacheKeys.myListFollowing(scope);
    const cached = await cacheStore.getEntry<FollowingShow[]>(key);
    if (!cached) return; // No cache to update; next fetch will get fresh data

    // Avoid duplicates
    if (cached.data.some((item) => (item.show?.id ?? item.id) === show.id)) return;

    const newItem: FollowingShow = {
      id: show.id,
      show: {
        id: show.id,
        title: show.title ?? '',
        description: show.description,
        thumbnail: show.thumbnail,
        genre: show.genre,
        episode_count: show.episode_count,
      },
      created_at: new Date().toISOString(),
    };

    const now = Date.now();
    await cacheStore.setEntry(key, {
      ...cached,
      data: [newItem, ...cached.data],
      timestamp: now,
    });
  }

  /**
   * Optimistically remove a show from the following MMKV cache.
   */
  async optimisticRemoveFollowing(scope: CacheScope, showId: number): Promise<void> {
    const key = cacheKeys.myListFollowing(scope);
    const cached = await cacheStore.getEntry<FollowingShow[]>(key);
    if (!cached) return;

    const now = Date.now();
    await cacheStore.setEntry(key, {
      ...cached,
      data: cached.data.filter((item) => (item.show?.id ?? item.id) !== showId),
      timestamp: now,
    });
  }

  /**
   * Optimistically add a show to the reserved MMKV cache.
   */
  async optimisticAddReserved(
    scope: CacheScope,
    show: {
      id: number;
      title?: string;
      description?: string | null;
      thumbnail?: string | null;
      genre?: { id?: number; name?: string } | null;
      is_coming_soon?: boolean;
      reserved_count?: number;
      episode_count?: number;
    }
  ): Promise<void> {
    const key = cacheKeys.myListReserved(scope);
    const cached = await cacheStore.getEntry<ReservationItem[]>(key);
    if (!cached) return;

    if (cached.data.some((item) => item.show.id === show.id)) return;

    const newItem: ReservationItem = {
      id: show.id, // placeholder; backend assigns real ID
      show: {
        id: show.id,
        title: show.title ?? '',
        description: show.description,
        thumbnail: show.thumbnail,
        genre: show.genre,
        is_coming_soon: show.is_coming_soon,
        reserved_count: show.reserved_count,
        episode_count: show.episode_count,
      },
      created_at: new Date().toISOString(),
    };

    const now = Date.now();
    await cacheStore.setEntry(key, {
      ...cached,
      data: [newItem, ...cached.data],
      timestamp: now,
    });
  }

  /**
   * Optimistically remove a show from the reserved MMKV cache.
   */
  async optimisticRemoveReserved(scope: CacheScope, showId: number): Promise<void> {
    const key = cacheKeys.myListReserved(scope);
    const cached = await cacheStore.getEntry<ReservationItem[]>(key);
    if (!cached) return;

    const now = Date.now();
    await cacheStore.setEntry(key, {
      ...cached,
      data: cached.data.filter((item) => item.show.id !== showId),
      timestamp: now,
    });

    // Also invalidate coming soon cache (can't easily predict the update)
    const comingSoonKey = cacheKeys.myListComingSoon(scope);
    await cacheStore.remove(comingSoonKey);
  }

  // Invalidate history cache (call after deleting history)
  async invalidateHistory(scope: CacheScope, page?: number): Promise<void> {
    if (page !== undefined) {
      const key = cacheKeys.myListHistory(scope, page);
      await cacheStore.remove(key);
    } else {
      // Clear all history pages - note: this is a simplified approach
      // In production, you might want to track which pages are cached
      for (let i = 1; i <= 10; i++) {
        const key = cacheKeys.myListHistory(scope, i);
        await cacheStore.remove(key);
      }
    }
  }
}

export const myListCacheService = new MyListCacheService();
