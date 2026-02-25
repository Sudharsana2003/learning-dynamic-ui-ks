import apiClient from 'api/apiClient';
import type {
  SubscriptionPlan,
  SubscriptionStatus,
  ContentAccess,
  RestorePurchasesResponse,
} from '@/types/payment';
import type { AxiosRequestConfig } from 'axios';

// ============================================================================
// COIN PACKAGES
// ============================================================================

// Get available coin packages
export const getCoinPackages = (config?: AxiosRequestConfig) =>
  apiClient.get('/payments/packages/', config);

// Create a new purchase order
export const createPurchaseOrder = (package_id: number, platform: string) =>
  apiClient.post('/payments/orders/create/', {
    package_id,
    platform,
  });

// Check purchase order status (for webhook completion polling)
export const checkPurchaseStatus = (order_id: string) =>
  apiClient.get(`/payments/orders/${order_id}/status/`);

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
