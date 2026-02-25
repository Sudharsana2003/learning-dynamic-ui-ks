import { useState, useEffect, useCallback, useRef } from 'react';
import { WatchAgainSeries, WatchAgainEpisode } from '../api/continueWatching';
import { useCacheScope } from './useCacheScope';
import { homeCacheService, HOME_WATCH_AGAIN_LIMIT } from '../services/cache';

interface UseWatchAgainReturn {
  series: WatchAgainSeries[];
  episodes: WatchAgainEpisode[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export const useWatchAgain = (genreId?: number | null): UseWatchAgainReturn => {
  const [series, setSeries] = useState<WatchAgainSeries[]>([]);
  const [episodes, setEpisodes] = useState<WatchAgainEpisode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const cacheScope = useCacheScope();

  const fetchWatchAgainData = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);

        const cached = await homeCacheService.getCachedWatchAgain(
          cacheScope,
          genreId ?? null,
          HOME_WATCH_AGAIN_LIMIT,
          HOME_WATCH_AGAIN_LIMIT
        );

        if (cached?.data) {
          setSeries(cached.data.series || []);
          setEpisodes(cached.data.episodes || []);
        }

        const isStale = await homeCacheService.isWatchAgainStale(
          cacheScope,
          genreId ?? null,
          HOME_WATCH_AGAIN_LIMIT,
          HOME_WATCH_AGAIN_LIMIT
        );

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        if (!cached?.data) {
          setLoading(true);
        }

        const result = await homeCacheService.fetchWatchAgain(
          cacheScope,
          genreId ?? null,
          HOME_WATCH_AGAIN_LIMIT,
          HOME_WATCH_AGAIN_LIMIT,
          forceRefresh
        );

        if (result.data) {
          setSeries(result.data.series || []);
          setEpisodes(result.data.episodes || []);
        }
      } catch (err) {
        console.error('Error fetching watch again data:', err);
        setError('Failed to load watch again data');
        setSeries([]);
        setEpisodes([]);
      } finally {
        setLoading(false);
        inFlight.current = false;
      }
    },
    [cacheScope, genreId]
  );

  useEffect(() => {
    fetchWatchAgainData();
  }, [fetchWatchAgainData]);

  const refetch = () => {
    fetchWatchAgainData(true);
  };

  return {
    series,
    episodes,
    loading,
    error,
    refetch,
  };
};
