import React, { use, useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import CoinIcon from "../../assets/homeScreen/SingleCoin.svg";
import SecurePaymentBg from "../../assets/profilePage/SecurePaymentBg.svg";
import { getCoinPackages } from "../../api/payment";
import { PurchaseService, CoinPackage } from "../../services/PurchaseService";
import { typography } from "../../theme/typography";

interface CoinPurchaseComponentProps {
  fetchCallback: () => void;
  onPurchaseSuccess?: (
    coinAmount: number,
    price: number,
    currency: string
  ) => void;
}

const CoinPurchaseComponent: React.FC<CoinPurchaseComponentProps> = ({
  fetchCallback,
  onPurchaseSuccess,
}) => {
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    const result = await PurchaseService.purchaseCoinPackage(pkg, {
      onLoading: setLoading,
      onError: setError,
      onSuccess: (totalCoins, price, currency) => {
        // Trigger external success callback if provided
        if (onPurchaseSuccess) {
          onPurchaseSuccess(totalCoins, price, currency);
        }

        // Refresh coin balance
        fetchCallback();
      }
    });
  };
  return (
    <View style={styles.container}>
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
});

export default CoinPurchaseComponent;
