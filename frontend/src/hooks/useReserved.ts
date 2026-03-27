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
  const reservedInFlight = useRef(false);
  const comingSoonInFlight = useRef(false);
  const hasLoadedOnce = useRef(false);

  const cacheScope = useCacheScope();

  const refreshReserved = useCallback(
    async (forceRefresh: boolean = false) => {
      if (reservedInFlight.current) return;
      reservedInFlight.current = true;

      try {
        setError(null);
        const cached = await myListCacheService.getCachedReserved(cacheScope);
        const isStale = await myListCacheService.isReservedStale(cacheScope);

        // Fresh cache + not forced → single state update, no API call
        if (!forceRefresh && !isStale && cached?.data) {
          setReserved(cached.data);
          setIsLoading(false);
          hasLoadedOnce.current = true;
          return;
        }

        // First load with no data → show loading
        if (!hasLoadedOnce.current && !cached?.data) {
          setIsLoading(true);
        }
        // First load with stale cache → show stale while fetching
        else if (!hasLoadedOnce.current && cached?.data) {
          setReserved(cached.data);
        }
        // Subsequent refreshes: keep current UI, avoid cache→API flicker

        const result = await myListCacheService.fetchReserved(cacheScope, forceRefresh);

        // Re-read MMKV as source of truth (respects optimistic locks)
        const finalCached = await myListCacheService.getCachedReserved(cacheScope);
        setReserved(finalCached?.data ?? result.data ?? []);

        hasLoadedOnce.current = true;
      } catch (err: any) {
        setError(err.message || 'Failed to load reserved shows');
        console.error('Error fetching reserved shows:', err);
      } finally {
        setIsLoading(false);
        reservedInFlight.current = false;
      }
    },
    [cacheScope]
  );

  const refreshComingSoon = useCallback(
    async (forceRefresh: boolean = false) => {
      if (comingSoonInFlight.current) return;
      comingSoonInFlight.current = true;

      try {
        setError(null);
        const cached = await myListCacheService.getCachedComingSoon(cacheScope);
        const isStale = await myListCacheService.isComingSoonStale(cacheScope);

        // Fresh cache + not forced → use cache, no API call
        if (!forceRefresh && !isStale && cached?.data) {
          setComingSoon(cached.data);
          return;
        }

        const result = await myListCacheService.fetchComingSoon(cacheScope, forceRefresh);

        // Re-read MMKV as source of truth
        const finalCached = await myListCacheService.getCachedComingSoon(cacheScope);
        setComingSoon(finalCached?.data ?? result.data ?? []);
      } catch (err: any) {
        setError(err.message || 'Failed to load coming soon shows');
        console.error('Error fetching coming soon shows:', err);
      } finally {
        comingSoonInFlight.current = false;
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
