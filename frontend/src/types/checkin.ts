export interface CheckInStatusData {
  can_checkin: boolean;
  has_checked_in_today: boolean;
  current_streak: number;
  last_checkin_date: string | null;
  next_day_number: number;
  next_reward: number;
  reward_schedule: Array<{
    day: number;
    coins: number;
    is_completed: boolean;
  }>;
  recent_history?: Array<{
    date: string;
    day_number: number;
    coins_earned: number;
  }>;
}

export interface CheckInResponse {
  coins_earned: number;
  current_streak: number;
  day_number: number;
  next_checkin_available: string;
}

export interface RewardConfig {
  [day: string]: number;
}
