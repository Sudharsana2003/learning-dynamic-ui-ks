import { safePurchases } from "../utils/nativeModuleGuards";
import { sanitizeForLogging } from "../utils/secureLogging";
import {
  createPurchaseOrder,
  checkPurchaseStatus,
} from "../api/payment";

export interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: number;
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
  onSuccess?: (totalCoins: number, price: number, currency: string) => void;
  onError?: (error: string) => void;
  onLoading?: (loading: boolean) => void;
}

export class PurchaseService {
  static async purchaseCoinPackage(
    pkg: CoinPackage,
    callbacks?: PurchaseCallbacks
  ): Promise<PurchaseResult> {
    try {
      callbacks?.onLoading?.(true);

      console.log("Creating pending purchase order for package:", pkg.id);
      const orderResponse = await createPurchaseOrder(pkg.id, "android");
      const orderId = orderResponse?.data?.id || orderResponse?.data?.order_id;

      if (!orderId) {
        console.error("No order ID received from backend");
        const error = "Failed to create purchase order. Please try again.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      console.log("Created pending order:", orderId);

      if (__DEV__) {
        console.log("RevenueCat purchase skipped in development mode");
        const error = "Purchases not available in development mode.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      console.log("Looking for RevenueCat package:", pkg.platform_store_id);
      const offerings = await safePurchases.getOfferings();
      
      const targetPackage = offerings.current?.availablePackages?.find(
        (p: any) => p.product.identifier === pkg.platform_store_id
      );

      if (!targetPackage) {
        console.error("Package not found in RevenueCat offerings");
        const error = "Selected coin package is not available.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      console.log("Initiating RevenueCat purchase...");
      await safePurchases.purchasePackage(targetPackage);

      console.log("Waiting for webhook verification...");
      const verificationResult = await this._waitForWebhookCompletion(orderId);

      if (verificationResult.success) {
        const totalCoins = pkg.coins + (pkg.bonus_coins || 0);
        callbacks?.onSuccess?.(totalCoins, pkg.price, pkg.currency);
        return { success: true, totalCoins };
      } else {
        const errorMsg = verificationResult.error || "Verification failed";
        callbacks?.onError?.(errorMsg);
        return { success: false, error: errorMsg };
      }

    } catch (error) {
      let errorMessage = "Purchase failed. Please try again.";

      if (error instanceof Error) {
        if (error.message.includes("cancelled")) {
          errorMessage = "Purchase was cancelled.";
        } else if (error.message.includes("network")) {
          errorMessage = "Network error. Please check your connection.";
        } else if (error.message.includes("billing")) {
          errorMessage = "Billing error. Please check your payment method.";
        }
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
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const statusResponse = await checkPurchaseStatus(orderId);
        const orderStatus = statusResponse?.data?.status;

        if (orderStatus === "completed") {
          return { success: true };
        }

        if (orderStatus === "failed") {
          const error = statusResponse?.data?.error_message || "Purchase verification failed.";
          return { success: false, error };
        }

        if (attempt < maxAttempts) {
          const delay = Math.min(initialDelay * Math.pow(2, attempt - 1), 8000);
          await new Promise(resolve => setTimeout(resolve, delay));
        }

      } catch (error) {
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, initialDelay * 2));
        }
      }
    }

    return {
      success: false,
      error: "Purchase is taking longer than expected. Your coins will be credited shortly."
    };
  }
}
