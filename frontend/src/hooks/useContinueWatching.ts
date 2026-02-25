/**
 * Continue Watching Hook
 *
 * Manages state and data fetching for continue watching functionality.
 * Provides automatic refresh and error handling for resume data.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { ContinueWatchingEpisode, ContinueWatchingSeries } from '../api/continueWatching';
import { useCacheScope } from './useCacheScope';
import { useCacheRefreshEvents } from './useCacheRefreshEvents';
import {
  homeCacheService,
  HOME_CONTINUE_WATCHING_LIMIT,
  DEFAULT_FOREGROUND_POLICY,
} from '../services/cache';

interface UseContinueWatchingResult {
  episodes: ContinueWatchingEpisode[];
  series: ContinueWatchingSeries[];
  isLoading: boolean;
  error: string | null;
  refreshContinueWatching: (forceRefresh?: boolean) => Promise<void>;
  clearError: () => void;
}

export const useContinueWatching = (
  limit = HOME_CONTINUE_WATCHING_LIMIT,
  seriesLimit = HOME_CONTINUE_WATCHING_LIMIT,
  autoRefresh = true,
  genreId?: number | null,
  isScreenFocused = true
): UseContinueWatchingResult => {
  const [episodes, setEpisodes] = useState<ContinueWatchingEpisode[]>([]);
  const [series, setSeries] = useState<ContinueWatchingSeries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const cacheScope = useCacheScope();

  const refreshContinueWatching = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);

        const cached = await homeCacheService.getCachedContinueWatching(
          cacheScope,
          genreId ?? null,
          limit,
          seriesLimit
        );

        if (cached?.data) {
          setEpisodes(cached.data.episodes || []);
          setSeries(cached.data.series || []);
        }

        const isStale = await homeCacheService.isContinueWatchingStale(
          cacheScope,
          genreId ?? null,
          limit,
          seriesLimit
        );

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        if (!cached?.data) {
          setIsLoading(true);
        }

        const result = await homeCacheService.fetchContinueWatching(
          cacheScope,
          genreId ?? null,
          limit,
          seriesLimit,
          forceRefresh
        );

        if (result.data) {
          setEpisodes(result.data.episodes || []);
          setSeries(result.data.series || []);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load continue watching data');
        console.error('Error fetching continue watching data:', err);
      } finally {
        setIsLoading(false);
        inFlight.current = false;
      }
    },
    [cacheScope, genreId, limit, seriesLimit]
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Initial load
  useEffect(() => {
    refreshContinueWatching();
  }, [refreshContinueWatching]);

  // Re-read from MMKV cache on every focus event.
  // This picks up optimistic updates (e.g. episode transitions in VideoFeedScreen)
  // without triggering a backend fetch. Lightweight — just a synchronous MMKV read.
  const prevFocusedRef = useRef(isScreenFocused);
  useEffect(() => {
    const wasFocused = prevFocusedRef.current;
    prevFocusedRef.current = isScreenFocused;

    // Only re-read when focus is regained (false → true)
    if (!isScreenFocused || wasFocused) return;

    (async () => {
      const cached = await homeCacheService.getCachedContinueWatching(
        cacheScope,
        genreId ?? null,
        limit,
        seriesLimit
      );
      if (cached?.data) {
        setEpisodes(cached.data.episodes || []);
        setSeries(cached.data.series || []);
      }
    })();
  }, [isScreenFocused, cacheScope, genreId, limit, seriesLimit]);

  // Auto-refresh on focus/foreground with staleness check (replaces blind 60s polling)
  useCacheRefreshEvents({
    isFocused: isScreenFocused,
    isEnabled: autoRefresh,
    policy: DEFAULT_FOREGROUND_POLICY,
    isStale: () =>
      homeCacheService.isContinueWatchingStale(cacheScope, genreId ?? null, limit, seriesLimit),
    onRefresh: () => refreshContinueWatching(true),
  });

  return {
    episodes,
    series,
    isLoading,
    error,
    refreshContinueWatching,
    clearError,
  };
};
