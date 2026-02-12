/**
 * Reserved Shows Hook
 *
 * Manages state and data fetching for reserved/coming soon shows.
 * Provides automatic refresh and error handling with caching support.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import type { ReservationItem, TrendingShow } from '../types/myList';
import { useCacheScope } from './useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';

interface UseReservedResult {
  reserved: ReservationItem[];
  comingSoon: TrendingShow[];
  isLoading: boolean;
  error: string | null;
  refreshReserved: (forceRefresh?: boolean) => Promise<void>;
  refreshComingSoon: (forceRefresh?: boolean) => Promise<void>;
  invalidateCache: () => Promise<void>;
  clearError: () => void;
}

export const useReserved = (autoRefresh = true, isScreenFocused = true): UseReservedResult => {
  const [reserved, setReserved] = useState<ReservationItem[]>([]);
  const [comingSoon, setComingSoon] = useState<TrendingShow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const cacheScope = useCacheScope();

  const refreshReserved = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);

        // Try to load from cache first
        const cached = await myListCacheService.getCachedReserved(cacheScope);

        if (cached?.data) {
          setReserved(cached.data);
        }

        // Check if cache is stale
        const isStale = await myListCacheService.isReservedStale(cacheScope);

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        // Show loading only if we don't have cached data
        if (!cached?.data) {
          setIsLoading(true);
        }

        // Fetch fresh data
        const result = await myListCacheService.fetchReserved(cacheScope, forceRefresh);

        if (result.data) {
          setReserved(result.data);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load reserved shows');
        console.error('Error fetching reserved shows:', err);
      } finally {
        setIsLoading(false);
        inFlight.current = false;
      }
    },
    [cacheScope]
  );

  const refreshComingSoon = useCallback(
    async (forceRefresh: boolean = false) => {
      try {
        setError(null);

        // Try to load from cache first
        const cached = await myListCacheService.getCachedComingSoon(cacheScope);

        if (cached?.data) {
          setComingSoon(cached.data);
        }

        // Check if cache is stale
        const isStale = await myListCacheService.isComingSoonStale(cacheScope);

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        // Fetch fresh data
        const result = await myListCacheService.fetchComingSoon(cacheScope, forceRefresh);

        if (result.data) {
          setComingSoon(result.data);
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load coming soon shows');
        console.error('Error fetching coming soon shows:', err);
      }
    },
    [cacheScope]
  );

  const invalidateCache = useCallback(async () => {
    await myListCacheService.invalidateReserved(cacheScope);
  }, [cacheScope]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Initial load
  useEffect(() => {
    const loadBoth = async () => {
      await Promise.all([refreshReserved(), refreshComingSoon()]);
    };
    loadBoth();
  }, [refreshReserved, refreshComingSoon]);

  // Auto-refresh when app comes to foreground (if enabled and screen is focused)
  useEffect(() => {
    if (!autoRefresh || !isScreenFocused) return;

    const handleReservedRefresh = (nextAppState: string) => {
      if (nextAppState === 'active' && isScreenFocused) {
        refreshReserved();
        refreshComingSoon();
      }
    };

    // Use React Native's AppState for proper mobile app state management
    const subscription = AppState.addEventListener('change', handleReservedRefresh);

    // Check staleness periodically instead of blindly refreshing
    const interval = setInterval(async () => {
      if (AppState.currentState === 'active' && isScreenFocused) {
        const [isReservedStale, isComingSoonStale] = await Promise.all([
          myListCacheService.isReservedStale(cacheScope),
          myListCacheService.isComingSoonStale(cacheScope),
        ]);

        if (isReservedStale) {
          refreshReserved();
        }
        if (isComingSoonStale) {
          refreshComingSoon();
        }
      }
    }, 60000);

    return () => {
      subscription?.remove();
      clearInterval(interval);
    };
  }, [autoRefresh, refreshReserved, refreshComingSoon, isScreenFocused, cacheScope]);

  return {
    reserved,
    comingSoon,
    isLoading,
    error,
    refreshReserved,
    refreshComingSoon,
    invalidateCache,
    clearError,
  };
};
