import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable, Image } from "react-native";
import Modal from "react-native-modal";
import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import { typography } from "theme/typography";
import CloseIcon from "@assets/CloseIcon";
import { useTranslation } from "react-i18next";
interface UnlockEpisodeModalProps {
  visible: boolean;
  episode: any;
  userBalance: number;
  onClose: () => void;
  onBuyCoins: () => void;
  onUnlock: () => void;
  onCloseEpisodesModal?: () => void;
  onOpenEpisodesList?: () => void;
  onModalHide?: () => void;
  allEpisodes?: any[]; // All episodes to determine earliest locked (for sequential unlock enforcement)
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
  onModalHide,
  allEpisodes,
}) => {
  const { t } = useTranslation();
  const cost = episode?.coin_cost ?? 0;
  const epNum = episode?.episode_number ?? 1;
  const epTitle = episode?.name || "Episode";
  const poster = episode?.show?.thumbnail || "";
  const canUnlock = useMemo(() => userBalance >= cost, [userBalance, cost]);
  
  // Check if this is the earliest locked episode (sequential unlock enforcement)
  const isEarliestLocked = useMemo(() => {
    if (!allEpisodes || !episode) return true; // Default to allowing if no data
    
    const earliestLocked = allEpisodes.find((e) => e.locked === true);
    return !earliestLocked || earliestLocked.id === episode.id;
  }, [allEpisodes, episode]);
  
  // Get the actual earliest locked episode for display
  const actualEarliestLocked = useMemo(() => {
    if (!allEpisodes) return null;
    return allEpisodes.find((e) => e.locked === true);
  }, [allEpisodes]);

  const handleUnlock = () => {
    onCloseEpisodesModal?.();
    onUnlock();
  };

  const handleClose = () => {
    onClose();
    // Remove setTimeout - episodes list opening will be handled by state machine
    onOpenEpisodesList?.();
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
      onModalHide={onModalHide}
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
              {t("unlock_episode_modal.title")}
            </Text>
          </View>
          <Pressable onPress={handleClose} style={{ marginLeft: 8 }}>
            <CloseIcon size={18} color="#929596" />
          </Pressable>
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

          {/* Check if this is the earliest locked episode (sequential unlock enforcement) */}
          {!isEarliestLocked ? (
            // Must unlock previous episodes first
            <Pressable 
              style={[styles.primaryBtn, styles.primaryBtnDisabled]} 
              disabled
            >
              <Text style={[typography.bodyText, styles.disabledBtnText]}>
                {t("unlock_episode_modal.unlock_previous_first")}
              </Text>
            </Pressable>
          ) : (
            // Primary action: Unlock or Buy Coins
            canUnlock ? (
              <Pressable style={styles.primaryBtn} onPress={handleUnlock}>
                <View style={styles.primaryInner}>
                  <CoinIcon width={15} height={15} />
                  <Text style={typography.bodyText}>{t("unlock_episode_modal.unlock_now")}</Text>
                </View>
              </Pressable>
            ) : (
              <Pressable style={styles.primaryBtn} onPress={onBuyCoins}>
                <View style={styles.primaryInner}>
                  <CoinIcon width={14} height={14} />
                  <Text style={typography.bodyText}>{t("unlock_episode_modal.buy_more_coins")}</Text>
                </View>
              </Pressable>
            )
          )}
        </View>

        {/* Helper messages */}
        {!isEarliestLocked && actualEarliestLocked && (
          <Text style={styles.helper}>
            {t("unlock_episode_modal.sequential_unlock_message", {
              episodeNumber: actualEarliestLocked.episode_number
            })}
          </Text>
        )}
        {isEarliestLocked && !canUnlock && (
          <Text style={styles.helper}>
            {t("unlock_episode_modal.need_more_coins")}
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

  primaryBtnDisabled: {
    backgroundColor: "#3A3A3A",
    opacity: 0.6,
  },

  disabledBtnText: {
    color: "#929596",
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
