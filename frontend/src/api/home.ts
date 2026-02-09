import apiClient from 'api/apiClient';
import type { AxiosRequestConfig } from 'axios';

// Get all genres
export const getGenres = (config?: AxiosRequestConfig) =>
  apiClient.get('/contents/genres/', config);

// Get home data
export const getHomeData = (genreId?: number) =>
  apiClient.get('/user_progress/home/', {
    params: genreId ? { genre_id: genreId } : {},
  });

// Get paginated home data
// Optional config allows ETag headers (If-None-Match) and 304 handling for caching.
export const getPaginatedHomeData = (
  page: number = 1,
  limit: number = 10,
  genreId?: number,
  config?: AxiosRequestConfig
) =>
  apiClient.get('/user_progress/home/', {
    ...config,
    params: {
      ...(config?.params || {}),
      page,
      limit,
      ...(genreId ? { genre_id: genreId } : {}),
    },
  });

// Load more items for a specific section
export const loadMoreSectionData = (
  section: string,
  page: number,
  limit: number = 10,
  genreId?: number,
  config?: AxiosRequestConfig
) =>
  apiClient.get('/user_progress/home/', {
    ...config,
    params: {
      ...(config?.params || {}),
      page,
      limit,
      section,
      ...(genreId ? { genre_id: genreId } : {}),
    },
  });

// Reserve a show
export const reserveShowApi = (showId: number) =>
  apiClient.post('/user_progress/reserve/', { show_id: showId });

export const getExploreShows = (
  page: number = 1,
  limit: number = 20,
  genreId?: number,
  section?: string,
  config?: AxiosRequestConfig
) =>
  apiClient.get('/user_progress/home/', {
    ...config,
    params: {
      ...(config?.params || {}),
      page,
      limit,
      ...(section ? { section } : {}),
      ...(genreId ? { genre_id: genreId } : {}),
    },
  });
