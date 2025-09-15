import React, { use, useEffect, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  ScrollView,
} from "react-native";
import { safePurchases } from "../../utils/nativeModuleGuards";
import { LinearGradient } from "expo-linear-gradient";
import CoinIcon from "../../assets/homeScreen/SingleCoin.svg";
import SecurePaymentBg from "../../assets/profilePage/SecurePaymentBg.svg";
import {
  getCoinPackages,
  createPurchaseOrder,
  verifyPurchaseOrder,
} from "../../api/payment";
import { typography } from "../../theme/typography";
import CelebrationIcon from "../../assets/profilePage/Celebration.svg";

interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: number;
  currency: string;
  description?: string;
  platform_store_id: string; // RevenueCat product identifier
}

interface CoinPurchaseComponentProps {
  fetchCallback: () => void;
}

const CoinPurchaseComponent: React.FC<CoinPurchaseComponentProps> = ({ fetchCallback }) => {
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchasedPackage, setPurchasedPackage] = useState<CoinPackage | null>(
    null
  );
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [toastOpacity] = useState(new Animated.Value(0));
  const fetchCoinPackages = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCoinPackages();
      setCoinPackages(response.data);
    } catch (error) {
      console.error("Failed to fetch coin packages:", error);
      setError("Failed to load coin packages");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchCoinPackages();
  }, []);

  const handlePurchase = async (pkg: CoinPackage) => {
    try {
      setLoading(true);
      setError(null);
      
      // Step 1: Create purchase order in backend
      console.log("Creating purchase order for package:", pkg.id);
      const orderResponse = await createPurchaseOrder(pkg.id, "android");
      
      // Robust order ID extraction with multiple fallbacks
      const orderId = orderResponse?.data?.id || orderResponse?.data?.order_id;
      console.log("Order response:", orderResponse?.data);
      console.log("Extracted order ID:", orderId);
      
      if (!orderId) {
        console.error("No order ID received from backend");
        setError("Failed to create purchase order. Please try again.");
        setLoading(false);
        return;
      }

      // Step 2: RevenueCat purchase flow (skip in development/Expo Go)
      if (__DEV__) {
        console.log("RevenueCat purchase skipped in development mode (Expo Go)");
        setError("Purchases are not available in development mode. Please test on a production build.");
        setLoading(false);
        return;
      }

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
        setError("Selected coin package is not available for purchase.");
        setLoading(false);
        return;
      }

      console.log("Found target package:", targetPackage);

      // Step 3: Execute RevenueCat purchase
      const purchaseResult = await safePurchases.purchasePackage(targetPackage);
      console.log("RevenueCat purchase result:", purchaseResult);

      // Step 4: Extract receipt data with comprehensive fallbacks
      const receiptData = 
        purchaseResult?.transaction?.transactionIdentifier || 
        purchaseResult?.transaction?.productIdentifier ||
        purchaseResult?.customerInfo?.originalPurchaseDate ||
        purchaseResult?.customerInfo?.requestDate ||
        `fallback_transaction_${orderId}_${Date.now()}`;

      console.log("Final receipt data:", receiptData);

      // Validate receipt data
      if (!receiptData || typeof receiptData !== 'string' || receiptData.trim().length === 0) {
        console.error("Invalid receipt data extracted");
        setError("Could not get valid purchase receipt. Please contact support.");
        setLoading(false);
        return;
      }

      // Step 5: Verify purchase with backend
      console.log("Verifying purchase - Order ID:", orderId, "Receipt:", receiptData);
      const verifyResponse = await verifyPurchaseOrder(orderId, receiptData);
      console.log("Verification response:", verifyResponse?.data);

      if (verifyResponse?.data?.success) {
        // Step 6: Success handling
        console.log("Purchase verification successful!");
        setPurchasedPackage(pkg);
        
        // Show success toast
        setShowSuccessToast(true);
        
        // Animate toast in
        Animated.timing(toastOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();

        // Hide toast after 3 seconds and close modal
        setTimeout(() => {
          Animated.timing(toastOpacity, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }).start(() => {
            setShowSuccessToast(false);
            setPurchasedPackage(null);
          });
        }, 3000);
        
        // Refresh coin balance
        fetchCallback();
      } else {
        console.error("Purchase verification failed:", verifyResponse?.data);
        setError(verifyResponse?.data?.error || "Purchase verification failed. Please contact support.");
      }
    } catch (error) {
      console.error("Purchase failed with error:", error);
      
      // Enhanced error handling
      let errorMessage = "Purchase failed. Please try again.";
      
      if (error instanceof Error) {
        if (error.message.includes('network') || error.message.includes('timeout')) {
          errorMessage = "Network error. Please check your connection and try again.";
        } else if (error.message.includes('cancelled') || error.message.includes('user')) {
          errorMessage = "Purchase was cancelled.";
        } else if (error.message.includes('billing')) {
          errorMessage = "Billing error. Please check your payment method.";
        }
      }
      
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };
  return (
    <View style={styles.container}>
      {/* Success Toast - Positioned within modal */}
      {showSuccessToast && (
        <Animated.View
          style={[
            styles.successToast,
            {
              opacity: toastOpacity,
              transform: [
                {
                  translateY: toastOpacity.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-50, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Text style={[typography.smallText, styles.successToastText]}>
            Purchase Successful!
            <CelebrationIcon />
          </Text>
          <Text style={[typography.smallText, styles.successToastSubtext]}>
            {purchasedPackage
              ? `You've successfully purchased ${
                  purchasedPackage.coins + (purchasedPackage.bonus_coins || 0)
                } coins for ${purchasedPackage.currency === "INR" ? "₹" : "$"}${
                  purchasedPackage.price
                }`
              : "You've successfully purchased coins!"}
          </Text>
        </Animated.View>
      )}
      {/* Loading/Error States */}
      {loading && (
        <View style={styles.loadingContainer}>
          <Text style={[typography.bodyText]}>Loading packages...</Text>
        </View>
      )}

      {error && (
        <View style={styles.errorContainer}>
          <Text style={[typography.smallText, styles.errorText]}>{error}</Text>
        </View>
      )}

      {/* Coin Packages */}
      <ScrollView showsVerticalScrollIndicator={false}>
        {coinPackages.map((pkg) => (
          <Pressable
            key={pkg.id}
            onPress={() => handlePurchase(pkg)}
            disabled={loading}
          >
            <LinearGradient
              colors={["#FFE99E", "#FED974"]}
              style={styles.packageItem}
            >
              <View style={styles.coinIcon}>
                <CoinIcon width={40} height={40} />
              </View>

              <View style={styles.packageContent}>
                <View style={styles.packageHeader}>
                  <Text style={[typography.bodyText, styles.coinAmount]}>
                    {pkg.coins} coins
                  </Text>
                  <Text style={[typography.bodyText, styles.price]}>
                    {pkg.currency === "INR" ? "₹" : "$"}
                    {pkg.price}
                  </Text>
                </View>

                <View style={styles.packageDetails}>
                  {pkg.bonus_coins && (
                    <Text style={[typography.bodyText, styles.bonusText]}>
                      + {pkg.bonus_coins} bonus coins
                    </Text>
                  )}
                  <Text style={[typography.bodyText, styles.pricePerCoin]}>
                    {pkg.currency === "INR" ? "₹" : "$"}
                    {(pkg.price / (pkg.coins + (pkg.bonus_coins || 0))).toFixed(
                      2
                    )}
                    /coin
                  </Text>
                </View>
              </View>
            </LinearGradient>
          </Pressable>
        ))}

        {/* Secure Payment Section */}
        <View style={styles.securePaymentContainer}>
          <SecurePaymentBg width="100%" height={150} />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#212121",
    height: "100%",
    width: "100%",
  },
  loadingContainer: {
    padding: 20,
    alignItems: "center",
  },
  errorContainer: {
    padding: 10,
    backgroundColor: "#ff444420",
    borderRadius: 8,
    marginBottom: 10,
  },
  errorText: {
    color: "#ff4444",
    textAlign: "center",
  },

  packageItem: {
    width: "100%",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#929596",
    padding: 14,
    flexDirection: "row",
    marginBottom: 12,
  },
  coinIcon: {
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  packageContent: {
    flex: 1,
  },
  packageHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  coinAmount: {
    color: "#5D3208",
  },
  price: {
    color: "#5D3208",
  },
  packageDetails: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  bonusText: {
    color: "#8B4513",
  },
  pricePerCoin: {
    color: "#5D3208",
  },
  securePaymentContainer: {
    alignItems: "center",
    overflow: "hidden",
    marginBottom: 16,
  },
  purchaseButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
  },
  successToast: {
    position: "absolute",
    bottom: 80,
    left: 20,
    right: 20,
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    zIndex: 9999,
  },
  successToastText: {
    fontSize: 16,
    marginBottom: 4,
    color: "#0D8C3E",
  },
  successToastSubtext: {
    fontSize: 14,
    opacity: 0.9,
    color: "#000",
  },
});

export default CoinPurchaseComponent;
