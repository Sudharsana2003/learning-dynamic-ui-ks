import { Platform } from 'react-native';
import { safePurchases } from '../utils/nativeModuleGuards';
import { verifyContentPurchase } from '../api/payment';
import * as Sentry from '@sentry/react-native';

export interface ContentPurchaseResult {
  success: boolean;
  packageType?: 'episode' | 'series';
  error?: string;
}

export class ContentPurchaseService {
  /**
   * Purchase a content package (episode or series unlock) via RevenueCat.
   * Falls back gracefully if RevenueCat is unavailable (dev mode).
   */
  static async purchaseContent(params: {
    platformStoreId: string;
    episodeId?: number;
    showId?: number;
  }): Promise<ContentPurchaseResult> {
    const { platformStoreId, episodeId, showId } = params;

    Sentry.addBreadcrumb({
      category: 'content_purchase',
      message: 'Content purchase initiated',
      level: 'info',
      data: { platformStoreId, episodeId, showId },
    });

    try {
      // Dev mode: block purchases
      if (__DEV__) {
        const error = 'Purchases not available in development mode.';
        Sentry.captureMessage('Content purchase blocked: Development mode', {
          level: 'warning',
          extra: { platformStoreId },
        });
        return { success: false, error };
      }

      // Step 1: Get RevenueCat offerings
      const offerings = await safePurchases.getOfferings();

      const targetPackage = offerings.current?.availablePackages?.find(
        (p: any) => p.product.identifier === platformStoreId
      );

      if (!targetPackage) {
        const error = 'Selected package is not available in the store.';
        Sentry.captureMessage('Content purchase: Package not found in RevenueCat', {
          level: 'error',
          extra: { platformStoreId },
        });
        return { success: false, error };
      }

      // Step 2: Set subscriber attributes so webhook can identify episode/show
      await safePurchases.setAttributes({
        pending_episode_id: episodeId ? String(episodeId) : null,
        pending_show_id: showId ? String(showId) : null,
        pending_store_id: platformStoreId,
      });

      // Step 3: Initiate RevenueCat purchase
      const purchaseResult = await safePurchases.purchasePackage(targetPackage);
      const storeTransactionId = purchaseResult?.transaction?.transactionIdentifier || '';

      if (!storeTransactionId) {
        const error = 'Purchase processing. Your content will be unlocked shortly.';
        return { success: false, error };
      }

      // Step 4: Verify with backend
      const verifyResponse = await verifyContentPurchase({
        platform_store_id: platformStoreId,
        store_transaction_id: storeTransactionId,
        platform: Platform.OS,
        episode_id: episodeId,
        show_id: showId,
      });

      if (verifyResponse?.data?.success) {
        // Clear pending attributes after successful verification
        await safePurchases.setAttributes({
          pending_episode_id: null,
          pending_show_id: null,
          pending_store_id: null,
        });

        Sentry.addBreadcrumb({
          category: 'content_purchase',
          message: 'Content purchase verified',
          level: 'info',
          data: {
            order_id: verifyResponse.data.order_id,
            package_type: verifyResponse.data.package_type,
          },
        });
        return {
          success: true,
          packageType: verifyResponse.data.package_type as 'episode' | 'series',
        };
      } else {
        // Client verify failed — webhook will use subscriber attributes to complete
        return {
          success: false,
          error: 'Purchase processing. Your content will be unlocked shortly.',
        };
      }
    } catch (error) {
      let errorMessage = 'Purchase failed. Please try again.';

      if (error instanceof Error) {
        if (error.message.includes('cancelled')) {
          errorMessage = 'Purchase was cancelled.';
        } else if (error.message.includes('network')) {
          errorMessage = 'Network error. Please check your connection.';
        }

        Sentry.captureException(error, {
          extra: { platformStoreId, episodeId, showId },
          tags: { purchase_type: 'content' },
        });
      }

      return { success: false, error: errorMessage };
    }
  }
}
