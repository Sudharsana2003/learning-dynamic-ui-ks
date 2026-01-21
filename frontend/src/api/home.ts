import apiClient from 'api/apiClient';

// Get all genres
export const getGenres = () => apiClient.get('/contents/genres/');

// Get home data
export const getHomeData = (genreId?: number) =>
  apiClient.get('/user_progress/home/', {
    params: genreId ? { genre_id: genreId } : {},
  });

// Get paginated home data
export const getPaginatedHomeData = (page: number = 1, limit: number = 10, genreId?: number) =>
  apiClient.get('/user_progress/home/', {
    params: {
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
  genreId?: number
) =>
  apiClient.get('/user_progress/home/', {
    params: {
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
  section?: string
) =>
  apiClient.get('/user_progress/home/', {
    params: {
      page,
      limit,
      ...(section ? { section } : {}),
      ...(genreId ? { genre_id: genreId } : {}),
    },
  });
