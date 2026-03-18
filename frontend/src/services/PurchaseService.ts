import { Platform } from 'react-native';
import { safePurchases } from '../utils/nativeModuleGuards';
import { verifyPurchase } from '../api/payment';
import * as Sentry from '@sentry/react-native';

export interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: string;
  currency: string;
  description?: string;
  platform_store_id: string;
  for_new_users_only?: boolean;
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

      // Step 1: Dev mode check (before any network calls)
      if (__DEV__) {
        const error = 'Purchases not available in development mode.';
        Sentry.captureMessage('Purchase blocked: Development mode', {
          level: 'warning',
          extra: {
            package_id: pkg.id,
            platform_store_id: pkg.platform_store_id,
            step: 'dev_mode_check',
          },
        });
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Step 2: Get RevenueCat offerings
      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Fetching RevenueCat offerings',
        level: 'info',
        data: { looking_for: pkg.platform_store_id },
      });

      console.log('Looking for RevenueCat package:', pkg.platform_store_id);
      const offerings = await safePurchases.getOfferings();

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
            step: 'find_package',
            offerings_debug: offeringsDebugInfo,
          },
        });
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Step 3: Initiate RevenueCat purchase (no pre-order needed)
      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Initiating RevenueCat purchase',
        level: 'info',
      });

      console.log('Initiating RevenueCat purchase...');
      const purchaseResult = await safePurchases.purchasePackage(targetPackage);

      // Step 4: Extract transaction IDs from purchase result
      const storeTransactionId = purchaseResult?.transaction?.transactionIdentifier || '';

      Sentry.addBreadcrumb({
        category: 'purchase',
        message: 'Purchase completed, verifying with backend',
        level: 'info',
        data: {
          store_transaction_id: storeTransactionId,
          product_identifier: purchaseResult?.productIdentifier,
        },
      });

      if (!storeTransactionId) {
        // Purchase succeeded on store but we couldn't get transaction ID.
        // Webhook will handle it.
        const error = 'Purchase processing. Your coins will be credited shortly.';
        Sentry.captureMessage('Purchase: No transaction ID from RevenueCat result', {
          level: 'warning',
          extra: { package_id: pkg.id },
        });
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Step 5: Verify with backend (immediate, no polling)
      // Webhook may have already credited coins — this call is idempotent
      console.log('Verifying purchase with backend...');
      const verifyResponse = await verifyPurchase({
        platform_store_id: pkg.platform_store_id,
        store_transaction_id: storeTransactionId,
        platform: Platform.OS,
      });

      const totalCoins = pkg.coins + (pkg.bonus_coins || 0);

      if (verifyResponse?.data?.success) {
        Sentry.addBreadcrumb({
          category: 'purchase',
          message: 'Purchase verified successfully',
          level: 'info',
          data: {
            coins_granted: verifyResponse.data.coins_granted,
            new_balance: verifyResponse.data.new_balance,
            already_completed: verifyResponse.data.already_completed,
          },
        });
        callbacks?.onSuccess?.(totalCoins, pkg.price, pkg.currency);
        return { success: true, totalCoins };
      } else {
        // Verify failed but purchase succeeded — webhook will handle it
        const errorMsg = 'Purchase processing. Your coins will be credited shortly.';
        Sentry.captureMessage('Purchase: Backend verification returned failure', {
          level: 'warning',
          extra: {
            package_id: pkg.id,
            store_transaction_id: storeTransactionId,
            response: verifyResponse?.data,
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
}
