import apiClient from 'api/apiClient';

export const getShowRatingStats = (showId: number) =>
  apiClient.get(`/contents/shows/${showId}/rating/`);

export const rateShow = (
  showId: number,
  data: { rating?: number; comment?: string; popup_shown?: boolean }
) => apiClient.post(`/contents/shows/${showId}/rate/`, data);
