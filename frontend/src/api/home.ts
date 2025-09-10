import apiClient from "api/apiClient";

// Get all genres
export const getGenres = () => apiClient.get("/contents/genres/");

// Get home data
export const getHomeData = (genre?: string) =>
  apiClient.get("/user_progress/home/", {
    params: genre ? { genre } : {},
  });

// Reserve a show
export const reserveShowApi = (showId: number) =>
  apiClient.post("/user_progress/reserve/", { show_id: showId });
