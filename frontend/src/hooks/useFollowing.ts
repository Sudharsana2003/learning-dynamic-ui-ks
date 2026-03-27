import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import type { FollowingShow, TrendingShow } from '../types/myList';
import { useCacheScope } from './useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';

interface UseFollowingResult {
  following: FollowingShow[];
  trending: TrendingShow[];
  isLoading: boolean;
  error: string | null;
  refreshFollowing: (forceRefresh?: boolean) => Promise<void>;
  invalidateCache: () => Promise<void>;
  optimisticRemove: (showId: number) => void;
  optimisticRevert: (items: FollowingShow[]) => void;
  clearError: () => void;
}

export const useFollowing = (autoRefresh = true, isScreenFocused = true): UseFollowingResult => {
  const [following, setFollowing] = useState<FollowingShow[]>([]);
  const [trending, setTrending] = useState<TrendingShow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const hasLoadedOnce = useRef(false);

  const cacheScope = useCacheScope();

  const refreshFollowing = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);
        const cached = await myListCacheService.getCachedFollowing(cacheScope);
        const isStale = await myListCacheService.isFollowingStale(cacheScope);

        // Fresh cache + not forced → use cache directly, single render, no API call
        if (!forceRefresh && !isStale && cached?.data) {
          setFollowing(cached.data);
          setIsLoading(false);
          hasLoadedOnce.current = true;
          return;
        }

        // First load with no data → show loading spinner
        if (!hasLoadedOnce.current && !cached?.data) {
          setIsLoading(true);
        }
        // First load with stale cache → show stale data while fetching
        else if (!hasLoadedOnce.current && cached?.data) {
          setFollowing(cached.data);
        }
        // Subsequent refreshes: keep current UI data, don't swap to cache
        // (avoids the cached→API double-render flicker)

        // Single API call via cache service (also returns trending)
        const result = await myListCacheService.fetchFollowing(cacheScope, forceRefresh);

        // Always re-read MMKV as source of truth after fetch.
        // setIfNoOptimisticLock may have blocked the API write if an optimistic
        // mutation is active — MMKV holds the correct state in that case.
        const finalCached = await myListCacheService.getCachedFollowing(cacheScope);
        setFollowing(finalCached?.data ?? result.data ?? []);

        if (result.trending) {
          setTrending(result.trending);
        }

        hasLoadedOnce.current = true;
      } catch (err: any) {
        setError(err.message || 'Failed to load following shows');
        console.error('Error fetching following shows:', err);
      } finally {
        setIsLoading(false);
        inFlight.current = false;
      }
    },
    [cacheScope]
  );

  const invalidateCache = useCallback(async () => {
    await myListCacheService.invalidateFollowing(cacheScope);
  }, [cacheScope]);

  // Instant removal from hook state (for MyListScreen unbookmark)
  const optimisticRemove = useCallback((showId: number) => {
    setFollowing((prev) => prev.filter((item) => (item.show?.id ?? item.id) !== showId));
  }, []);

  // Revert hook state to a previous snapshot (for rollback on API failure)
  const optimisticRevert = useCallback((items: FollowingShow[]) => {
    setFollowing(items);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // Initial load
  useEffect(() => {
    refreshFollowing();
  }, [refreshFollowing]);

  // Auto-refresh when app comes to foreground (if enabled and screen is focused)
  useEffect(() => {
    if (!autoRefresh || !isScreenFocused) return;

    const handleFollowingRefresh = (nextAppState: string) => {
      if (nextAppState === 'active' && isScreenFocused) {
        refreshFollowing();
      }
    };

    const subscription = AppState.addEventListener('change', handleFollowingRefresh);

    // Check staleness periodically instead of blindly refreshing
    const interval = setInterval(async () => {
      if (AppState.currentState === 'active' && isScreenFocused) {
        const isStale = await myListCacheService.isFollowingStale(cacheScope);
        if (isStale) {
          refreshFollowing();
        }
      }
    }, 60000);

    return () => {
      subscription?.remove();
      clearInterval(interval);
    };
  }, [autoRefresh, refreshFollowing, isScreenFocused, cacheScope]);

  return {
    following,
    trending,
    isLoading,
    error,
    refreshFollowing,
    invalidateCache,
    optimisticRemove,
    optimisticRevert,
    clearError,
  };
};
