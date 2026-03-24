export interface Show {
  episode_count: number;
  season_count?: number;
  reserved_count: number;
  id: number;
  title: string;
  thumbnail: string;
  word_art?: string;
  description: string;
  is_coming_soon: boolean;
  is_reserved?: boolean;
  created_at: string;
  tags: string;
  genre: Genre;
  episodes: Episode[];
  trailers?: Trailer[];
}

export interface Episode {
  id: number;
  title: string;
  episode_number: number;
  video_url: string;
  coin_cost: number;
  unlock_time: string;
  is_active: boolean;
  created_at: string;
  language: number;
  show: number;
  genre: number;
  locked?: boolean;
}

export interface Trailer {
  id: number;
  title: string;
  show: number;
  order: number;
  primary_provider: string;
  is_streamable: boolean;
  is_active: boolean;
  video_duration: number | null;
  available_languages: string[];
  created_at: string;
  is_liked?: boolean;
}

export interface Genre {
  id: number;
  name: string;
  tag_image?: string;
  is_active: boolean;
  display_order: number;
}

export interface PaginationInfo {
  has_next_page: boolean;
  total_count: number;
  current_page: number;
  items_per_page: number;
}

export interface PaginatedSection {
  items: Show[];
  pagination: PaginationInfo;
}

export interface HomeData {
  continue_watching: Show[];
  latest_releases: Show[];
  coming_soon: Show[];
  you_might_like: Show[];
}

export interface PaginatedHomeData {
  continue_watching: PaginatedSection;
  latest_releases: PaginatedSection;
  coming_soon: PaginatedSection;
  you_might_like: PaginatedSection;
}

export interface UserProfile {
  id: number;
  full_name: string;
  phone_number: string;
  image?: string;
  coin_balance: number;
}

export interface ConsumptionRecord {
  id: number;
  episode_title: string;
  show_title: string;
  episode_number: number;
  episode_id: number;
  show_id: number;
  show_thumbnail: string;
  coins_spent: number;
  created_at: string;
}

export type TrailerEntryRouteParams = {
  trailerId?: number;
};

export type ExploreRouteParams = {
  showId?: number;
  trailerId?: number;
};
