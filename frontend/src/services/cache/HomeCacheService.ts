/**
 * Purpose: Home screen cache orchestration (genres, sections, Continue Watching, Watch Again).
 * Handles ETag validation, TTL checks, and in-flight request de-duplication.
 */
import { continueWatchingAPI } from '../../api/continueWatching';
import { getGenres, getPaginatedHomeData } from '../../api/home';
import type {
  ContinueWatchingEpisode,
  ContinueWatchingSeries,
  WatchAgainEpisode,
  WatchAgainSeries,
} from '../../api/continueWatching';
import type { Genre, PaginatedHomeData } from '../../types/types';
import { cacheStore, CacheState } from './CacheStore';
import { cacheKeys, CacheScope } from './cacheKeys';
import { buildEtagConfig } from './etag';
import {
  HOME_CACHE_TTLS,
  HOME_CONTINUE_WATCHING_LIMIT,
  HOME_SECTION_PAGE_LIMIT,
  HOME_WATCH_AGAIN_LIMIT,
} from './cachePolicies';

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

interface HomeBundleResult {
  genres: CacheFetchResult<Genre[]> | null;
  homeData: CacheFetchResult<PaginatedHomeData>;
}

interface ContinueWatchingBundle {
  episodes: ContinueWatchingEpisode[];
  series: ContinueWatchingSeries[];
}

interface WatchAgainBundle {
  episodes: WatchAgainEpisode[];
  series: WatchAgainSeries[];
}

export class HomeCacheService {
  private continueWatchingInFlight = new Map<
    string,
    Promise<CacheFetchResult<ContinueWatchingBundle>>
  >();
  private watchAgainInFlight = new Map<string, Promise<CacheFetchResult<WatchAgainBundle>>>();

  // In-memory show metadata cache, populated automatically from CW/WA/home fetches.
  // Used by optimistic update methods so callers don't need to pass metadata.
  private showMetadataCache = new Map<number, { title: string; thumbnail?: string }>();

  // Last-used cache scope, captured from fetch calls. Used by optimistic methods
  // to create initial cache entries when none exist (e.g., first-time watch).
  private lastScope: CacheScope | null = null;

  /** Get cached show thumbnail (populated from home screen data). */
  getShowThumbnail(showId: number): string | undefined {
    return this.showMetadataCache.get(showId)?.thumbnail;
  }

  /** Cache show metadata for later use by optimistic updates. */
  cacheShowMetadata(showId: number, title: string, thumbnail?: string): void {
    if (title) {
      this.showMetadataCache.set(showId, { title, thumbnail });
    }
  }

  private populateShowMetadataFromSeries(
    series: Array<{ show_id: number; show_title: string; show_thumbnail?: string }>
  ): void {
    for (const s of series) {
      this.cacheShowMetadata(s.show_id, s.show_title, s.show_thumbnail);
    }
  }

  private populateShowMetadataFromHomeData(data: PaginatedHomeData): void {
    const sections = [data.latest_releases, data.coming_soon, data.you_might_like];
    for (const section of sections) {
      if (section?.items) {
        for (const show of section.items) {
          this.cacheShowMetadata(show.id, show.title, show.thumbnail);
        }
      }
    }
  }

  // Reads cached genres list.
  async getCachedGenres(scope: CacheScope) {
    const key = cacheKeys.homeGenres(scope);
    return cacheStore.getEntry<Genre[]>(key);
  }

  // Reads cached home bundle (sections) for a genre.
  async getCachedHomeData(scope: CacheScope, genreId: number | null | undefined) {
    const key = cacheKeys.homeBundle(scope, genreId, HOME_SECTION_PAGE_LIMIT);
    return cacheStore.getEntry<PaginatedHomeData>(key);
  }

  // Reads cached continue-watching bundle for a genre.
  async getCachedContinueWatching(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_CONTINUE_WATCHING_LIMIT,
    seriesLimit = HOME_CONTINUE_WATCHING_LIMIT
  ) {
    const key = cacheKeys.homeContinueWatching(scope, genreId, episodeLimit, seriesLimit);
    return cacheStore.getEntry<ContinueWatchingBundle>(key);
  }

  // Reads cached watch-again bundle for a genre.
  async getCachedWatchAgain(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_WATCH_AGAIN_LIMIT,
    seriesLimit = HOME_WATCH_AGAIN_LIMIT
  ) {
    const key = cacheKeys.homeWatchAgain(scope, genreId, episodeLimit, seriesLimit);
    return cacheStore.getEntry<WatchAgainBundle>(key);
  }

  // Reports staleness for genres list.
  async isGenresStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.homeGenres(scope);
    const entry = await cacheStore.getEntry<Genre[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for home sections for a genre.
  async isHomeDataStale(scope: CacheScope, genreId: number | null | undefined): Promise<boolean> {
    const key = cacheKeys.homeBundle(scope, genreId, HOME_SECTION_PAGE_LIMIT);
    const entry = await cacheStore.getEntry<PaginatedHomeData>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for Continue Watching.
  async isContinueWatchingStale(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_CONTINUE_WATCHING_LIMIT,
    seriesLimit = HOME_CONTINUE_WATCHING_LIMIT
  ): Promise<boolean> {
    const key = cacheKeys.homeContinueWatching(scope, genreId, episodeLimit, seriesLimit);
    const entry = await cacheStore.getEntry<ContinueWatchingBundle>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for Watch Again.
  async isWatchAgainStale(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_WATCH_AGAIN_LIMIT,
    seriesLimit = HOME_WATCH_AGAIN_LIMIT
  ): Promise<boolean> {
    const key = cacheKeys.homeWatchAgain(scope, genreId, episodeLimit, seriesLimit);
    const entry = await cacheStore.getEntry<WatchAgainBundle>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for the combined genres + home bundle.
  async isBundleStale(scope: CacheScope, genreId: number | null | undefined): Promise<boolean> {
    const [genresStale, homeStale] = await Promise.all([
      this.isGenresStale(scope),
      this.isHomeDataStale(scope, genreId),
    ]);
    return genresStale || homeStale;
  }

  // Fetches genres with ETag support and caches the result.
  async fetchGenres(
    scope: CacheScope,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<Genre[]>> {
    const key = cacheKeys.homeGenres(scope);
    const cached = await cacheStore.getEntry<Genre[]>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () => this.fetchGenres(scope, true),
      };
    }

    try {
      const response = await getGenres(buildEtagConfig(cached?.etag));

      if (response.status === 304 && cached) {
        await cacheStore.touch(key, HOME_CACHE_TTLS.genres);
        return { data: cached.data, state: 'fresh', fromCache: true, notModified: true };
      }

      const etag = response.headers?.etag || '';
      const entry = {
        data: response.data as Genre[],
        etag,
        timestamp: Date.now(),
        ttlMs: HOME_CACHE_TTLS.genres,
        version: 1,
      };

      await cacheStore.setEntry(key, entry);

      return { data: response.data as Genre[], state: 'fresh', fromCache: false };
    } catch (error) {
      if (cached) {
        return { data: cached.data, state: cachedState, fromCache: true };
      }
      throw error;
    }
  }

  // Fetches home sections for a genre with ETag support and caches the result.
  async fetchHomeData(
    scope: CacheScope,
    genreId: number | null | undefined,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<PaginatedHomeData>> {
    this.lastScope = scope;
    const key = cacheKeys.homeBundle(scope, genreId, HOME_SECTION_PAGE_LIMIT);
    const cached = await cacheStore.getEntry<PaginatedHomeData>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () => this.fetchHomeData(scope, genreId, true),
      };
    }

    try {
      const response = await getPaginatedHomeData(
        1,
        HOME_SECTION_PAGE_LIMIT,
        genreId ?? undefined,
        buildEtagConfig(cached?.etag)
      );

      if (response.status === 304 && cached) {
        await cacheStore.touch(key, HOME_CACHE_TTLS.homeBundle);
        return { data: cached.data, state: 'fresh', fromCache: true, notModified: true };
      }

      const etag = response.headers?.etag || '';
      const entry = {
        data: response.data as PaginatedHomeData,
        etag,
        timestamp: Date.now(),
        ttlMs: HOME_CACHE_TTLS.homeBundle,
        version: 1,
      };

      await cacheStore.setEntry(key, entry);

      // Populate show metadata cache from home sections
      this.populateShowMetadataFromHomeData(response.data as PaginatedHomeData);

      return { data: response.data as PaginatedHomeData, state: 'fresh', fromCache: false };
    } catch (error) {
      if (cached) {
        return { data: cached.data, state: cachedState, fromCache: true };
      }
      throw error;
    }
  }

  // Fetches Continue Watching (episodes + series) and caches the bundle.
  async fetchContinueWatching(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_CONTINUE_WATCHING_LIMIT,
    seriesLimit = HOME_CONTINUE_WATCHING_LIMIT,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<ContinueWatchingBundle>> {
    this.lastScope = scope;
    const key = cacheKeys.homeContinueWatching(scope, genreId, episodeLimit, seriesLimit);
    const cached = await cacheStore.getEntry<ContinueWatchingBundle>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () =>
          this.fetchContinueWatching(scope, genreId, episodeLimit, seriesLimit, true),
      };
    }

    if (this.continueWatchingInFlight.has(key)) {
      return this.continueWatchingInFlight.get(key)!;
    }

    const request = (async () => {
      try {
        const genreParam = genreId ?? undefined;
        const [episodes, series] = await Promise.all([
          continueWatchingAPI.getContinueWatchingEpisodes(episodeLimit, genreParam),
          continueWatchingAPI.getContinueWatchingSeries(seriesLimit, genreParam),
        ]);

        const entry = {
          data: { episodes, series },
          timestamp: Date.now(),
          ttlMs: HOME_CACHE_TTLS.continueWatching,
          version: 1,
        };

        await cacheStore.setIfNoOptimisticLock(key, entry);

        // Populate show metadata cache from CW series
        this.populateShowMetadataFromSeries(series);

        return { data: entry.data, state: 'fresh' as CacheState, fromCache: false };
      } catch (error) {
        if (cached) {
          return { data: cached.data, state: cachedState, fromCache: true };
        }
        throw error;
      } finally {
        this.continueWatchingInFlight.delete(key);
      }
    })();

    this.continueWatchingInFlight.set(key, request);
    return request;
  }

  // Fetches Watch Again (episodes + series) and caches the bundle.
  async fetchWatchAgain(
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit = HOME_WATCH_AGAIN_LIMIT,
    seriesLimit = HOME_WATCH_AGAIN_LIMIT,
    forceRefresh = false,
    options?: CacheFetchOptions
  ): Promise<CacheFetchResult<WatchAgainBundle>> {
    this.lastScope = scope;
    const key = cacheKeys.homeWatchAgain(scope, genreId, episodeLimit, seriesLimit);
    const cached = await cacheStore.getEntry<WatchAgainBundle>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
    }

    if (!forceRefresh && options?.allowStale && cachedState === 'stale' && cached) {
      return {
        data: cached.data,
        state: 'stale',
        fromCache: true,
        revalidate: () => this.fetchWatchAgain(scope, genreId, episodeLimit, seriesLimit, true),
      };
    }

    if (this.watchAgainInFlight.has(key)) {
      return this.watchAgainInFlight.get(key)!;
    }

    const request = (async () => {
      try {
        const genreParam = genreId ?? undefined;
        const [series, episodes] = await Promise.all([
          continueWatchingAPI.getWatchAgainSeries(seriesLimit, genreParam),
          continueWatchingAPI.getWatchAgainEpisodes(episodeLimit, genreParam),
        ]);

        const entry = {
          data: { episodes, series },
          timestamp: Date.now(),
          ttlMs: HOME_CACHE_TTLS.watchAgain,
          version: 1,
        };

        await cacheStore.setIfNoOptimisticLock(key, entry);

        // Populate show metadata cache from WA series
        this.populateShowMetadataFromSeries(series);

        return { data: entry.data, state: 'fresh' as CacheState, fromCache: false };
      } catch (error) {
        if (cached) {
          return { data: cached.data, state: cachedState, fromCache: true };
        }
        throw error;
      } finally {
        this.watchAgainInFlight.delete(key);
      }
    })();

    this.watchAgainInFlight.set(key, request);
    return request;
  }

  // Convenience helper to fetch Continue Watching + Watch Again together.
  async fetchHomeExtras(
    scope: CacheScope,
    genreId: number | null | undefined,
    forceRefresh = false,
    continueWatchingLimit = HOME_CONTINUE_WATCHING_LIMIT,
    watchAgainLimit = HOME_WATCH_AGAIN_LIMIT,
    options?: CacheFetchOptions
  ): Promise<{
    continueWatching: CacheFetchResult<ContinueWatchingBundle>;
    watchAgain: CacheFetchResult<WatchAgainBundle>;
  }> {
    const [continueWatching, watchAgain] = await Promise.all([
      this.fetchContinueWatching(
        scope,
        genreId,
        continueWatchingLimit,
        continueWatchingLimit,
        forceRefresh,
        options
      ),
      this.fetchWatchAgain(scope, genreId, watchAgainLimit, watchAgainLimit, forceRefresh, options),
    ]);

    return { continueWatching, watchAgain };
  }

  // Fetches combined bundle (optional genres + home sections) in parallel.
  async fetchBundle(
    scope: CacheScope,
    genreId: number | null | undefined,
    forceRefresh = false,
    includeGenres = true,
    options?: CacheFetchOptions
  ): Promise<HomeBundleResult> {
    const [genresResult, homeResult] = await Promise.all([
      includeGenres ? this.fetchGenres(scope, forceRefresh, options) : Promise.resolve(null),
      this.fetchHomeData(scope, genreId, forceRefresh, options),
    ]);

    return {
      genres: genresResult,
      homeData: homeResult,
    };
  }

  /**
   * Optimistically updates the cached Continue Watching series data when the user
   * transitions to a new episode. Marks the cache as stale so the next focus-based
   * refresh will re-read (showing optimistic data immediately) then fetch from backend.
   */
  async optimisticUpdateNextEpisode(
    showId: number,
    nextEpisode: {
      episode_id: number;
      episode_number: number;
      episode_title: string;
      season_number?: number;
    }
  ): Promise<void> {
    try {
      const allKeys = cacheStore.getAllKeys();
      const cwKeys = allKeys.filter((k) => k.includes(':continue-watching:'));

      let foundInAnyEntry = false;

      for (const key of cwKeys) {
        const entry = await cacheStore.getEntry<ContinueWatchingBundle>(key);
        if (!entry?.data?.series) continue;

        const seriesIndex = entry.data.series.findIndex((s) => s.show_id === showId);

        if (seriesIndex !== -1) {
          foundInAnyEntry = true;
          const updatedSeries = [...entry.data.series];
          updatedSeries[seriesIndex] = {
            ...updatedSeries[seriesIndex],
            next_episode: nextEpisode,
          };

          await cacheStore.setEntry(key, {
            ...entry,
            data: { ...entry.data, series: updatedSeries },
            timestamp: Date.now(),
          });
        }
      }

      // Show not found in any CW cache entry — insert using cached show metadata
      if (!foundInAnyEntry) {
        const cached = this.showMetadataCache.get(showId);
        const newSeries: ContinueWatchingSeries = {
          show_id: showId,
          show_title: cached?.title || '',
          show_thumbnail: cached?.thumbnail,
          next_episode: nextEpisode,
        };

        if (cwKeys.length > 0) {
          // Insert into existing cache entries
          for (const key of cwKeys) {
            const entry = await cacheStore.getEntry<ContinueWatchingBundle>(key);
            if (!entry?.data?.series) continue;

            await cacheStore.setEntry(key, {
              ...entry,
              data: { ...entry.data, series: [newSeries, ...entry.data.series] },
              timestamp: Date.now(),
            });
          }
        } else if (this.lastScope) {
          // No CW cache entries exist yet — create the initial one (genre=null for "all")
          const now = Date.now();
          const key = cacheKeys.homeContinueWatching(
            this.lastScope,
            null,
            HOME_CONTINUE_WATCHING_LIMIT,
            HOME_CONTINUE_WATCHING_LIMIT
          );
          await cacheStore.setEntry(key, {
            data: { episodes: [], series: [newSeries] },
            timestamp: now,
            ttlMs: HOME_CACHE_TTLS.continueWatching,
            version: 1,
            cacheUntil: now + HOME_CACHE_TTLS.continueWatching,
          });
        }
      }
    } catch (error) {
      // Best-effort — don't break the app if optimistic update fails
      console.warn('[HomeCacheService] optimisticUpdateNextEpisode failed:', error);
    }
  }

  /**
   * Optimistically updates the cached Watch Again series data when the user
   * reaches the last episode. Inserts a new entry if the show isn't already present.
   */
  async optimisticUpdateWatchAgain(
    showId: number,
    firstEpisode: {
      episode_id: number;
      episode_number: number;
      episode_title: string;
      season_number?: number;
    },
    totalEpisodes: number
  ): Promise<void> {
    try {
      const allKeys = cacheStore.getAllKeys();
      const waKeys = allKeys.filter((k) => k.includes(':watch-again:'));

      let foundInAnyEntry = false;

      for (const key of waKeys) {
        const entry = await cacheStore.getEntry<WatchAgainBundle>(key);
        if (!entry?.data?.series) continue;

        const seriesIndex = entry.data.series.findIndex((s) => s.show_id === showId);

        if (seriesIndex !== -1) {
          foundInAnyEntry = true;
          const updatedSeries = [...entry.data.series];
          updatedSeries[seriesIndex] = {
            ...updatedSeries[seriesIndex],
            first_episode: firstEpisode,
            total_episodes: totalEpisodes,
          };

          await cacheStore.setEntry(key, {
            ...entry,
            data: { ...entry.data, series: updatedSeries },
            timestamp: Date.now(),
          });
        }
      }

      // Show not found in any WA cache entry — insert using cached show metadata
      if (!foundInAnyEntry) {
        const cached = this.showMetadataCache.get(showId);
        const newSeries: WatchAgainSeries = {
          show_id: showId,
          show_title: cached?.title || '',
          show_thumbnail: cached?.thumbnail,
          first_episode: firstEpisode,
          total_episodes: totalEpisodes,
          completion_status: 'completed',
        };

        if (waKeys.length > 0) {
          // Insert into existing cache entries
          for (const key of waKeys) {
            const entry = await cacheStore.getEntry<WatchAgainBundle>(key);
            if (!entry?.data?.series) continue;

            await cacheStore.setEntry(key, {
              ...entry,
              data: { ...entry.data, series: [newSeries, ...entry.data.series] },
              timestamp: Date.now(),
            });
          }
        } else if (this.lastScope) {
          // No WA cache entries exist yet — create the initial one (genre=null for "all")
          const now = Date.now();
          const key = cacheKeys.homeWatchAgain(
            this.lastScope,
            null,
            HOME_WATCH_AGAIN_LIMIT,
            HOME_WATCH_AGAIN_LIMIT
          );
          await cacheStore.setEntry(key, {
            data: { episodes: [], series: [newSeries] },
            timestamp: now,
            ttlMs: HOME_CACHE_TTLS.watchAgain,
            version: 1,
            cacheUntil: now + HOME_CACHE_TTLS.watchAgain,
          });
        }
      }
    } catch (error) {
      // Best-effort — don't break the app if optimistic update fails
      console.warn('[HomeCacheService] optimisticUpdateWatchAgain failed:', error);
    }
  }

  // Persists updated home data (e.g., pagination merges) to cache.
  async setHomeData(
    scope: CacheScope,
    genreId: number | null | undefined,
    data: PaginatedHomeData
  ) {
    const key = cacheKeys.homeBundle(scope, genreId, HOME_SECTION_PAGE_LIMIT);
    const cached = await cacheStore.getEntry<PaginatedHomeData>(key);
    const entry = {
      data,
      etag: cached?.etag || '',
      timestamp: Date.now(),
      ttlMs: HOME_CACHE_TTLS.homeBundle,
      version: cached?.version ?? 1,
    };

    await cacheStore.setEntry(key, entry);
  }
}

export const homeCacheService = new HomeCacheService();
export { HOME_SECTION_PAGE_LIMIT, HOME_CONTINUE_WATCHING_LIMIT, HOME_WATCH_AGAIN_LIMIT };
