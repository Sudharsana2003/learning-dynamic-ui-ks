import apiClient from "api/apiClient";

// Get all genres
export const getGenres = () => apiClient.get("/contents/genres/");

// Get home data
export const getHomeData = (genre?: string) =>
  apiClient.get("/user_progress/home/", {
    params: genre ? { genre } : {},
  });

// Get paginated home data
export const getPaginatedHomeData = (page: number = 1, limit: number = 10, genre?: string) =>
  apiClient.get("/user_progress/home/", {
    params: {
      page,
      limit,
      ...(genre ? { genre } : {}),
    },
  });

// Load more items for a specific section
export const loadMoreSectionData = (
  section: string, 
  page: number, 
  limit: number = 10,
  genre?: string
) =>
  apiClient.get("/user_progress/home/", {
    params: { 
      page, 
      limit, 
      section,
      ...(genre ? { genre } : {}),
    },
  });

// Reserve a show
export const reserveShowApi = (showId: number) =>
  apiClient.post("/user_progress/reserve/", { show_id: showId });
