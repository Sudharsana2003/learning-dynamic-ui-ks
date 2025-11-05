import React, { useEffect, useMemo, useRef } from "react";
import { View, StyleSheet } from "react-native";
import GlobalText from "../common/GlobalText";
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
  onModalHide?: () => void;
}

const UnlockSuccessModal: React.FC<UnlockSuccessModalProps> = ({
  visible,
  episode,
  coinsSpent,
  newBalance,
  onClose,
  onModalHide,
}) => {
  const previousBalance = useMemo(
    () => Math.max(0, (newBalance ?? 0) + (coinsSpent ?? 0)),
    [newBalance, coinsSpent]
  );

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Auto-close after 3s
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      onCloseRef.current();
    }, 3000);
    return () => clearTimeout(t);
  }, [visible]);

  return (
    <Modal
      isVisible={visible}
      hasBackdrop={true}
      backdropOpacity={0}
      animationIn="fadeIn"
      animationOut="fadeOut"
      style={styles.modal}
      onBackButtonPress={onClose}
      onBackdropPress={onClose}
      onModalHide={onModalHide}
    >
      <View style={styles.squareContainer}>
        {/* Lottie Animation */}
        <LottieView
          source={require("@assets/animations/Unlock.json")}
          autoPlay
          loop={false}
          style={styles.animation}
        />

        <GlobalText style={[typography.heading2, styles.title]}>
          Episode Unlocked!
        </GlobalText>

        {/* Balance Row */}
        <View style={styles.balanceRow}>
          <GlobalText style={[typography.smallText, styles.balanceLabel]}>
            Your Balance:{" "}
          </GlobalText>
          <CoinIcon width={16} height={16} />
          <GlobalText style={typography.bodyText}>
            {" "}
            {previousBalance}
          </GlobalText>
          <RightFullArrowIcon width={16} height={16} color="#929596" />
          <CoinIcon width={16} height={16} />
          <GlobalText style={typography.bodyText}> {newBalance}</GlobalText>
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
