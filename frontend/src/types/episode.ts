export type Episode = {
  id: number;
  name: string;
  episode_number?: number;
  season_number?: number;
  season_title?: string;
  video_duration?: string | number;
  unlock_time?: any;
  coin_cost?: number;
  locked?: boolean;
  thumbnail_url?: string;
  show?: any;
  genre?: any;
};

export type Season = {
  season_number: number;
  season_title: string;
  episode_count: number;
  episodes: Episode[];
};

export type ShowData = {
  id: number;
  title: string;
  description: string;
  thumbnail: string;
  genre: {
    id: number;
    name: string;
    tag_image?: string;
  };
  episode_count?: number;
};

export type ShowModal = {
  id: number;
  title: string;
  thumbnail: string;
  genre: {
    id: number;
    name: string;
  };
  is_coming_soon?: boolean;
};
