/**
 * Continue Watching Hook
 *
 * Manages state and data fetching for continue watching functionality.
 * Provides automatic refresh and error handling for resume data.
 */

import { useState, useEffect, useCallback } from 'react';
import { AppState } from 'react-native';
import {
  continueWatchingAPI,
  ContinueWatchingEpisode,
  ContinueWatchingSeries,
} from '../api/continueWatching';

interface UseContinueWatchingResult {
  episodes: ContinueWatchingEpisode[];
  series: ContinueWatchingSeries[];
  isLoading: boolean;
  error: string | null;
  refreshContinueWatching: () => Promise<void>;
  clearError: () => void;
}

export const useContinueWatching = (
  limit = 10,
  seriesLimit = 6,
  autoRefresh = true,
  genreId?: number | null,
  isScreenFocused = true
): UseContinueWatchingResult => {
  const [episodes, setEpisodes] = useState<ContinueWatchingEpisode[]>([]);
  const [series, setSeries] = useState<ContinueWatchingSeries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshContinueWatching = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Fetch both episodes and series data in parallel
      const genreIdParam = genreId ?? undefined;
      const [episodesData, seriesData] = await Promise.all([
        continueWatchingAPI.getContinueWatchingEpisodes(limit, genreIdParam),
        continueWatchingAPI.getContinueWatchingSeries(seriesLimit, genreIdParam),
      ]);

      setEpisodes(episodesData || []);
      setSeries(seriesData || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load continue watching data');
      console.error('Error fetching continue watching data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [limit, seriesLimit, genreId]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Initial load
  useEffect(() => {
    refreshContinueWatching();
  }, []);

  // Auto-refresh when app comes to foreground (if enabled and screen is focused)
  useEffect(() => {
    if (!autoRefresh || !isScreenFocused) return;

    const handleContinueWatchingRefresh = (nextAppState: string) => {
      if (nextAppState === 'active' && isScreenFocused) {
        refreshContinueWatching();
      }
    };

    // Use React Native's AppState for proper mobile app state management
    const subscription = AppState.addEventListener('change', handleContinueWatchingRefresh);

    // Also refresh periodically when app is active and screen is focused
    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && isScreenFocused) {
        refreshContinueWatching();
      }
    }, 60000); // Refresh every minute when active

    return () => {
      subscription?.remove();
      clearInterval(interval);
    };
  }, [autoRefresh, refreshContinueWatching, isScreenFocused]);

  return {
    episodes,
    series,
    isLoading,
    error,
    refreshContinueWatching,
    clearError,
  };
};
