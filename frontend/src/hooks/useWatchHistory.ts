import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import type { HistoryItem } from '../types/myList';
import { useCacheScope } from './useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';

interface UseWatchHistoryResult {
  history: HistoryItem[];
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  currentPage: number;
  hasNext: boolean;
  refreshHistory: (forceRefresh?: boolean) => Promise<void>;
  loadMoreHistory: () => Promise<void>;
  invalidateCache: (page?: number) => Promise<void>;
  clearError: () => void;
}

export const useWatchHistory = (
  autoRefresh = true,
  isScreenFocused = true
): UseWatchHistoryResult => {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const inFlight = useRef(false);

  const cacheScope = useCacheScope();

  const refreshHistory = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);

        // Try to load from cache first (page 1)
        const cached = await myListCacheService.getCachedHistory(cacheScope, 1);

        if (cached?.data) {
          setHistory(cached.data.results);
          setHasNext(cached.data.has_next);
          setCurrentPage(cached.data.page);
        }

        // Check if cache is stale
        const isStale = await myListCacheService.isHistoryStale(cacheScope, 1);

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        // Show loading only if we don't have cached data
        if (!cached?.data) {
          setIsLoading(true);
        }

        // Fetch fresh data for page 1
        const result = await myListCacheService.fetchHistory(cacheScope, 1, forceRefresh);

        if (result.data) {
          setHistory(result.data.results);
          setHasNext(result.data.has_next);
          setCurrentPage(result.data.page);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load watch history');
        console.error('Error fetching watch history:', err);
      } finally {
        setIsLoading(false);
        inFlight.current = false;
      }
    },
    [cacheScope]
  );

  const loadMoreHistory = useCallback(async () => {
    if (!hasNext || isLoadingMore || inFlight.current) return;

    inFlight.current = true;
    setIsLoadingMore(true);

    try {
      setError(null);

      const nextPage = currentPage + 1;

      // Try to load from cache first
      const cached = await myListCacheService.getCachedHistory(cacheScope, nextPage);

      if (cached?.data) {
        setHistory((prev) => [...prev, ...cached.data.results]);
        setHasNext(cached.data.has_next);
        setCurrentPage(cached.data.page);
      }

      // Check if cache is stale
      const isStale = await myListCacheService.isHistoryStale(cacheScope, nextPage);

      if (!isStale && cached) {
        return;
      }

      // Fetch fresh data for next page
      const result = await myListCacheService.fetchHistory(cacheScope, nextPage);

      if (result.data) {
        const freshData = result.data;
        if (!cached || !isStale) {
          setHistory((prev) => [...prev, ...freshData.results]);
        }
        setHasNext(freshData.has_next);
        setCurrentPage(freshData.page);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load more history');
      console.error('Error fetching more history:', err);
    } finally {
      setIsLoadingMore(false);
      inFlight.current = false;
    }
  }, [cacheScope, currentPage, hasNext, isLoadingMore]);

  const invalidateCache = useCallback(
    async (page?: number) => {
      await myListCacheService.invalidateHistory(cacheScope, page);
    },
    [cacheScope]
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Initial load
  useEffect(() => {
    refreshHistory();
  }, [refreshHistory]);

  // Auto-refresh when app comes to foreground (if enabled and screen is focused)
  useEffect(() => {
    if (!autoRefresh || !isScreenFocused) return;

    const handleHistoryRefresh = (nextAppState: string) => {
      if (nextAppState === 'active' && isScreenFocused) {
        refreshHistory();
      }
    };

    // Use React Native's AppState for proper mobile app state management
    const subscription = AppState.addEventListener('change', handleHistoryRefresh);

    // Check staleness periodically instead of blindly refreshing
    const interval = setInterval(async () => {
      if (AppState.currentState === 'active' && isScreenFocused) {
        const isStale = await myListCacheService.isHistoryStale(cacheScope, 1);
        if (isStale) {
          refreshHistory();
        }
      }
    }, 60000);

    return () => {
      subscription?.remove();
      clearInterval(interval);
    };
  }, [autoRefresh, refreshHistory, isScreenFocused, cacheScope]);

  return {
    history,
    isLoading,
    isLoadingMore,
    error,
    currentPage,
    hasNext,
    refreshHistory,
    loadMoreHistory,
    invalidateCache,
    clearError,
  };
};
