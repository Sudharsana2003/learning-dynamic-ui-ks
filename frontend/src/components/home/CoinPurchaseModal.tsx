import React, { useEffect, useState } from "react";
import { View, StyleSheet, Text, Pressable, ScrollView } from "react-native";
import Modal from "react-native-modal";
import CoinsPurchaseIcon from "../../assets/topBar/CoinsPurchaseIcon.svg";
import { typography } from "../../theme/typography";
import CoinPurchaseComponent from "components/common/CoinPurchaseComponent";
import CoinIcon from "../../assets/homeScreen/SingleCoin.svg";
import { getCoinBalance } from "api/coin";
import CloseIcon from "@assets/CloseIcon";
import { useTranslation } from "react-i18next";

interface CoinPurchaseModalProps {
  isVisible: boolean;
  onClose: () => void;
  fetchCallback: () => void;
  onPurchaseSuccess?: (
    coinAmount: number,
    price: number,
    currency: string
  ) => void;
}

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({
  isVisible,
  onClose,
  fetchCallback,
  onPurchaseSuccess,
}) => {
  const { t } = useTranslation();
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
    if (isVisible) {
      fetchUserBalance();
    }
  }, [isVisible]);

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.5}
      animationInTiming={300}
      animationOutTiming={300}
      style={styles.modal}
      accessibilityLabel={t("coin_purchase_modal.accessibility_label")}
    >
      <ScrollView style={styles.container}>
        {/* Close Button - Top Right */}
        <Pressable style={styles.closeButton} onPress={onClose}>
          <CloseIcon size={24} color="#FFFFFF" />
        </Pressable>

        {/* Header - Centered */}
        <View style={styles.header}>
          <CoinsPurchaseIcon width={24} height={24} />
          <View style={styles.balanceRow}>
            <Text style={typography.bodyText}>
              {t("coin_purchase_modal.title")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[typography.smallText, { color: "#929596" }]}>
                {t("coin_purchase_modal.balance")}{" "}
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
            {t("coin_purchase_modal.message")}
          </Text>
        </View>

        <CoinPurchaseComponent
          fetchCallback={fetchUserBalance}
          onPurchaseSuccess={onPurchaseSuccess}
        />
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
    right: 0,
    top: 0,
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
