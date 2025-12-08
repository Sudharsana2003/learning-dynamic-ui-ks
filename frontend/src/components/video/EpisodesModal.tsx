import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  TouchableOpacity,
  FlatList,
  Image,
  Animated,
} from "react-native";
import GlobalText from "../common/GlobalText";
import Modal from "react-native-modal";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import UnlockEpisodeModal from "./UnlockEpisodeModal";
import UnlockSuccessModal from "./UnlockSuccessModal";
import BuyCoinsModal from "./BuyCoinsModal";
import UnlockTooltip from "./UnlockTooltip";
import { spendCoins } from "../../api/coin";
import { useUserBalance } from "../../contexts/UserBalanceContext";

import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import DurationIcon from "@assets/videoPlayer/episodeDrawerIcons/Duration-icon.svg";
import LockIcon from "@assets/videoPlayer/episodeDrawerIcons/Lock-icon.svg";
import { typography } from "theme/typography";

type Episode = {
  id: number;
  name: string;
  episode_number?: number;
  video_duration?: string;
  unlock_time?: any;
  coin_cost?: number;
  locked?: boolean;
  show?: any;
  genre?: any;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  episodes: Episode[];
  onEpisodePress: (episode: Episode) => void;
  showTitle: string;
  genre: string;
  onRefreshEpisodes?: () => void; // Callback to refresh episodes list
  refreshPlaybackData?: (episodeId: number) => Promise<void>; // Callback to refresh playback data
};

const EpisodesModal: React.FC<Props> = ({
  visible,
  onClose,
  episodes,
  onEpisodePress,
  showTitle,
  genre,
  onRefreshEpisodes,
  refreshPlaybackData,
}) => {
  const { t } = useTranslation();
  const [selectedLockedEpisode, setSelectedLockedEpisode] =
    useState<Episode | null>(null);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [showUnlockSuccessModal, setShowUnlockSuccessModal] = useState(false);
  const [showBuyCoinsModal, setShowBuyCoinsModal] = useState(false);
  const [showUnlockTooltip, setShowUnlockTooltip] = useState(false);

  // Get user balance from context (replaces manual API calls)
  const {
    balance: userBalance,
    refreshBalance,
    spendCoins: deductCoins,
  } = useUserBalance();

  const bounceAnim = useRef(new Animated.Value(0)).current;

  const handleSwipeMove = (percentageShown: number, gestureState?: any) => {
    // Detect swipe-up and trigger bounce animation
    if (gestureState && gestureState.dy < -20) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Animated.sequence([
        Animated.spring(bounceAnim, {
          toValue: -15,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
        Animated.spring(bounceAnim, {
          toValue: 0,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
      ]).start();
    }
  };

  const earliestLockedEpisode = useMemo(
    () => episodes.find((e) => e.locked),
    [episodes]
  );

  // Refresh user coin balance when modal opens (uses cache if fresh)
  useEffect(() => {
    if (visible) {
      refreshBalance();
    }
  }, [visible, refreshBalance]);
  // Handle unlock logic (deduct coins, unlock episode)
  const handleUnlock = async () => {
    const coinCost = selectedLockedEpisode?.coin_cost ?? 0;
    const currentBalance = userBalance ?? 0;

    if (selectedLockedEpisode && currentBalance >= coinCost) {
      try {
        // Store the episode reference before ANY async operations
        const unlockedEpisode = selectedLockedEpisode;
        const unlockedEpisodeId = selectedLockedEpisode.id;

        // Optimistically deduct coins (instant UI feedback)
        deductCoins(coinCost);

        await spendCoins(
          unlockedEpisodeId,
          selectedLockedEpisode.coin_cost || 0
        );

        // Refresh episodes data to update locked status - wait for completion
        await onRefreshEpisodes?.();

        // Navigate immediately after episodes refresh
        onEpisodePress(unlockedEpisode);

        // Close unlock modal and show success modal
        setShowUnlockModal(false);
        onClose();
        setTimeout(() => {
          setShowUnlockSuccessModal(true);
        }, 300);

        // Close unlock modal and show success modal
        setShowUnlockModal(false);
        onClose();

        // Show success modal after a brief delay
        setTimeout(() => {
          setShowUnlockSuccessModal(true);
        }, 300);
      } catch (e) {
        console.error("Failed to unlock episode:", e);
      }
    }
  };

  // Handle success modal close - no longer navigates here
  const handleSuccessModalClose = () => {
    setShowUnlockSuccessModal(false);
    // Navigation now happens in handleUnlock after data refresh
  };

  // Handle after successful coin purchase
  const handlePurchaseSuccess = () => {
    // Refresh user balance from context (force refresh for latest)
    refreshBalance(true);
    setShowBuyCoinsModal(false);
    setShowUnlockModal(true); // Return to unlock modal
  };

  const formatDuration = (seconds?: string | number) => {
    if (!seconds) return "0:00";
    // Convert to number, then floor to drop decimals
    const totalSeconds = Math.floor(
      typeof seconds === "string" ? parseFloat(seconds) : seconds
    );
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
  };

  const handleEpisodePress = (item: Episode) => {
    const locked = item.locked ?? false; // Use locked field from backend

    // Find the index of the current episode
    const currentIndex = episodes.findIndex((ep) => ep.id === item.id);

    // Check if there are any locked episodes before the current one
    const hasBlockingLockedEpisodes = episodes
      .slice(0, currentIndex)
      .some((ep) => ep.locked);

    // Block access if there are previous locked episodes (even for free episodes)
    if (hasBlockingLockedEpisodes) {
      setShowUnlockTooltip(true);
      return;
    }

    if (locked) {
      // If this is not the earliest locked episode, show tooltip instead of unlock modal
      if (earliestLockedEpisode && item.id !== earliestLockedEpisode.id) {
        setShowUnlockTooltip(true);
        return;
      }
      setSelectedLockedEpisode(item);
      setShowUnlockModal(true);
    } else {
      onEpisodePress(item);
    }
  };

  return (
    <>
      <Modal
        isVisible={visible}
        onBackdropPress={onClose}
        onBackButtonPress={onClose}
        onSwipeComplete={onClose}
        onSwipeStart={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        onSwipeMove={handleSwipeMove}
        swipeDirection={["down"]}
        swipeThreshold={50} // Pixels to trigger swipe
        backdropOpacity={0}
        animationInTiming={300}
        animationOutTiming={250}
        animationIn="slideInUp"
        animationOut="slideOutDown"
        style={{
          justifyContent: "flex-end",
          margin: 0,
          marginTop: "90%",
          zIndex: 50,
        }}
        accessibilityLabel={t("episodes_modal.accessibility_label")}
        useNativeDriver={true}
        hideModalContentWhileAnimating={false}
        onModalShow={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }}
        onModalHide={() => {}}
      >
        <Animated.View
          style={[
            {
              backgroundColor: "#111",
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 16,
              paddingBottom: 30,
              width: "100%",
            },
            { transform: [{ translateY: bounceAnim }] },
          ]}
        >
          {/* Drag indicator */}
          <View
            style={{
              alignSelf: "center",
              width: 40,
              height: 4,
              borderRadius: 2,
              backgroundColor: "#444",
              marginBottom: 10,
            }}
          />

          {/* Title + Category + Episode count */}
          <GlobalText style={[typography.heading2, { marginBottom: 4 }]}>
            {showTitle}
          </GlobalText>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginBottom: 15,
              marginTop: 4,
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <GlobalText
              style={[
                typography.bodyText,
                { color: "#929596", marginRight: 8 },
              ]}
            >
              {genre}
            </GlobalText>
            <View
              style={{
                backgroundColor: "#5C5C5C",
                borderRadius: 12,
                paddingHorizontal: 8,
                paddingVertical: 2,
              }}
            >
              <GlobalText style={typography.bodyText}>
                {t("episodes_modal.all_episodes", { count: episodes.length })}
              </GlobalText>
            </View>
          </View>

          {/* Episode list */}
          <FlatList
            data={episodes}
            keyExtractor={(item) => item.id.toString()}
            renderItem={({ item }) => {
              const locked = item.locked ?? false; // Use locked field from backend
              return (
                <TouchableOpacity
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 12,
                    opacity: locked ? 0.6 : 1,
                  }}
                  onPress={() => handleEpisodePress(item)}
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    "episodes_modal.open_episode_accessibility_label",
                    { name: item?.name }
                  )}
                >
                  {/* Thumbnail */}
                  <Image
                    source={{ uri: item?.show?.thumbnail || "" }}
                    style={{
                      width: 60,
                      height: 60,
                      borderRadius: 6,
                      marginRight: 12,
                    }}
                  />

                  {/* Title & Info */}
                  <View style={{ flex: 1 }}>
                    <GlobalText style={typography.bodyText}>
                      {`Ep ${item?.episode_number} - "${item?.name}"`}
                    </GlobalText>

                    {/* Duration or lock info */}
                    {locked ? (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          marginTop: 2,
                        }}
                      >
                        <CoinIcon
                          width={12}
                          height={12}
                          style={{ marginRight: 4 }}
                        />
                        <GlobalText
                          style={[typography.smallText, { color: "#929596" }]}
                        >
                          {t("episodes_modal.unlock_now_message", {
                            cost: item.coin_cost,
                          })}
                        </GlobalText>
                      </View>
                    ) : (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          marginTop: 2,
                        }}
                      >
                        <DurationIcon
                          width={14}
                          height={14}
                          style={{ marginRight: 4 }}
                        />
                        <GlobalText
                          style={[typography.smallText, { color: "#929596" }]}
                        >
                          {formatDuration(item?.video_duration)}
                        </GlobalText>
                      </View>
                    )}
                  </View>

                  {/* Lock icon */}
                  {locked && <LockIcon width={18} height={18} />}
                </TouchableOpacity>
              );
            }}
          />
        </Animated.View>
      </Modal>

      {/* UnlockEpisodeModal integration */}
      <UnlockEpisodeModal
        visible={showUnlockModal}
        episode={selectedLockedEpisode}
        userBalance={userBalance ?? 0}
        onClose={() => setShowUnlockModal(false)}
        onBuyCoins={() => {
          setShowUnlockModal(false);
          setShowBuyCoinsModal(true);
        }}
        onUnlock={handleUnlock}
        onCloseEpisodesModal={onClose}
        onOpenEpisodesList={() => {
          setShowUnlockModal(false);
        }}
      />

      {/* UnlockSuccessModal integration */}
      <UnlockSuccessModal
        visible={showUnlockSuccessModal}
        episode={selectedLockedEpisode}
        coinsSpent={selectedLockedEpisode?.coin_cost || 0}
        newBalance={userBalance ?? 0}
        onClose={handleSuccessModalClose}
      />

      {/* BuyCoinsModal integration */}
      <BuyCoinsModal
        visible={showBuyCoinsModal}
        onClose={() => setShowBuyCoinsModal(false)}
        onPurchaseSuccess={handlePurchaseSuccess}
        userBalance={userBalance ?? 0}
        episodeCost={selectedLockedEpisode?.coin_cost}
      />
      <UnlockTooltip
        visible={visible && showUnlockTooltip}
        onClose={() => setShowUnlockTooltip(false)}
      />
    </>
  );
};

export default EpisodesModal;
