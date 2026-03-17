import apiClient from 'api/apiClient';
import type {
  SubscriptionPlan,
  SubscriptionStatus,
  ContentAccess,
  RestorePurchasesResponse,
  WeekendPassActiveResponse,
  WeekendPassVerifyResponse,
  CoinPackagesResponse,
} from '@/types/payment';
import type { AxiosRequestConfig } from 'axios';

// ============================================================================
// COIN PACKAGES
// ============================================================================

// Get available coin packages
export const getCoinPackages = (config?: AxiosRequestConfig) =>
  apiClient.get<CoinPackagesResponse>('/payments/packages/', config);

// Verify purchase with backend (client-side fallback for webhook)
export const verifyPurchase = (data: {
  platform_store_id: string;
  store_transaction_id: string;
  revenuecat_transaction_id?: string;
  platform: string;
}) =>
  apiClient.post<{
    success: boolean;
    coins_granted: number;
    new_balance: number;
    already_completed: boolean;
  }>('/payments/orders/verify/', data);

// Get user payment dashboard (coin balance, recent orders)
export const getUserPaymentDashboard = () => apiClient.get('/payments/dashboard/');

// Get purchase history
export const getPurchaseHistory = (config?: AxiosRequestConfig) =>
  apiClient.get('/payments/history/', config);

// ============================================================================
// SUBSCRIPTIONS
// ============================================================================

// Get available subscription plans
export const getSubscriptionPlans = () =>
  apiClient.get<SubscriptionPlan[]>('/payments/subscriptions/plans/');

// Get current user's subscription status
export const getSubscriptionStatus = () =>
  apiClient.get<SubscriptionStatus>('/payments/subscriptions/status/');

// Check content access (premium content)
export const checkContentAccess = () =>
  apiClient.get<ContentAccess>('/payments/subscriptions/access/');

// Restore purchases from RevenueCat
export const restorePurchases = () =>
  apiClient.post<RestorePurchasesResponse>('/payments/subscriptions/restore/');

// ============================================================================
// WEEKEND PASS
// ============================================================================

// Get active weekend pass offer and eligibility
export const getActiveWeekendOffer = () =>
  apiClient.get<WeekendPassActiveResponse>('/payments/weekend-pass/active/');

// Verify weekend pass purchase with backend
export const verifyWeekendPassPurchase = (data: {
  platform_store_id: string;
  store_transaction_id: string;
  revenuecat_transaction_id?: string;
  platform: string;
}) => apiClient.post<WeekendPassVerifyResponse>('/payments/weekend-pass/verify/', data);
