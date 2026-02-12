import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import type { FollowingShow } from '../types/myList';
import { useCacheScope } from './useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';

interface UseFollowingResult {
  following: FollowingShow[];
  isLoading: boolean;
  error: string | null;
  refreshFollowing: (forceRefresh?: boolean) => Promise<void>;
  invalidateCache: () => Promise<void>;
  clearError: () => void;
}

export const useFollowing = (autoRefresh = true, isScreenFocused = true): UseFollowingResult => {
  const [following, setFollowing] = useState<FollowingShow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const cacheScope = useCacheScope();

  const refreshFollowing = useCallback(
    async (forceRefresh: boolean = false) => {
      if (inFlight.current) return;
      inFlight.current = true;

      try {
        setError(null);
        const cached = await myListCacheService.getCachedFollowing(cacheScope);

        if (cached?.data) {
          setFollowing(cached.data);
        }

        const isStale = await myListCacheService.isFollowingStale(cacheScope);

        if (!forceRefresh && !isStale && cached) {
          return;
        }

        if (!cached?.data) {
          setIsLoading(true);
        }

        const result = await myListCacheService.fetchFollowing(cacheScope, forceRefresh);

        if (result.data) {
          setFollowing(result.data);
        }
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
    isLoading,
    error,
    refreshFollowing,
    invalidateCache,
    clearError,
  };
};
