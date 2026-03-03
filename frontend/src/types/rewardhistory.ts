export interface RewardTask {
  id: number;
  task_type: string;
  title: string;
  coin_reward: number;
  frequency: string;
  is_active: boolean;
  external_url: string | null;
}

export interface UnifiedHistoryItem {
  id: string;
  type: 'reward' | 'checkin';
  title: string;
  date: string;
  coins_earned: number;
  task?: RewardTask | null;
  day_number?: number | null;
  streak_count?: number | null;
}

export interface RewardHistoryResponse {
  history: UnifiedHistoryItem[];
  total_claims: number;
  total_earned: number;
}
