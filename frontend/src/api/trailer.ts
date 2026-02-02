import apiClient from 'api/apiClient';

// Get trailers for a show
export const getTrailersForShow = (showId: number) =>
  apiClient.get(`/user_progress/show/${showId}/trailers/`);

// Get trailer playback data
export const getTrailerPlayback = (trailerId: number) =>
  apiClient.get(`/user_progress/video/trailer/playback/${trailerId}/`);

// Get trailer stream URL
export const getTrailerStream = (streamData: { trailer_id: number; language_code?: string }) =>
  apiClient.post(`/user_progress/video/trailer/stream/`, streamData);

// Toggle trailer like
export const toggleTrailerLike = (trailerId: number) =>
  apiClient.post(`/contents/trailers/${trailerId}/like/`);
