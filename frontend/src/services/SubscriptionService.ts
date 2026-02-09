import { safePurchases } from '../utils/nativeModuleGuards';
import {
  getSubscriptionPlans,
  getSubscriptionStatus,
  restorePurchases as restorePurchasesAPI,
} from '../api/payment';
import { SubscriptionPlan, SubscriptionStatus } from '../types/payment';
import * as Sentry from '@sentry/react-native';
import { Platform } from 'react-native';

export interface SubscriptionResult {
  success: boolean;
  subscription?: SubscriptionStatus;
  error?: string;
}

export interface SubscriptionCallbacks {
  onSuccess?: (subscription: SubscriptionStatus) => void;
  onError?: (error: string) => void;
  onLoading?: (loading: boolean) => void;
}

export class SubscriptionService {
  /**
   * Get available subscription plans from the backend
   */
  static async getPlans(): Promise<SubscriptionPlan[]> {
    try {
      const response = await getSubscriptionPlans();
      return response.data || [];
    } catch (error) {
      console.error('Failed to fetch subscription plans:', error);
      Sentry.captureException(error, {
        extra: { context: 'getSubscriptionPlans' },
      });
      return [];
    }
  }

  /**
   * Get current user's subscription status
   */
  static async getStatus(): Promise<SubscriptionStatus | null> {
    try {
      const response = await getSubscriptionStatus();
      return response.data || null;
    } catch (error) {
      console.error('Failed to fetch subscription status:', error);
      Sentry.captureException(error, {
        extra: { context: 'getSubscriptionStatus' },
      });
      return null;
    }
  }

  /**
   * Check if user has an active subscription
   */
  static async hasActiveSubscription(): Promise<boolean> {
    const status = await this.getStatus();
    return status?.has_subscription ?? false;
  }

  /**
   * Purchase a subscription plan
   */
  static async purchaseSubscription(
    plan: SubscriptionPlan,
    callbacks?: SubscriptionCallbacks
  ): Promise<SubscriptionResult> {
    Sentry.startSpan(
      {
        name: 'subscription_purchase',
        op: 'purchase',
      },
      () => {}
    );

    Sentry.addBreadcrumb({
      category: 'subscription',
      message: 'Subscription purchase initiated',
      level: 'info',
      data: {
        plan_id: plan.id,
        plan_name: plan.name,
        price: plan.price,
        billing_period: plan.billing_period,
        revenuecat_product_id: plan.revenuecat_product_id,
      },
    });

    try {
      callbacks?.onLoading?.(true);

      // Check dev mode
      if (__DEV__) {
        const error = 'Subscriptions not available in development mode.';
        Sentry.captureMessage('Subscription blocked: Development mode', {
          level: 'warning',
          extra: { plan_id: plan.id },
        });
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Get RevenueCat offerings
      Sentry.addBreadcrumb({
        category: 'subscription',
        message: 'Fetching RevenueCat offerings',
        level: 'info',
        data: { looking_for: plan.revenuecat_product_id },
      });

      console.log('Looking for RevenueCat subscription:', plan.revenuecat_product_id);
      const offerings = await safePurchases.getOfferings();

      // Log offerings for debugging
      const offeringsDebugInfo = {
        has_current: !!offerings?.current,
        current_identifier: offerings?.current?.identifier,
        available_packages_count: offerings?.current?.availablePackages?.length || 0,
        available_package_ids:
          offerings?.current?.availablePackages?.map((p: any) => p.product?.identifier) || [],
      };

      console.log('RevenueCat offerings:', JSON.stringify(offeringsDebugInfo, null, 2));

      // Find the subscription package
      const targetPackage = offerings.current?.availablePackages?.find(
        (p: any) => p.product.identifier === plan.revenuecat_product_id
      );

      if (!targetPackage) {
        const error = 'Selected subscription plan is not available.';
        Sentry.captureMessage('Subscription failed: Package not found in RevenueCat', {
          level: 'error',
          extra: {
            plan_id: plan.id,
            revenuecat_product_id: plan.revenuecat_product_id,
            offerings_debug: offeringsDebugInfo,
          },
        });
        console.error('Subscription package not found in RevenueCat offerings');
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      Sentry.addBreadcrumb({
        category: 'subscription',
        message: 'Package found in offerings',
        level: 'info',
        data: {
          product_identifier: targetPackage.product?.identifier,
          product_price: targetPackage.product?.priceString,
        },
      });

      // Initiate RevenueCat purchase
      Sentry.addBreadcrumb({
        category: 'subscription',
        message: 'Initiating RevenueCat subscription purchase',
        level: 'info',
      });

      console.log('Initiating RevenueCat subscription purchase...');
      await safePurchases.purchasePackage(targetPackage);

      Sentry.addBreadcrumb({
        category: 'subscription',
        message: 'RevenueCat subscription purchase completed',
        level: 'info',
      });

      // Wait for webhook to process and then get updated status
      console.log('Waiting for subscription status update...');
      const subscriptionStatus = await this._waitForSubscriptionActive(
        plan.revenuecat_entitlement_id
      );

      if (subscriptionStatus?.has_subscription) {
        Sentry.addBreadcrumb({
          category: 'subscription',
          message: 'Subscription activated successfully',
          level: 'info',
          data: {
            plan_name: subscriptionStatus.plan_name,
            expires_at: subscriptionStatus.expires_at,
          },
        });
        callbacks?.onSuccess?.(subscriptionStatus);
        return { success: true, subscription: subscriptionStatus };
      } else {
        // Subscription might still be processing - check RevenueCat directly
        const customerInfo = await safePurchases.getCustomerInfo();
        const hasEntitlement = customerInfo?.entitlements?.active?.[plan.revenuecat_entitlement_id];

        if (hasEntitlement) {
          // Entitlement is active in RevenueCat, webhook might be delayed
          const status = await this.getStatus();
          if (status?.has_subscription) {
            callbacks?.onSuccess?.(status);
            return { success: true, subscription: status };
          }
        }

        const error = 'Subscription is being processed. Please check back shortly.';
        callbacks?.onError?.(error);
        return { success: false, error };
      }
    } catch (error) {
      let errorMessage = 'Subscription failed. Please try again.';
      let errorCategory = 'unknown';

      if (error instanceof Error) {
        if (error.message.includes('cancelled')) {
          errorMessage = 'Subscription was cancelled.';
          errorCategory = 'user_cancelled';
        } else if (error.message.includes('network')) {
          errorMessage = 'Network error. Please check your connection.';
          errorCategory = 'network';
        } else if (error.message.includes('billing')) {
          errorMessage = 'Billing error. Please check your payment method.';
          errorCategory = 'billing';
        }

        Sentry.captureException(error, {
          extra: {
            plan_id: plan.id,
            revenuecat_product_id: plan.revenuecat_product_id,
            error_category: errorCategory,
            error_message: error.message,
          },
          tags: {
            subscription_error_category: errorCategory,
          },
        });
      }

      callbacks?.onError?.(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      callbacks?.onLoading?.(false);
    }
  }

  /**
   * Restore purchases from RevenueCat and sync with backend
   */
  static async restorePurchases(callbacks?: SubscriptionCallbacks): Promise<SubscriptionResult> {
    try {
      callbacks?.onLoading?.(true);

      Sentry.addBreadcrumb({
        category: 'subscription',
        message: 'Restoring purchases',
        level: 'info',
      });

      // First restore from RevenueCat
      if (!__DEV__) {
        await safePurchases.restorePurchases();
      }

      // Then sync with backend
      const response = await restorePurchasesAPI();
      const result = response.data;

      if (result.restored) {
        const status = await this.getStatus();
        if (status?.has_subscription) {
          Sentry.addBreadcrumb({
            category: 'subscription',
            message: 'Purchases restored successfully',
            level: 'info',
            data: {
              subscriptions_count: result.subscriptions?.length || 0,
            },
          });
          callbacks?.onSuccess?.(status);
          return { success: true, subscription: status };
        }
      }

      return {
        success: false,
        error: result.message || 'No purchases found to restore.',
      };
    } catch (error) {
      const errorMessage = 'Failed to restore purchases. Please try again.';
      Sentry.captureException(error, {
        extra: { context: 'restorePurchases' },
      });
      callbacks?.onError?.(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      callbacks?.onLoading?.(false);
    }
  }

  /**
   * Wait for subscription to become active after purchase
   */
  private static async _waitForSubscriptionActive(
    entitlementId: string,
    maxAttempts: number = 10,
    initialDelay: number = 1000
  ): Promise<SubscriptionStatus | null> {
    Sentry.addBreadcrumb({
      category: 'subscription',
      message: 'Waiting for subscription activation',
      level: 'info',
      data: { entitlement_id: entitlementId, max_attempts: maxAttempts },
    });

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const status = await this.getStatus();

        Sentry.addBreadcrumb({
          category: 'subscription',
          message: `Subscription status check attempt ${attempt}`,
          level: 'info',
          data: {
            attempt,
            has_subscription: status?.has_subscription,
          },
        });

        if (status?.has_subscription) {
          return status;
        }

        if (attempt < maxAttempts) {
          const delay = Math.min(initialDelay * Math.pow(1.5, attempt - 1), 5000);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      } catch (error) {
        console.error(`Subscription status check failed on attempt ${attempt}:`, error);
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, initialDelay * 2));
        }
      }
    }

    return null;
  }

  /**
   * Format price for display
   */
  static formatPrice(plan: SubscriptionPlan): string {
    const periodLabels: Record<string, string> = {
      weekly: '/week',
      monthly: '/month',
      quarterly: '/quarter',
      yearly: '/year',
      lifetime: '',
    };
    return `${plan.currency === 'INR' ? '₹' : plan.currency}${plan.price}${periodLabels[plan.billing_period] || ''}`;
  }

  /**
   * Get platform string for API calls
   */
  static getPlatform(): 'ios' | 'android' {
    return Platform.OS === 'ios' ? 'ios' : 'android';
  }
}
