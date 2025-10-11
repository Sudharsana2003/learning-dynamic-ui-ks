import { useCallback, useEffect } from 'react';
import {
  useContentAnalytics,
  useEngagementAnalytics,
} from './useAnalytics';
import type { Episode } from './useEpisodeData';

export const useVideoFeedAnalytics = (showId: number, episodes: Episode[]) => {
  const { logShowView, logEpisodeView } = useContentAnalytics();
  const { logUserInteraction, logEngagementMetric } = useEngagementAnalytics();

  const trackEpisodeView = useCallback((episode: Episode, index: number, source: string = 'video_feed') => {
    const episodeTitle = episode.title || episode.name || `Episode ${episode.id}`;
    
    console.log(`📊 Tracking episode view: ${episodeTitle} (${source})`);
    
    logEpisodeView(String(episode.id), String(showId), episodeTitle, source);
    
    logUserInteraction("swipe", `episode_${episode.id}`, "card", {
      episode_id: episode.id,
      show_id: showId,
      new_index: index,
      episode_title: episodeTitle,
    });

    logEngagementMetric("scroll_depth", index + 1, "video_feed", {
      total_episodes: episodes.length,
      show_id: showId,
    });
  }, [logEpisodeView, logUserInteraction, logEngagementMetric, showId, episodes.length]);

  const trackShowView = useCallback((episodeCount: number) => {
    if (episodeCount > 0) {
      console.log(`📊 Tracking show view: Show ${showId} with ${episodeCount} episodes`);
      logShowView(String(showId), `Show ${showId}`);
    }
  }, [logShowView, showId]);

  const trackManualSelection = useCallback((episode: Episode) => {
    const episodeTitle = episode.title || episode.name || `Episode ${episode.id}`;
    console.log(`📊 Tracking manual selection: ${episodeTitle}`);
    
    logEpisodeView(
      String(episode.id), 
      String(showId), 
      episodeTitle, 
      'manual_selection'
    );
  }, [logEpisodeView, showId]);

  return { 
    trackEpisodeView, 
    trackShowView, 
    trackManualSelection 
  };
};