import apiClient from "api/apiClient";

// Get user's my list episodes
export const getMyListEpisodes = () =>
  apiClient.get("/user_progress/mylist/episodes/");

// Get user's reserved shows
export const getReservedShows = () => apiClient.get("/user_progress/reserve/");

// Remove episode(s) from my list - handles both single episode and arrays
export const removeEpisodesFromMyList = (episodeIds: number[]) =>
  apiClient.delete("/user_progress/mylist/episodes/", {
    data: { episode_ids: episodeIds },
  });

// Delete reserved shows
export const deleteReservedShows = (showIds: number[]) =>
  apiClient.delete("/user_progress/reserve/", {
    data: { show_ids: showIds },
  });

// Get user's watch history
export const getWatchHistory = (page: number = 1) =>
  apiClient.get(`/user_progress/video/history/?page=${page}`);

// Delete episodes from watch history
export const deleteWatchHistory = (episodeIds: number[]) =>
  apiClient.delete("/user_progress/video/history/", {
    data: { episode_ids: episodeIds },
  });
