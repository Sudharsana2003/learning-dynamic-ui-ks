import React from "react";
import { View, Text, StyleSheet } from "react-native";
import Modal from "react-native-modal";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import StyledSolidButton from "@components/StyledSolidButton";
import { typography } from "theme/typography";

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
        <Text style={[typography.heading2, { marginBottom: 12 }]}>
          Unlock Episode
        </Text>
        <Text
          style={[
            typography.bodyText,
            { fontSize: 20, marginBottom: 18, textAlign: "center" },
          ]}
        >
          You need more coins to unlock this episode
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 20,
          }}
        >
          <View style={[styles.infoRow, { marginRight: 20 }]}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              This Episode:{" "}
            </Text>
            <CoinIcon width={16} height={16} />
            <Text style={[typography.bodyText, { fontWeight: "bold" }]}>
              {" "}
              {episode?.coin_cost || 0}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              Your Balance:{" "}
            </Text>
            <CoinIcon width={16} height={16} />
            <Text style={[typography.bodyText, { fontWeight: "bold" }]}>
              {" "}
              {userBalance}
            </Text>
          </View>
        </View>
        {!canUnlock ? (
          <StyledSolidButton
            style={styles.unlockBtn}
            title={
              <Text style={styles.buttonText}>
                {" "}
                <CoinIcon /> Unlock Now
              </Text>
            }
            onPress={onUnlock}
          />
        ) : (
          <StyledSolidButton
            style={styles.buyBtn}
            title={<Text style={styles.buttonText}>Buy More Coins</Text>}
            onPress={onBuyCoins}
          />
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
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  unlockBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    width: "100%",
  },
  buyBtn: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 32,
    marginTop: 8,
  },
  buttonText: {
    fontWeight: "500",
    fontSize: 15,
    color: "#fff",
  },
});

export default UnlockEpisodeModal;
