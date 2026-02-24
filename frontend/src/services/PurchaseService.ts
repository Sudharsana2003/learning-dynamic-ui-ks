import { safePurchases } from '../utils/nativeModuleGuards';
import { sanitizeForLogging } from '../utils/secureLogging';
import { createPurchaseOrder, checkPurchaseStatus } from '../api/payment';
import * as Sentry from '@sentry/react-native';

export interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: string;
  currency: string;
  description?: string;
  platform_store_id: string;
}

export interface PurchaseResult {
  success: boolean;
  totalCoins?: number;
  error?: string;
}

export interface PurchaseCallbacks {
  onSuccess?: (totalCoins: number, price: string, currency: string) => void;
  onError?: (error: string) => void;
  onLoading?: (loading: boolean) => void;
}

export class PurchaseService {
  static async purchaseCoinPackage(
    pkg: CoinPackage,
    callbacks?: PurchaseCallbacks
  ): Promise<PurchaseResult> {
    // Start Sentry transaction for purchase flow
    const transaction = Sentry.startSpan(
      {
        name: 'coin_purchase',
        op: 'purchase',
      },
      () => {}
    );

    Sentry.addBreadcrumb({
      category: 'purchase',
      message: 'Purchase initiated',
      level: 'info',
      data: {
        package_id: pkg.id,
        coins: pkg.coins,
        bonus_coins: pkg.bonus_coins,
        price: pkg.price,
        currency: pkg.currency,
        platform_store_id: pkg.platform_store_id,
      },
    });

    try {
      callbacks?.onLoading?.(true);

      // Step 1: Create order
      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Creating purchase order',
        level: 'info',
        data: { package_id: pkg.id },
      });

      console.log('Creating pending purchase order for package:', pkg.id);
      const orderResponse = await createPurchaseOrder(pkg.id, 'android');
      const orderId = orderResponse?.data?.id || orderResponse?.data?.order_id;

      if (!orderId) {
        const error = 'Failed to create purchase order. Please try again.';
        Sentry.captureMessage('Purchase failed: No order ID from backend', {
          level: 'error',
          extra: {
            package_id: pkg.id,
            response_data: orderResponse?.data,
            step: 'create_order',
          },
        });
        console.error('No order ID received from backend');
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Order created successfully',
        level: 'info',
        data: { order_id: orderId },
      });
      console.log('Created pending order:', orderId);

      // Step 2: Check dev mode
      if (__DEV__) {
        const error = 'Purchases not available in development mode.';
        Sentry.captureMessage('Purchase blocked: Development mode', {
          level: 'warning',
          extra: {
            package_id: pkg.id,
            order_id: orderId,
            platform_store_id: pkg.platform_store_id,
            coins: pkg.coins,
            price: pkg.price,
            step: 'dev_mode_check',
          },
        });
        console.log('RevenueCat purchase skipped in development mode');
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Step 3: Get RevenueCat offerings
      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Fetching RevenueCat offerings',
        level: 'info',
        data: { looking_for: pkg.platform_store_id },
      });

      console.log('Looking for RevenueCat package:', pkg.platform_store_id);
      const offerings = await safePurchases.getOfferings();

      // Log offerings details for debugging
      const offeringsDebugInfo = {
        has_current: !!offerings?.current,
        current_identifier: offerings?.current?.identifier,
        available_packages_count: offerings?.current?.availablePackages?.length || 0,
        available_package_ids:
          offerings?.current?.availablePackages?.map((p: any) => p.product?.identifier) || [],
        all_offering_ids: Object.keys(offerings?.all || {}),
      };

      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'RevenueCat offerings received',
        level: 'info',
        data: offeringsDebugInfo,
      });

      console.log('RevenueCat offerings:', JSON.stringify(offeringsDebugInfo, null, 2));

      const targetPackage = offerings.current?.availablePackages?.find(
        (p: any) => p.product.identifier === pkg.platform_store_id
      );

      if (!targetPackage) {
        const error = 'Selected coin package is not available.';
        Sentry.captureMessage('Purchase failed: Package not found in RevenueCat', {
          level: 'error',
          extra: {
            package_id: pkg.id,
            platform_store_id: pkg.platform_store_id,
            order_id: orderId,
            step: 'find_package',
            offerings_debug: offeringsDebugInfo,
          },
        });
        console.error('Package not found in RevenueCat offerings');
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Package found in offerings',
        level: 'info',
        data: {
          product_identifier: targetPackage.product?.identifier,
          product_price: targetPackage.product?.priceString,
        },
      });

      // Step 4: Initiate RevenueCat purchase
      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Initiating RevenueCat purchase',
        level: 'info',
      });

      console.log('Initiating RevenueCat purchase...');
      await safePurchases.purchasePackage(targetPackage);

      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'RevenueCat purchase completed, waiting for webhook',
        level: 'info',
        data: { order_id: orderId },
      });

      // Step 5: Wait for webhook verification
      console.log('Waiting for webhook verification...');
      const verificationResult = await this._waitForWebhookCompletion(orderId);

      if (verificationResult.success) {
        const totalCoins = pkg.coins + (pkg.bonus_coins || 0);
        Sentry.addBreadcrumb({
          category: 'purchase',
          message: 'Purchase completed successfully',
          level: 'info',
          data: {
            order_id: orderId,
            total_coins: totalCoins,
            price: pkg.price,
            currency: pkg.currency,
          },
        });
        callbacks?.onSuccess?.(totalCoins, pkg.price, pkg.currency);
        return { success: true, totalCoins };
      } else {
        const errorMsg = verificationResult.error || 'Verification failed';
        Sentry.captureMessage('Purchase failed: Webhook verification failed', {
          level: 'error',
          extra: {
            package_id: pkg.id,
            order_id: orderId,
            step: 'webhook_verification',
            verification_error: errorMsg,
          },
        });
        callbacks?.onError?.(errorMsg);
        return { success: false, error: errorMsg };
      }
    } catch (error) {
      let errorMessage = 'Purchase failed. Please try again.';
      let errorCategory = 'unknown';

      if (error instanceof Error) {
        if (error.message.includes('cancelled')) {
          errorMessage = 'Purchase was cancelled.';
          errorCategory = 'user_cancelled';
        } else if (error.message.includes('network')) {
          errorMessage = 'Network error. Please check your connection.';
          errorCategory = 'network';
        } else if (error.message.includes('billing')) {
          errorMessage = 'Billing error. Please check your payment method.';
          errorCategory = 'billing';
        }

        // Capture exception with full context
        Sentry.captureException(error, {
          extra: {
            package_id: pkg.id,
            platform_store_id: pkg.platform_store_id,
            coins: pkg.coins,
            price: pkg.price,
            error_category: errorCategory,
            error_message: error.message,
            step: 'purchase_flow',
          },
          tags: {
            purchase_error_category: errorCategory,
          },
        });
      } else {
        Sentry.captureMessage('Purchase failed with non-Error exception', {
          level: 'error',
          extra: {
            package_id: pkg.id,
            error: String(error),
          },
        });
      }

      callbacks?.onError?.(errorMessage);
      return { success: false, error: errorMessage };
    } finally {
      callbacks?.onLoading?.(false);
    }
  }

  private static async _waitForWebhookCompletion(
    orderId: string,
    maxAttempts: number = 15,
    initialDelay: number = 1000
  ): Promise<{ success: boolean; error?: string }> {
    Sentry.addBreadcrumb({
      category: 'purchase',
      message: 'Starting webhook polling',
      level: 'info',
      data: { order_id: orderId, max_attempts: maxAttempts },
    });

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const statusResponse = await checkPurchaseStatus(orderId);
        const orderStatus = statusResponse?.data?.status;

        Sentry.addBreadcrumb({
          category: 'purchase',
          message: `Webhook poll attempt ${attempt}`,
          level: 'info',
          data: {
            order_id: orderId,
            attempt,
            status: orderStatus,
          },
        });

        if (orderStatus === 'completed') {
          Sentry.addBreadcrumb({
            category: 'purchase',
            message: 'Webhook verification successful',
            level: 'info',
            data: { order_id: orderId, attempts_taken: attempt },
          });
          return { success: true };
        }

        if (orderStatus === 'failed') {
          const error = statusResponse?.data?.error_message || 'Purchase verification failed.';
          Sentry.addBreadcrumb({
            category: 'purchase',
            message: 'Webhook returned failed status',
            level: 'error',
            data: { order_id: orderId, error, attempt },
          });
          return { success: false, error };
        }

        if (attempt < maxAttempts) {
          const delay = Math.min(initialDelay * Math.pow(2, attempt - 1), 8000);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      } catch (error) {
        Sentry.addBreadcrumb({
          category: 'purchase',
          message: `Webhook poll error on attempt ${attempt}`,
          level: 'warning',
          data: {
            order_id: orderId,
            attempt,
            error: error instanceof Error ? error.message : String(error),
          },
        });

        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, initialDelay * 2));
        }
      }
    }

    Sentry.addBreadcrumb({
      category: 'purchase',
      message: 'Webhook polling exhausted',
      level: 'warning',
      data: { order_id: orderId, max_attempts: maxAttempts },
    });

    return {
      success: false,
      error: 'Purchase is taking longer than expected. Your coins will be credited shortly.',
    };
  }
}
