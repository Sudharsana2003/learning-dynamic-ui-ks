import apiClient from "api/apiClient";

// Search for shows and episodes
export const searchUserProgress = (query: string) =>
  apiClient.get(`/user_progress/search/?q=${query}`);
