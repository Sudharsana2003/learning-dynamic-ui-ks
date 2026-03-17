/**
 * Payment and Subscription Types
 * API response types for payment integration and RevenueCat subscriptions.
 */

import { CoinPackage } from '@/services/PurchaseService';

// ============================================================================
// SUBSCRIPTION TYPES
// ============================================================================

/**
 * Subscription plan from API.
 * Used for purchase flow via SubscriptionService.purchaseSubscription().
 */
export interface SubscriptionPlan {
  id: number;
  name: string;
  description: string;
  price: string;
  currency: string;
  billing_period: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'lifetime';
  billing_period_display: string;
  monthly_coin_grant: number;
  ad_free: boolean;
  early_access: boolean;
  exclusive_content: boolean;
  revenuecat_product_id: string;
  revenuecat_entitlement_id: string;
  is_active: boolean;
}

/**
 * Current user's subscription status.
 */
export interface SubscriptionStatus {
  has_subscription: boolean;
  subscription_id: number | null;
  plan_name: string | null;
  plan_id: number | null;
  status: 'active' | 'cancelled' | 'expired' | 'paused' | 'grace_period' | null;
  started_at: string | null;
  expires_at: string | null;
  days_remaining: number;
  auto_renew: boolean;
  benefits: {
    ad_free: boolean;
    early_access: boolean;
    exclusive_content: boolean;
    monthly_coin_grant: number;
  } | null;
}

/**
 * Content access check response for premium content.
 */
export interface ContentAccess {
  has_access: boolean;
  access_type: 'subscription' | null;
  plan_name: string | null;
  expires_at: string | null;
}

/**
 * Response from restore purchases API.
 */
export interface RestorePurchasesResponse {
  restored: boolean;
  message: string;
  subscriptions: Array<{
    plan_name: string;
    expires_at: string;
  }>;
  non_subscriptions: Array<{
    product_id: string;
    purchase_date: string;
  }>;
}

// ============================================================================
// WEEKEND PASS TYPES
// ============================================================================

/**
 * Weekend pass offer from API.
 * Admin-configurable, recurs every weekend.
 */
export interface WeekendPassOffer {
  id: number;
  name: string;
  description: string;
  title_line1: string;
  title_line2: string;
  icon_url: string;
  price: string;
  original_price: string;
  currency: string;
  discount_percentage: number;
  bonus_coins: number;
  unlimited_access: boolean;
  ad_free: boolean;
  platform_store_id: string;
  is_active: boolean;
  availability_start_day: number;
  availability_end_day: number;
  availability_start_day_name: string;
  availability_end_day_name: string;
}

/**
 * Response from GET /payments/weekend-pass/active/
 */
export interface WeekendPassActiveResponse {
  feature_enabled: boolean;
  offer: WeekendPassOffer | null;
  eligible: boolean;
  already_purchased: boolean;
  has_subscription: boolean;
  in_availability_window: boolean;
  active_pass?: {
    id: number;
    expires_at: string;
    coins_credited: number;
    offer_name: string | null;
  };
}

/**
 * Response from POST /payments/weekend-pass/verify/
 */
export interface WeekendPassVerifyResponse {
  success: boolean;
  weekend_pass_id?: number;
  expires_at?: string;
  coins_credited?: number;
  already_completed?: boolean;
  error?: string;
}

export interface CoinPackagesResponse {
  is_new_user: boolean;
  new_user_validity_days: number;
  packages: CoinPackage[];
}
