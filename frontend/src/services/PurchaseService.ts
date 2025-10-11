import { safePurchases } from "../utils/nativeModuleGuards";
import { sanitizeForLogging } from '../utils/secureLogging';
import {
  createPurchaseOrder,
  verifyPurchaseOrder,
} from "../api/payment";

export interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: number;
  currency: string;
  description?: string;
  platform_store_id: string; // RevenueCat product identifier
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
  /**
   * Centralized coin package purchase logic
   * Handles RevenueCat integration, backend verification, and error categorization
   */
  static async purchaseCoinPackage(
    pkg: CoinPackage,
    callbacks?: PurchaseCallbacks
  ): Promise<PurchaseResult> {
    try {
      callbacks?.onLoading?.(true);

      // Step 1: Create purchase order record in backend
      console.log("Creating purchase order for package:", pkg.id);
      const orderResponse = await createPurchaseOrder(pkg.id, "android");

      // Extract order ID from backend response
      const orderId = orderResponse?.data?.id || orderResponse?.data?.order_id;
      console.log("Order response:", sanitizeForLogging(orderResponse?.data));
      console.log("Extracted order ID:", orderId);

      if (!orderId) {
        console.error("No order ID received from backend");
        const error = "Failed to create purchase order. Please try again.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Step 2: RevenueCat purchase flow (skip in development/Expo Go)
      if (__DEV__) {
        console.log("RevenueCat purchase skipped in development mode (Expo Go)");
        const error = "Purchases are not available in development mode. Please test on a production build.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Find the matching RevenueCat package for purchase
      const productIdentifier = pkg.platform_store_id;
      console.log("Looking for product identifier:", productIdentifier);

      const offerings = await safePurchases.getOfferings();
      console.log("RevenueCat offerings:", offerings);

      let targetPackage = null;
      if (offerings.current && offerings.current.availablePackages) {
        targetPackage = offerings.current.availablePackages.find(
          (p: any) => p.product.identifier === productIdentifier
        );
      }

      if (!targetPackage) {
        console.error("Package not found in RevenueCat offerings");
        const error = "Selected coin package is not available for purchase.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      console.log("Found target package:", targetPackage);

      // Execute purchase through RevenueCat (handles App Store/Play Store verification)
      const purchaseResult = await safePurchases.purchasePackage(targetPackage);
      console.log("RevenueCat purchase result:", purchaseResult);

      // Extract transaction identifier for backend completion
      const transactionId =
        purchaseResult?.transaction?.transactionIdentifier ||
        `rc_transaction_${orderId}_${Date.now()}`;

      console.log("RevenueCat transaction ID:", transactionId);
      console.log("Full transaction data:", purchaseResult?.transaction);

      // Validate transaction identifier exists
      if (
        !transactionId ||
        typeof transactionId !== "string" ||
        transactionId.trim().length === 0
      ) {
        console.error("Invalid transaction ID extracted");
        const error = "Could not get valid transaction ID. Please contact support.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }

      // Request coin grant from backend using transaction ID
      console.log(
        "Requesting coin grant - Order ID:",
        orderId,
        "Transaction ID:",
        transactionId
      );
      const verifyResponse = await verifyPurchaseOrder(orderId, transactionId);
      console.log("Backend response:", sanitizeForLogging(verifyResponse?.data));

      if (verifyResponse?.data?.success) {
        // Handle successful coin grant
        console.log("Coin grant successful!");

        // Calculate total coins including bonus
        const totalCoins = pkg.coins + (pkg.bonus_coins || 0);

        // Trigger success callback
        callbacks?.onSuccess?.(totalCoins, pkg.price, pkg.currency);

        return { 
          success: true, 
          totalCoins 
        };
      } else {
        console.error("Coin grant failed:", sanitizeForLogging(verifyResponse?.data));
        const error = verifyResponse?.data?.error || "Failed to grant coins. Please contact support.";
        callbacks?.onError?.(error);
        return { success: false, error };
      }
    } catch (error) {
      console.error("Purchase process failed:", error);

      // Categorize errors for user-friendly messages
      let errorMessage = "Purchase failed. Please try again.";

      if (error instanceof Error) {
        if (
          error.message.includes("network") ||
          error.message.includes("timeout")
        ) {
          errorMessage = "Network error. Please check your connection and try again.";
        } else if (
          error.message.includes("cancelled") ||
          error.message.includes("user")
        ) {
          errorMessage = "Purchase was cancelled.";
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
}