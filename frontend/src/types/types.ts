export interface Show {
  id: number;
  title: string;
  thumbnail_url: string;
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
  is_active: boolean;
  display_order: number;
}

export interface HomeData {
  continue_watching: Show[];
  latest_releases: Show[];
  coming_soon: Show[];
  you_might_like: Show[];
}
