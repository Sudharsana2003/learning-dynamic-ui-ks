import React, { useEffect, useState } from "react";
import { View, StyleSheet, Text, Pressable, ScrollView } from "react-native";
import Modal from "react-native-modal";
import Feather from "@expo/vector-icons/Feather";
import CoinsPurchaseIcon from "../../assets/topBar/CoinsPurchaseIcon.svg";
import { typography } from "../../theme/typography";
import CoinPurchaseComponent from "components/common/CoinPurchaseComponent";
import CoinIcon from "../../assets/homeScreen/SingleCoin.svg";
import { getCoinBalance } from "api/coin";

interface CoinPurchaseModalProps {
  visible: boolean;
  onClose: () => void;
}

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({
  visible,
  onClose,
}) => {
  const [userBalance, setUserBalance] = useState<number>(0);

  const fetchUserBalance = async () => {
    try {
      const response = await getCoinBalance();
      setUserBalance(response.data.balance || 0);
    } catch (error) {
      console.error("Failed to fetch user balance:", error);
    }
  };

  useEffect(() => {
    if (visible) {
      fetchUserBalance();
    }
  }, [visible]);

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.5}
      animationInTiming={300}
      animationOutTiming={300}
      style={styles.modal}
      accessibilityLabel="Purchase coin modal"
    >
      <ScrollView style={styles.container}>
        {/* Close Button - Top Right */}
        <Pressable style={styles.closeButton} onPress={onClose}>
          <Feather name="x" size={24} color="#FFFFFF" />
        </Pressable>

        {/* Header - Centered */}
        <View style={styles.header}>
          <CoinsPurchaseIcon width={24} height={24} />
          <View style={styles.balanceRow}>
            <Text style={typography.bodyText}>Buy Coins</Text>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[typography.smallText, { color: "#929596" }]}>
                Balance:{" "}
              </Text>
              <CoinIcon width={16} height={16} />
              <Text
                style={[
                  typography.smallText,
                  { color: "#929596", marginLeft: 2 },
                ]}
              >
                {userBalance}
              </Text>
            </View>
          </View>
        </View>

        {/* Balance */}

        <View style={styles.messageContainer}>
          <Text style={styles.messageText}>
            Buy coins to watch your favorite series
          </Text>
        </View>

        <CoinPurchaseComponent fetchCallback={fetchUserBalance}/>
      </ScrollView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "center",
    alignItems: "center",
    margin: 20,
  },
  container: {
    backgroundColor: "#212121",
    borderRadius: 8,
    padding: 16,
    width: "100%",
    maxHeight: "80%",
    borderWidth: 3,
    borderColor: "#5C5C5C",
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 8,
    gap: 8,
  },
  closeButton: {
    position: "absolute",
    right: 5,
  },
  balanceRow: {
    flexDirection: "column",
    alignItems: "flex-start",
    marginBottom: 16,
    gap: 4,
  },
  balanceLabel: {
    ...typography.smallText,
    color: "#929596",
    fontSize: 14,
  },
  balanceValue: {
    ...typography.smallText,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  messageContainer: {
    backgroundColor: "#CF2E4E",
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  messageText: {
    ...typography.bodyText,
    color: "#FFFFFF",
    textAlign: "center",
    fontSize: 16,
    fontWeight: "500",
  },
});

export default CoinPurchaseModal;
