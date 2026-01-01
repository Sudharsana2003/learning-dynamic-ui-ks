import { useState, useEffect, useCallback } from 'react';
import {
  getWatchAgainSeries,
  getWatchAgainEpisodes,
  WatchAgainSeries,
  WatchAgainEpisode,
} from '../api/continueWatching';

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

  const fetchWatchAgainData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const genreIdParam = genreId ?? undefined;
      const [seriesResponse, episodesResponse] = await Promise.all([
        getWatchAgainSeries(6, genreIdParam),
        getWatchAgainEpisodes(6, genreIdParam),
      ]);

      setSeries(seriesResponse);
      setEpisodes(episodesResponse);
    } catch (err) {
      console.error('Error fetching watch again data:', err);
      setError('Failed to load watch again data');
      setSeries([]);
      setEpisodes([]);
    } finally {
      setLoading(false);
    }
  }, [genreId]);

  useEffect(() => {
    fetchWatchAgainData();
  }, [fetchWatchAgainData]);

  const refetch = () => {
    fetchWatchAgainData();
  };

  return {
    series,
    episodes,
    loading,
    error,
    refetch,
  };
};
