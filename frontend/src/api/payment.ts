import apiClient from 'api/apiClient';
import type {
  SubscriptionStatus,
  ContentAccess,
  RestorePurchasesResponse,
  WeekendPassActiveResponse,
  CoinPackagesResponse,
} from '@/types/payment';
import type { AxiosRequestConfig } from 'axios';

// ============================================================================
// STORE PRODUCT TYPE
// ============================================================================

export interface StoreProduct {
  id: number;
  product_id: string;
  product_type: string;
  name: string;
  description: string;
  price: string;
  original_price: string | null;
  currency: string;
  discount_percent: number;
  platform_store_id: string;
  is_active: boolean;
  display_order: number;
  coin_config: {
    coins: number;
    bonus_coins: number;
    total_coins: number;
    for_new_users_only: boolean;
  } | null;
  subscription_config: {
    billing_period: string;
    monthly_coin_grant: number;
    ad_free: boolean;
    early_access: boolean;
    exclusive_content: boolean;
    revenuecat_entitlement_id: string;
  } | null;
  weekend_pass_config: {
    title_line1: string;
    title_line2: string;
    bonus_coins: number;
    unlimited_access: boolean;
    ad_free: boolean;
    availability_start_day: number;
    availability_end_day: number;
  } | null;
}

// ============================================================================
// PRODUCTS
// ============================================================================

// Get products by type (coin_package, subscription, episode_unlock, series_unlock, weekend_pass)
export const getProducts = (type?: string, config?: AxiosRequestConfig) =>
  apiClient.get<StoreProduct[]>(`/payments/products/${type ? `?type=${type}` : ''}`, config);

// Coin packages with new-user filtering (uses dedicated endpoint)
export const getCoinPackages = (config?: AxiosRequestConfig) =>
  apiClient.get<CoinPackagesResponse>('/payments/packages/', config);

// Subscription plans — transforms StoreProduct to SubscriptionPlan shape for compatibility
export const getSubscriptionPlans = async (config?: AxiosRequestConfig) => {
  const response = await getProducts('subscription', config);
  return {
    ...response,
    data: (response.data || []).map((sp: StoreProduct) => ({
      id: sp.id,
      name: sp.name,
      description: sp.description,
      price: sp.price,
      currency: sp.currency,
      billing_period: (sp.subscription_config?.billing_period || 'monthly') as
        | 'weekly'
        | 'monthly'
        | 'quarterly'
        | 'yearly'
        | 'lifetime',
      billing_period_display: sp.subscription_config?.billing_period || 'Monthly',
      monthly_coin_grant: sp.subscription_config?.monthly_coin_grant || 0,
      ad_free: sp.subscription_config?.ad_free || false,
      early_access: sp.subscription_config?.early_access || false,
      exclusive_content: sp.subscription_config?.exclusive_content || false,
      revenuecat_product_id: sp.platform_store_id,
      revenuecat_entitlement_id: sp.subscription_config?.revenuecat_entitlement_id || '',
      is_active: sp.is_active,
      platform_store_id: sp.platform_store_id,
    })),
  };
};

// ============================================================================
// PURCHASE VERIFICATION (unified — all product types)
// ============================================================================

export const verifyPurchase = (data: {
  platform_store_id: string;
  store_transaction_id: string;
  platform: string;
  episode_id?: number;
  show_id?: number;
}) =>
  apiClient.post<{
    success: boolean;
    order_id?: string;
    coins_granted?: number;
    new_balance?: number;
    already_completed?: boolean;
    package_type?: string;
    weekend_pass_id?: number;
    expires_at?: string;
    coins_credited?: number;
    subscription_id?: number;
  }>('/payments/verify/', data);

// Content purchase verify (same unified endpoint)
export const verifyContentPurchase = verifyPurchase;

// Weekend pass verify (same unified endpoint)
export const verifyWeekendPassPurchase = (data: {
  platform_store_id: string;
  store_transaction_id: string;
  platform: string;
}) => verifyPurchase(data);

// ============================================================================
// SUBSCRIPTION STATUS
// ============================================================================

export const getSubscriptionStatus = () =>
  apiClient.get<SubscriptionStatus>('/payments/subscriptions/status/');

export const checkContentAccess = () =>
  apiClient.get<ContentAccess>('/payments/subscriptions/access/');

export const restorePurchases = () =>
  apiClient.post<RestorePurchasesResponse>('/payments/subscriptions/restore/');

// ============================================================================
// WEEKEND PASS
// ============================================================================

export const getActiveWeekendOffer = () =>
  apiClient.get<WeekendPassActiveResponse>('/payments/weekend-pass/active/');

// ============================================================================
// DASHBOARD & HISTORY
// ============================================================================

export const getUserPaymentDashboard = () => apiClient.get('/payments/dashboard/');

export const getPurchaseHistory = (config?: AxiosRequestConfig) =>
  apiClient.get('/payments/history/', config);
