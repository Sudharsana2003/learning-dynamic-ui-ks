import apiClient from "api/apiClient";

// Get user's my list episodes
export const getMyListEpisodes = () =>
  apiClient.get("/user_progress/mylist/episodes/");

// Get user's reserved shows
export const getReservedShows = () =>
  apiClient.get("/user_progress/reserve/");

// Remove episode from my list
export const removeEpisodeFromMyList = (episodeId: number) =>
  apiClient.post("/user_progress/mylist/episodes/remove/", {
    episode_id: episodeId,
  });

// Delete reserved shows
export const deleteReservedShows = (showIds: number[]) =>
  apiClient.delete("/user_progress/reserve/", {
    params: { show_id: showIds },
  });

// Get user's watch history
export const getWatchHistory = () =>
  apiClient.get("/user_progress/video/history/");

// Delete episodes from watch history
export const deleteWatchHistory = (episodeIds: number[]) =>
  apiClient.delete("/user_progress/video/history/", {
    params: { episode_id: episodeIds },
  });
