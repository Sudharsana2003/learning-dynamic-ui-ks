import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import Modal from "react-native-modal";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import { typography } from "theme/typography";
import Feather from "@expo/vector-icons/Feather";
interface UnlockEpisodeModalProps {
  visible: boolean;
  episode: any;
  userBalance: number;
  onClose: () => void;
  onBuyCoins: () => void;
  onUnlock: () => void;
  onCloseEpisodesModal?: () => void;
  onOpenEpisodesList?: () => void;
}

const UnlockEpisodeModal: React.FC<UnlockEpisodeModalProps> = ({
  visible,
  episode,
  userBalance,
  onClose,
  onBuyCoins,
  onUnlock,
  onCloseEpisodesModal,
  onOpenEpisodesList,
}) => {
  const cost = episode?.coin_cost ?? 0;
  const epNum = episode?.episode_number ?? 1;
  const epTitle = episode?.name || "Episode";
  const poster = episode?.show?.thumbnail || "";
  const canUnlock = useMemo(() => userBalance >= cost, [userBalance, cost]);

  const handleUnlock = () => {
    onCloseEpisodesModal?.();
    onUnlock();
  };

  const handleClose = () => {
    onClose();
    setTimeout(() => onOpenEpisodesList?.(), 300);
  };

  return (
    <Modal
      isVisible={visible}
      animationIn="fadeIn"
      animationOut="fadeOut"
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver
      onBackdropPress={handleClose}
      onBackButtonPress={handleClose}
    >
      {/* CARD */}
      <View style={styles.card}>
        {/* Title row */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={[typography.heading2, { textAlign: "center" }]}>
              Unlock Episode
            </Text>
          </View>
          <Feather name="x" size={18} color="#929596" onPress={handleClose} />
        </View>
        {/* Episode */}
        <View style={styles.epRow}>
          <Image source={{ uri: poster }} style={styles.epImage} />
          <Text style={typography.bodyText}>
            Ep {epNum} - “{epTitle}”
          </Text>
        </View>

        {/* Cost & Balance */}
        <View style={styles.metaRow}>
          <View style={styles.metaBlock}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              This Episode:{" "}
            </Text>
            <View style={styles.coinRow}>
              <CoinIcon width={14} height={15} />
              <Text style={typography.bodyText}>{cost}</Text>
            </View>
          </View>

          <View style={styles.metaBlock}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              Your Balance:{" "}
            </Text>
            <View style={styles.coinRow}>
              <CoinIcon width={14} height={15} />
              <Text style={typography.bodyText}>{userBalance}</Text>
            </View>
          </View>
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          <Pressable onPress={handleClose} style={styles.cancelTap}>
            <Text style={typography.bodyText}>Cancel</Text>
          </Pressable>

          {canUnlock ? (
            <Pressable style={styles.primaryBtn} onPress={handleUnlock}>
              <View style={styles.primaryInner}>
                <CoinIcon width={15} height={15} />
                <Text style={typography.bodyText}>Unlock Now</Text>
              </View>
            </Pressable>
          ) : (
            <Pressable style={styles.primaryBtn} onPress={onBuyCoins}>
              <View style={styles.primaryInner}>
                <CoinIcon width={14} height={14} />
                <Text style={typography.bodyText}>Buy More Coins</Text>
              </View>
            </Pressable>
          )}
        </View>

        {!canUnlock && (
          <Text style={styles.helper}>
            You need more coins to unlock this episode
          </Text>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    backgroundColor: "#212121",
    borderRadius: 16,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 24,
    flexDirection: "column",
    rowGap: 16,
  },
  closeBtn: {
    position: "absolute",
    right: 10,
    top: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  closeIcon: { color: "#fff", fontSize: 16, opacity: 0.9 },

  epRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    columnGap: 8,
  },
  epImage: { width: 32, height: 47, borderRadius: 4 },

  metaRow: {
    flexDirection: "row",
    paddingVertical: 8,
    gap: 10,
  },
  metaBlock: { flexDirection: "row", alignItems: "center", gap: 4 },
  coinRow: { flexDirection: "row", alignItems: "center", gap: 2 },

  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 24,
  },

  cancelTap: {
    paddingVertical: 12,
    borderRadius: 6,
    paddingHorizontal: 14,
    alignItems: "center",
    flex: 1,
  },

  primaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 6,
    backgroundColor: "#CF2E4E",
  },
  primaryInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  helper: {
    color: "#CF2E4E",
    textAlign: "center",
    marginTop: 10,
    fontSize: 12.5,
    fontWeight: "500",
  },
});

export default UnlockEpisodeModal;
