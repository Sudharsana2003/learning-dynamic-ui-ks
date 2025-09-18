/**
 * Payment Recovery Manager
 * 
 * Handles automatic payment recovery when app resumes from background.
 * Solves the issue where older devices lose payment state when routing
 * to external payment apps (Play Store, banking apps, etc.).
 */

import { AppState, AppStateStatus } from 'react-native';
import { safePurchases } from './nativeModuleGuards';
import { verifyPurchaseOrder } from '../api/payment';

export class PaymentStateManager {
  private static instance: PaymentStateManager;
  private appStateSubscription: any = null;
  private currentOrderId: string | null = null;

  static getInstance(): PaymentStateManager {
    if (!PaymentStateManager.instance) {
      PaymentStateManager.instance = new PaymentStateManager();
    }
    return PaymentStateManager.instance;
  }

  /**
   * Begin tracking a payment for potential recovery
   */
  startPayment(orderId: string) {
    this.currentOrderId = orderId;
    this.setupAppStateListener();
    console.log(`Started payment tracking for: ${orderId}`);
  }

  /**
   * Complete payment tracking and cleanup listeners
   */
  completePayment() {
    this.currentOrderId = null;
    this.cleanup();
    console.log('Payment completed, stopped tracking');
  }

  /**
   * Monitor app state changes to detect when user returns from external payment flows
   */
  private setupAppStateListener() {
    if (this.appStateSubscription) return; // Already listening

    this.appStateSubscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        if (nextAppState === 'active' && this.currentOrderId) {
          console.log('App resumed during payment, checking for completion...');
          setTimeout(() => this.checkPaymentStatus(), 1000);
        }
      }
    );
  }

  /**
   * Verify if payment was completed in external app by checking RevenueCat customer info
   */
  private async checkPaymentStatus() {
    if (!this.currentOrderId) return;

    try {
      // Get latest customer info from RevenueCat
      const customerInfo = await safePurchases.getCustomerInfo();
      const nonSubscriptions = customerInfo?.nonSubscriptions || {};
      
      // Check if there are any recent transactions
      const allTransactions = Object.values(nonSubscriptions).flat() as any[];
      
      if (allTransactions.length > 0) {
        // Get the most recent transaction
        const latestTransaction = allTransactions[0];
        const transactionId = latestTransaction.transactionIdentifier || 
                            latestTransaction.originalTransactionIdentifier;

        if (transactionId) {
          console.log('Found transaction during recovery, completing payment...');
          
          // Try to complete the payment
          const result = await verifyPurchaseOrder(this.currentOrderId, transactionId);
          
          if (result?.data?.success) {
            console.log('Payment recovery successful!');
            this.completePayment();
            
            // Show simple success message
            alert('Your purchase was completed successfully!');
          }
        }
      }
    } catch (error) {
      console.log('Payment recovery check failed:', error);
      // Fail silently - don't bother user unless necessary
    }
  }

  /**
   * Cleanup listeners
   */
  cleanup() {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
  }
}

export default PaymentStateManager;