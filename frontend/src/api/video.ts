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

// Get video stream URL (quality handled client-side for Cloudflare, provider-driven for Bunny)
export const getVideoStream = (streamData: {
  episode_id: number;
  language_code?: string;
}) => apiClient.post(`/user_progress/video/stream/`, streamData);

// Switch language and get new stream URL
export const switchVideoLanguage = (switchData: {
  episode_id: number;
  language_code: string;
}) => apiClient.post(`/user_progress/video/switch-language/`, switchData);

// Send quality selection analytics to backend
export const sendQualityAnalytics = (analyticsData: {
  episode_id: number;
  quality_chosen: string;
  bandwidth_hint: number | null;
  user_agent?: string;
  network_type?: string;
  error_message?: string; // optional failure diagnostics
}) => apiClient.post(`/analytics/video/quality-choice/`, analyticsData);


// Get show episodes
export const getShowEpisodes = (showId: number) =>
  apiClient.get(`/user_progress/video/episodes/${showId}/`);

// Resolve show id from an episode id
export const getEpisodeDetail = (episodeId: number) =>
  apiClient.get(`/contents/episodes/${episodeId}/detail/`);
