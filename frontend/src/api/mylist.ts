import apiClient from 'api/apiClient';

// Get user's reserved shows
export const getReservedShows = () => apiClient.get('/user_progress/reserve/');

// Delete reserved shows
export const deleteReservedShows = (showIds: number[]) =>
  apiClient.delete('/user_progress/reserve/', {
    data: { show_ids: showIds },
  });

// Get user's watch history
export const getWatchHistory = (page: number = 1) =>
  apiClient.get(`/user_progress/video/history/?page=${page}`);

// Delete specific watch history entries by their IDs
export const deleteWatchHistory = async (watchHistoryIds: number[]) => {
  return apiClient.delete('/user_progress/video/history/', {
    data: { watch_history_ids: watchHistoryIds },
  });
};

export const getFollowingShows = () => apiClient.get('/user_progress/following/shows/');

export const bookmarkShow = (showId: number) =>
  apiClient.post('/user_progress/following/actions/add/', {
    show_id: showId,
  });

export const unbookmarkShow = (showId: number) =>
  apiClient.delete(`/user_progress/following/actions/remove/${showId}/`);

export const removeShowsFromFollowing = (showIds: number[]) =>
  apiClient.delete('/user_progress/following/shows/', {
    data: { show_ids: showIds },
  });

export const getComingSoonShows = () =>
  apiClient.get('/user_progress/home/', {
    params: { section: 'coming_soon' },
  });
