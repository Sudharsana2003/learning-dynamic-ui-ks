import React from "react";
import { View, Text, StyleSheet } from "react-native";
import Modal from "react-native-modal";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import StyledSolidButton from "@components/StyledSolidButton";

interface UnlockEpisodeModalProps {
  visible: boolean;
  episode: any;
  userBalance: number;
  onClose: () => void;
  onBuyCoins: () => void;
  onUnlock: () => void;
}

const UnlockEpisodeModal: React.FC<UnlockEpisodeModalProps> = ({
  visible,
  episode,
  userBalance,
  onClose,
  onBuyCoins,
  onUnlock,
}) => {
  const canUnlock = userBalance >= (episode?.coin_cost || 0);

  return (
    <Modal isVisible={visible} onBackdropPress={onClose} style={styles.modal}>
      <View style={styles.container}>
        <Text style={styles.title}>Unlock Episode</Text>
        <Text style={styles.subtitle}>
          You need more coins to unlock this episode
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 20 }}>
          <View style={[styles.infoRow,{marginRight:20}]}>
            <Text style={styles.infoLabel}>This Episode: {" "}</Text>
            <CoinIcon width={16} height={16} />
            <Text style={styles.infoValue}>{" "}{episode?.coin_cost || 0}</Text>
          </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Your Balance: {" "}</Text>
          <CoinIcon width={16} height={16} />
          <Text style={styles.infoValue}>{" "}{userBalance}</Text>
        </View>
        </View>
        {!canUnlock ? (
          <StyledSolidButton style={styles.unlockBtn} title={<Text> <CoinIcon /> Unlock Now</Text>} onPress={onUnlock} />
        ) : (
          <StyledSolidButton style={styles.buyBtn} title="Buy More Coins" onPress={onBuyCoins} />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: { justifyContent: "center", alignItems: "center" },
  container: {
    backgroundColor: "#222",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    width: 320,
  },
  title: { color: "#fff", fontSize: 20, fontWeight: "bold", marginBottom: 8 },
  subtitle: { color: "#fff", fontSize: 15, marginBottom: 18, textAlign: "center" },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  infoLabel: { color: "#929596", fontSize: 14},
  infoValue: { color: "#fff", fontSize: 15, fontWeight: "bold" },
  unlockBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    width: '100%',
  },
  unlockBtnText: { fontWeight: "bold", fontSize: 16 },
  buyBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 32,
    marginTop: 8,
  },
  buyBtnText: { color: "#fff", fontWeight: "bold", fontSize: 16 },
});

export default UnlockEpisodeModal;
