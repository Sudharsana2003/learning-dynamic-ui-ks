import React, { useEffect, useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import Modal from "react-native-modal";
import LottieView from "lottie-react-native";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import { typography } from "../../theme/typography";
import RightFullArrowIcon from "@assets/videoPlayer/RightFullArrowIcon.svg";
interface UnlockSuccessModalProps {
  visible: boolean;
  episode?: { name?: string; title?: string } | null;
  coinsSpent: number; // coins deducted
  newBalance: number; // balance after unlock
  onClose: () => void;
}

const UnlockSuccessModal: React.FC<UnlockSuccessModalProps> = ({
  visible,
  episode,
  coinsSpent,
  newBalance,
  onClose,
}) => {
  const previousBalance = useMemo(
    () => Math.max(0, (newBalance ?? 0) + (coinsSpent ?? 0)),
    [newBalance, coinsSpent]
  );

  // Auto-close after 3s
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [visible, onClose]);

  return (
    <Modal
      isVisible={visible}
      hasBackdrop={false}
      animationIn="fadeIn"
      animationOut="fadeOut"
      style={styles.modal}
      onBackButtonPress={onClose}
    >
      <View style={styles.squareContainer}>
        {/* Lottie Animation */}
        <LottieView
          source={require("@assets/animations/Unlock.json")}
          autoPlay
          loop={false}
          style={styles.animation}
        />

        <Text style={[typography.heading2, styles.title]}>
          Episode Unlocked!
        </Text>

        {/* Balance Row */}
        <View style={styles.balanceRow}>
          <Text style={[typography.smallText, styles.balanceLabel]}>
            Your Balance:{" "}
          </Text>
          <CoinIcon width={16} height={16} />
          <Text style={typography.bodyText}> {previousBalance}</Text>
          <RightFullArrowIcon width={16} height={16} color="#929596" />
          <CoinIcon width={16} height={16} />
          <Text style={typography.bodyText}> {newBalance}</Text>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "center",
    alignItems: "center",
    margin: 0,
  },
  squareContainer: {
    backgroundColor: "#00000080",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
  },

  animation: {
    width: 120,
    height: 120,
    marginBottom: 16,
  },
  title: {
    marginBottom: 12,
    textAlign: "center",
  },
  balanceRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  balanceLabel: {
    marginRight: 4,
    color: "#929596",
  },
  arrow: {
    marginHorizontal: 6,
    color: "#929596",
  },
});

export default UnlockSuccessModal;
