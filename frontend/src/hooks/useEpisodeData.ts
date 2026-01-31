import { useState, useEffect, useCallback } from 'react';
import { getEpisodesForShow, getVideoPlayback } from '../api/video';
import { useErrorHandling } from './useErrorHandling';

export type Episode = {
  id: number;
  name?: string;
  title?: string;
  coin_cost?: number;
  episode_number?: number;
  description?: string;
  thumbnail_url?: string;
  locked?: boolean;
  show?: {
    thumbnail?: string;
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

  const fetchEpisodes = useCallback(async () => {
    if (!showId) return;

    try {
      setIsLoading(true);
      const res = await getEpisodesForShow(showId);
      const episodesList = res.data || [];
      const sortedEpisodes = episodesList.sort(
        (a: Episode, b: Episode) => (a.episode_number || 0) - (b.episode_number || 0)
      );
      setEpisodes(sortedEpisodes);
    } catch (error) {
      console.error('Failed to load episodes:', error);
      handleError(error, 'fetchEpisodes');
    } finally {
      setIsLoading(false);
    }
  }, [showId, handleError]);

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
    await fetchEpisodes();
  }, [fetchEpisodes]);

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
    setPlaybackData,
  };
};
