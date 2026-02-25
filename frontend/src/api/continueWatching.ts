/**
 * Continue Watching API Service
 *
 * Provides API calls for continue watching functionality including
 * episode resume, series progress tracking, and watch position updates.
 */

import apiClient from './apiClient';

export interface ContinueWatchingEpisode {
  episode_id: number;
  show_id: number;
  show_title: string;
  episode_title: string;
  episode_number: number;
  thumbnail_url?: string;
}

export interface ContinueWatchingSeries {
  show_id: number;
  show_title: string;
  show_thumbnail?: string;
  season_count?: number;
  next_episode: {
    episode_id: number;
    episode_number: number;
    episode_title: string;
    season_number?: number;
  };
}

export interface WatchAgainSeries {
  show_id: number;
  show_title: string;
  show_thumbnail?: string;
  season_count?: number;
  first_episode: {
    episode_id: number;
    episode_number: number;
    episode_title: string;
    season_number?: number;
  };
  total_episodes: number;
  completion_status: 'completed';
}

export interface WatchAgainEpisode {
  episode_id: number;
  show_id: number;
  show_title: string;
  episode_title: string;
  episode_number: number;
  thumbnail_url?: string;
  completed_at: string;
  watch_percentage: number;
}

export interface NextEpisodeToWatch {
  episode_id: number;
  episode_number: number;
  episode_title: string;
  show_id: number;
  show_title: string;
}

export interface WatchProgressUpdate {
  episode_id: number;
  position_seconds: number;
  duration_seconds?: number;
  device_type?: string;
}

export interface WatchProgressResponse {
  success: boolean;
  watch_percentage?: number;
  completed?: boolean;
  is_resumable?: boolean;
  error?: string;
}

export const continueWatchingAPI = {
  /**
   * Get episodes with partial progress for continue watching section
   */
  getContinueWatchingEpisodes: async (
    limit = 10,
    genreId?: number
  ): Promise<ContinueWatchingEpisode[]> => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (genreId) {
      params.append('genre_id', genreId.toString());
    }
    const response = await apiClient.get(`/user_progress/continue-watching/episodes/?${params}`);
    return response.data.continue_watching;
  },

  /**
   * Get series with their resume episode for carousel display
   */
  getContinueWatchingSeries: async (
    limit = 6,
    genreId?: number
  ): Promise<ContinueWatchingSeries[]> => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (genreId) {
      params.append('genre_id', genreId.toString());
    }
    const response = await apiClient.get(`/user_progress/continue-watching/series/?${params}`);
    return response.data.continue_watching_series;
  },

  /**
   * Update watch progress for an episode
   */
  updateWatchProgress: async (data: WatchProgressUpdate): Promise<WatchProgressResponse> => {
    const response = await apiClient.post('/user_progress/watch-progress/update/', {
      episode_id: data.episode_id,
      position_seconds: data.position_seconds,
      duration_seconds: data.duration_seconds,
      device_type: data.device_type || 'mobile',
    });
    return response.data;
  },

  /**
   * Get the next episode to watch in a series
   */
  getNextEpisodeToWatch: async (showId: number): Promise<NextEpisodeToWatch | null> => {
    const response = await apiClient.get(`/user_progress/show/${showId}/next-episode/`);
    return response.data.next_episode;
  },

  // Watch Again API functions
  /**
   * Get completed series that can be watched again
   */
  getWatchAgainSeries: async (limit: number = 6, genreId?: number): Promise<WatchAgainSeries[]> => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (genreId) {
      params.append('genre_id', genreId.toString());
    }
    const response = await apiClient.get(`/user_progress/watch-again/series/?${params}`);
    return response.data.watch_again_series || [];
  },

  /**
   * Get completed episodes that can be watched again
   */
  getWatchAgainEpisodes: async (
    limit: number = 10,
    genreId?: number
  ): Promise<WatchAgainEpisode[]> => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (genreId) {
      params.append('genre_id', genreId.toString());
    }
    const response = await apiClient.get(`/user_progress/watch-again/episodes/?${params}`);
    return response.data.watch_again_episodes || [];
  },
};

// Individual function exports for backward compatibility and convenience
export const getContinueWatchingEpisodes = continueWatchingAPI.getContinueWatchingEpisodes;
export const getContinueWatchingSeries = continueWatchingAPI.getContinueWatchingSeries;
export const updateWatchProgress = continueWatchingAPI.updateWatchProgress;
export const getNextEpisodeToWatch = continueWatchingAPI.getNextEpisodeToWatch;
export const getWatchAgainSeries = continueWatchingAPI.getWatchAgainSeries;
export const getWatchAgainEpisodes = continueWatchingAPI.getWatchAgainEpisodes;
