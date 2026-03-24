import { useState, useEffect, useCallback } from 'react';
import { getVideoPlayback } from '../api/video';
import { useErrorHandling } from './useErrorHandling';
import { useCacheScope } from './useCacheScope';
import { showCacheService } from '../services/cache/ShowCacheService';

export type Episode = {
  id: number;
  name?: string;
  title?: string;
  coin_cost?: number;
  episode_number?: number;
  season_number?: number;
  season_title?: string;
  description?: string;
  thumbnail_url?: string;
  locked?: boolean;
  show?: {
    title?: string;
    thumbnail?: string;
    word_art?: string;
  };
};

export type PlaybackData = {
  [episodeId: number]: any;
};

export const useEpisodeData = (showId: number, selectedEpisodeId?: number) => {
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [playbackData, setPlaybackData] = useState<PlaybackData>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingPlayback, setIsLoadingPlayback] = useState(false);

  const { handleError } = useErrorHandling('EpisodeData');
  const cacheScope = useCacheScope();

  const fetchEpisodes = useCallback(async () => {
    if (!showId) return;

    try {
      setIsLoading(true);
      const result = await showCacheService.fetchEpisodes(cacheScope, showId);
      const episodesList = result.data || [];
      setEpisodes(episodesList);
    } catch (error) {
      console.error('Failed to load episodes:', error);
      handleError(error, 'fetchEpisodes');
    } finally {
      setIsLoading(false);
    }
  }, [showId, cacheScope, handleError]);

  const refreshPlaybackData = useCallback(
    async (episodeId: number) => {
      try {
        setIsLoadingPlayback(true);
        const res = await getVideoPlayback(episodeId);
        setPlaybackData((prev) => ({
          ...prev,
          [episodeId]: res.data,
        }));
      } catch (error) {
        console.error('Failed to refresh playback data:', error);
        handleError(error, 'refreshPlaybackData', { showAlert: false });
      } finally {
        setIsLoadingPlayback(false);
      }
    },
    [handleError]
  );

  const refreshEpisodes = useCallback(async () => {
    if (!showId) return;
    try {
      setIsLoading(true);
      const result = await showCacheService.fetchEpisodes(cacheScope, showId, true);
      const episodesList = result.data || [];
      setEpisodes(episodesList);
    } catch (error) {
      console.error('Failed to refresh episodes:', error);
      handleError(error, 'refreshEpisodes');
    } finally {
      setIsLoading(false);
    }
  }, [showId, cacheScope, handleError]);

  const markEpisodeUnlocked = useCallback(
    (episodeId: number) => {
      // Optimistic update: React state
      setEpisodes((prev) =>
        prev.map((ep) => (ep.id === episodeId ? { ...ep, locked: false } : ep))
      );
      // Optimistic update: MMKV cache (fire-and-forget)
      if (showId) {
        showCacheService.optimisticMarkUnlocked(cacheScope, showId, episodeId);
      }
    },
    [showId, cacheScope]
  );

  // Called when the backend (playback API) reveals an episode is unlocked
  // but the cached episode list still has locked: true (e.g. unlocked on another device).
  // Busts the stale MMKV cache entry and marks the episode unlocked in React state.
  const reconcileUnlock = useCallback(
    (episodeId: number) => {
      // Mark unlocked in React state immediately
      setEpisodes((prev) =>
        prev.map((ep) => (ep.id === episodeId ? { ...ep, locked: false } : ep))
      );
      // Invalidate the stale MMKV cache so the next fetch gets fresh data
      if (showId) {
        showCacheService.invalidateEpisodes(cacheScope, showId);
      }
    },
    [showId, cacheScope]
  );

  useEffect(() => {
    fetchEpisodes();
  }, [fetchEpisodes]);

  return {
    episodes,
    playbackData,
    isLoading,
    isLoadingPlayback,
    refreshEpisodes,
    refreshPlaybackData,
    markEpisodeUnlocked,
    reconcileUnlock,
    setPlaybackData,
  };
};
