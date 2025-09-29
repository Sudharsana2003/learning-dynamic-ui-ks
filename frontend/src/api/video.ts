import apiClient from "api/apiClient";

// Get episodes for a show
export const getEpisodesForShow = (showId: number) =>
  apiClient.get(`/user_progress/show/${showId}/episodes/`);

// Get video playback data for episode
export const getVideoPlayback = (episodeId: number) =>
  apiClient.get(`/user_progress/video/playback/${episodeId}/`);

// Get episode status in my list
export const getMyListEpisodeStatus = (episodeId: number) =>
  apiClient.get(`/user_progress/mylist/actions/status/${episodeId}/`);

// Add episode to my list
export const addEpisodeToMyList = async (episodeId: number) =>
  apiClient.post(`/user_progress/mylist/actions/add/`, {
    episode_id: episodeId,
  });

// Get video stream URL with quality and language options
export const getVideoStream = (streamData: {
  episode_id: number;
  quality: string;
  // language_code?: string; # Temporarily commented out due to backend issue
  platform?: string;
}) => apiClient.post(`/user_progress/video/stream/`, streamData);

// Get available video quality options
export const getVideoQualities = () =>
  apiClient.get(`/user_progress/video/qualities/`);

// Get show episodes
export const getShowEpisodes = (showId: number) =>
  apiClient.get(`/user_progress/video/episodes/${showId}/`);

// Resolve show id from an episode id
export const getEpisodeDetail = (episodeId: number) =>
  apiClient.get(`/contents/episodes/${episodeId}/detail/`);
