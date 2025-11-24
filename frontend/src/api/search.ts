import { Show } from "@/screens/SearchScreen";
import apiClient from "api/apiClient";

export interface SearchPaginationInfo {
  has_next_page: boolean;
  total_count: number;
  current_page: number;
  items_per_page: number;
  total_pages: number;
}

export interface SearchResponse {
  results: any[];
  you_might_like: Show[];
  pagination: SearchPaginationInfo;
  query: string;
}

export const searchUserProgress = (
  query: string, 
  page: number = 1, 
  limit: number = 20
) => {
  const params = new URLSearchParams();
  if (query) params.append('q', query);
  params.append('page', page.toString());
  params.append('limit', limit.toString());
  
  return apiClient.get<SearchResponse>(`/user_progress/search/?${params}`);
};
