export type TabKey = 'following' | 'history' | 'reserved';

export type FollowingItem = {
  id: number;
  episode: {
    id: number;
    title: string;
    episode_number: number;
    show?: {
      id: number;
      title: string;
      thumbnail?: string | null;
      genre?: { name?: string } | null;
      total_episodes?: number;
    } | null;
  };
  created_at: string;
};

export type HistoryItem = {
  id: number;
  episode: {
    id: number;
    title: string;
    episode_number: number;
    show?: {
      id: number;
      title: string;
      thumbnail?: string | null;
      genre?: { name?: string } | null;
      episode_count?: number;
    } | null;
  };
  last_position: number;
  total_duration: number;
  watch_percentage: number;
  completed: boolean;
  watched_at: string;
};

export type ReservationItem = {
  id: number;
  show: {
    id: number;
    title: string;
    description?: string | null;
    thumbnail?: string | null;
    genre?: { id?: number; name?: string } | null;
    is_coming_soon?: boolean;
    reserved_count?: number;
    episode_count?: number;
  };
  created_at: string;
};

export type TrendingShow = {
  id: number;
  title: string;
  thumbnail?: string | null;
  genre?: { id?: number; name?: string } | null;
  is_coming_soon?: boolean;
  description?: string;
  episode_count?: number;
  reserved_count?: number;
};

export type FollowingShow = {
  id: number;
  show?: {
    id: number;
    title: string;
    description?: string | null;
    thumbnail?: string | null;
    genre?: { name?: string } | null;
    episode_count?: number;
  } | null;
  title?: string;
  description?: string | null;
  thumbnail?: string | null;
  genre?: { name?: string } | null;
  episode_count?: number;
  created_at?: string;
};
