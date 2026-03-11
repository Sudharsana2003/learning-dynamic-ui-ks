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

export interface AvailableRewardItem {
  task: {
    id: number;
    task_type: string;
    title: string;
    coin_reward: number;
    frequency: string;
    is_active: boolean;
    external_url: string | null;
  };
  can_claim: boolean;
  reason: string;
  last_claimed: string | null;
}

export interface ReferralStats {
  referral_code: string;
  monthly_successful_referrals: number;
  monthly_pending_referrals: number;
  monthly_coins_earned: number;
  monthly_remaining_slots: number;
  total_successful_referrals: number;
  total_pending_referrals: number;
  total_failed_referrals: number;
  total_coins_earned: number;
  max_referrals_per_month: number;
  reward_per_referral: number;
  system_active: boolean;
}
