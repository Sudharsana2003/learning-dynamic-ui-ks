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

interface CacheFetchResult<T> {
  data: T | null;
  state: CacheState;
  fromCache: boolean;
  notModified?: boolean;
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
  async fetchGenres(scope: CacheScope, forceRefresh = false): Promise<CacheFetchResult<Genre[]>> {
    const key = cacheKeys.homeGenres(scope);
    const cached = await cacheStore.getEntry<Genre[]>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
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
    forceRefresh = false
  ): Promise<CacheFetchResult<PaginatedHomeData>> {
    const key = cacheKeys.homeBundle(scope, genreId, HOME_SECTION_PAGE_LIMIT);
    const cached = await cacheStore.getEntry<PaginatedHomeData>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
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
    forceRefresh = false
  ): Promise<CacheFetchResult<ContinueWatchingBundle>> {
    const key = cacheKeys.homeContinueWatching(scope, genreId, episodeLimit, seriesLimit);
    const cached = await cacheStore.getEntry<ContinueWatchingBundle>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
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

        await cacheStore.setEntry(key, entry);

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
    forceRefresh = false
  ): Promise<CacheFetchResult<WatchAgainBundle>> {
    const key = cacheKeys.homeWatchAgain(scope, genreId, episodeLimit, seriesLimit);
    const cached = await cacheStore.getEntry<WatchAgainBundle>(key);
    const cachedState = cacheStore.getState(cached);

    if (!forceRefresh && cachedState === 'fresh' && cached) {
      return { data: cached.data, state: cachedState, fromCache: true };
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

        await cacheStore.setEntry(key, entry);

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
    watchAgainLimit = HOME_WATCH_AGAIN_LIMIT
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
        forceRefresh
      ),
      this.fetchWatchAgain(scope, genreId, watchAgainLimit, watchAgainLimit, forceRefresh),
    ]);

    return { continueWatching, watchAgain };
  }

  // Fetches combined bundle (optional genres + home sections) in parallel.
  async fetchBundle(
    scope: CacheScope,
    genreId: number | null | undefined,
    forceRefresh = false,
    includeGenres = true
  ): Promise<HomeBundleResult> {
    const [genresResult, homeResult] = await Promise.all([
      includeGenres ? this.fetchGenres(scope, forceRefresh) : Promise.resolve(null),
      this.fetchHomeData(scope, genreId, forceRefresh),
    ]);

    return {
      genres: genresResult,
      homeData: homeResult,
    };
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
