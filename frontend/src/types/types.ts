export interface Show {
  episode_count: number;
  reserved_count: number;
  id: number;
  title: string;
  thumbnail: string;
  description: string;
  is_coming_soon: boolean;
  created_at: string;
  tags: string;
  genre: Genre;
  episodes: Episode[];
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
}

export interface Genre {
  id: number;
  name: string;
  tag_image?: string;
  is_active: boolean;
  display_order: number;
}

export interface HomeData {
  continue_watching: Show[];
  latest_releases: Show[];
  coming_soon: Show[];
  you_might_like: Show[];
}

export interface UserProfile {
  id: number;
  full_name: string;
  phone_number: string;
  image?: string;
  coin_balance: number;
}
