import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from "react-native";
import Modal from "react-native-modal";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import {
  getCoinPackages,
  createPurchaseOrder,
  verifyPurchaseOrder,
} from "../../api/payment";
import { LinearGradient } from "expo-linear-gradient";

interface BuyCoinsModalProps {
  visible: boolean;
  episodeCost: any; // from parent
  userBalance: number; // from parent
  onClose: () => void;
  onPurchaseSuccess: () => void;
}

const BuyCoinsModal: React.FC<BuyCoinsModalProps> = ({
  visible,
  episodeCost,
  userBalance,
  onClose,
  onPurchaseSuccess,
}) => {
  const [packages, setPackages] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (visible) {
      setLoading(true);
      getCoinPackages()
        .then((res) => setPackages(res.data))
        .catch(() => setError("Failed to load packages"))
        .finally(() => setLoading(false));
    }
  }, [visible]);

  const handleBuy = async (pkg: any) => {
    setLoading(true);
    setError("");
    try {
      const orderRes = await createPurchaseOrder(pkg.id, "android");
      const orderId = orderRes.data.order_id;

      // TODO: Replace with real IAP SDK
      const receiptData = "test_receipt_data";

      const verifyRes = await verifyPurchaseOrder(orderId, receiptData);

      if (verifyRes.data.success) {
        onPurchaseSuccess();
        onClose();
      } else {
        setError("Verification failed: " + (verifyRes.data.error || ""));
      }
    } catch (e) {
      setError("Purchase failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      onSwipeComplete={() => {
        onClose();
        setError("");
      }}
      swipeDirection={["down"]}
      backdropOpacity={0.5}
      animationInTiming={500}
      animationOutTiming={500}
      style={{ justifyContent: "flex-end", margin: 0 }}
      accessibilityLabel="Purchase coin modal"
    >
      <View style={styles.container}>
        {/* Drag Handle */}
        <View style={styles.dragHandle} />
        <Text style={styles.title}>Buy Coins</Text>

        {/* Episode & Balance Info */}
        <View style={styles.infoRowWrapper}>
          <View style={[styles.infoRow, { marginRight: 20 }]}>
            <Text style={styles.infoLabel}>This Episode: </Text>
            <CoinIcon style={{ marginTop: 3 }} width={16} height={16} />
            <Text style={styles.infoValue}>{episodeCost}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Balance: </Text>
            <CoinIcon style={{ marginTop: 3 }} width={16} height={16} />
            <Text style={styles.infoValue}>{userBalance}</Text>
          </View>
        </View>

        {/* Loading/Error */}
        {loading && <Text style={styles.loading}>Loading...</Text>}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* Coin Packages Grid */}
        <FlatList
          data={packages}
          keyExtractor={(item) => item.id.toString()}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.packageWrapper} // wrapper controls spacing & width
              onPress={() => handleBuy(item)}
            >
              <LinearGradient
                colors={["#484445", "#8F8D83"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.packageCard}
              >
                <View style={styles.coinRow}>
                  <CoinIcon style={{ marginTop: 4 }} width={20} height={20} />
                  <Text style={styles.coinText}>{item.coins}</Text>
                  {item.bonus_coins ? (
                    <Text style={styles.bonusText}>+{item.bonus_coins}</Text>
                  ) : null}
                </View>
                <Text style={styles.priceText}>
                  {item.currency === "INR" ? "₹" : "$"} {item.price}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#1C1C1C",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: "70%",
  },
  dragHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#555",
    marginBottom: 12,
  },
  title: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 16,
  },
  infoRowWrapper: {
    flexDirection: "row",
    marginBottom: 16,
  },
  infoRow: { flexDirection: "row" },
  infoLabel: { color: "#fff", fontSize: 14, marginRight: 4 },
  infoValue: { color: "#fff", fontSize: 15, fontWeight: "bold", marginLeft: 4 },
  loading: {
    color: "#bbb",
    fontSize: 15,
    marginBottom: 8,
    textAlign: "center",
  },
  error: {
    color: "#E23D3D",
    fontSize: 15,
    marginBottom: 8,
  },
  row: {
    justifyContent: "space-between",
  },
  packageWrapper: {
    width: "48%",
    marginVertical: 2,
    marginHorizontal: 2,
  },
  packageCard: {
    borderRadius: 12,
    marginVertical: 2,
    padding: 8,
  },
  coinRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  coinText: { color: "#fff", fontSize: 18, fontWeight: "bold", marginLeft: 6 },
  bonusText: { color: "#fff", fontSize: 14, marginLeft: 6 },
  priceText: { color: "#fff", fontSize: 16, fontWeight: "500" },
});

export default BuyCoinsModal;
