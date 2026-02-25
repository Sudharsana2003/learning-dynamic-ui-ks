import React, { useState, useEffect, useMemo } from 'react';
import { View, TouchableOpacity, FlatList, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import { useTranslation } from 'react-i18next';
import UnlockEpisodeModal from './UnlockEpisodeModal';
import UnlockSuccessModal from './UnlockSuccessModal';
import BuyCoinsModal from './BuyCoinsModal';
import UnlockTooltip from './UnlockTooltip';
import { spendCoins } from '../../api/coin';
import { useUserBalance } from '../../contexts/UserBalanceContext';

import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import DurationIcon from '@assets/videoPlayer/episodeDrawerIcons/Duration-icon.svg';
import LockIcon from '@assets/videoPlayer/episodeDrawerIcons/Lock-icon.svg';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';

type Episode = {
  id: number;
  name: string;
  episode_number?: number;
  season_number?: number;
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

/** Compute per-season episode label like "S1 · E2" or just "E2" for single-season */
function getEpisodeLabelInList(item: Episode, index: number, episodes: Episode[]): string {
  const hasMultipleSeasons = episodes.some(
    (e) => e.season_number !== undefined && e.season_number !== episodes[0]?.season_number
  );

  if (hasMultipleSeasons && item.season_number !== undefined) {
    const seasonEps = episodes.filter((e) => e.season_number === item.season_number);
    const posInSeason = seasonEps.findIndex((e) => e.id === item.id) + 1;
    return `S${item.season_number} · E${posInSeason}`;
  }
  return `E${index + 1}`;
}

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
  const { colors } = useTheme();
  const [selectedLockedEpisode, setSelectedLockedEpisode] = useState<Episode | null>(null);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [showUnlockSuccessModal, setShowUnlockSuccessModal] = useState(false);
  const [showBuyCoinsModal, setShowBuyCoinsModal] = useState(false);
  const [showUnlockTooltip, setShowUnlockTooltip] = useState(false);

  // Get user balance from context (replaces manual API calls)
  const { balance: userBalance, refreshBalance, spendCoins: deductCoins } = useUserBalance();

  const earliestLockedEpisode = useMemo(() => episodes.find((e) => e.locked), [episodes]);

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

        await spendCoins(unlockedEpisodeId, selectedLockedEpisode.coin_cost || 0);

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
        console.error('Failed to unlock episode:', e);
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
    if (!seconds) return '0:00';
    // Convert to number, then floor to drop decimals
    const totalSeconds = Math.floor(typeof seconds === 'string' ? parseFloat(seconds) : seconds);
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  const handleEpisodePress = (item: Episode) => {
    const locked = item.locked ?? false; // Use locked field from backend

    // Find the index of the current episode
    const currentIndex = episodes.findIndex((ep) => ep.id === item.id);

    // Check if there are any locked episodes before the current one
    const hasBlockingLockedEpisodes = episodes.slice(0, currentIndex).some((ep) => ep.locked);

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
      <BottomSheet
        visible={visible}
        onClose={onClose}
        maxHeightPercentage={80}
        containerStyle={{ padding: 16 }}
      >
        {/* Title + Category + Episode count */}
        <GlobalText style={[typography.heading2, { marginBottom: 4, color: colors.text.primary }]}>
          {showTitle}
        </GlobalText>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 15,
            marginTop: 4,
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <GlobalText style={[typography.bodyText, { color: colors.text.muted, marginRight: 8 }]}>
            {genre}
          </GlobalText>
          <View
            style={{
              backgroundColor: colors.border.primary,
              borderRadius: 12,
              paddingHorizontal: 8,
              paddingVertical: 2,
            }}
          >
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('episodes_modal.all_episodes', { count: episodes.length })}
            </GlobalText>
          </View>
        </View>

        {/* Episode list */}
        <FlatList
          data={episodes}
          keyExtractor={(item) => item.id.toString()}
          renderItem={({ item, index }) => {
            const locked = item.locked ?? false; // Use locked field from backend
            return (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  opacity: locked ? 0.6 : 1,
                }}
                onPress={() => handleEpisodePress(item)}
                accessibilityRole="button"
                accessibilityLabel={t('episodes_modal.open_episode_accessibility_label', {
                  name: item?.name,
                })}
              >
                {/* Thumbnail */}
                <Image
                  source={{ uri: item?.show?.thumbnail || '' }}
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 6,
                    marginRight: 12,
                  }}
                />

                {/* Title & Info */}
                <View style={{ flex: 1 }}>
                  <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                    {`${getEpisodeLabelInList(item, index, episodes)} - "${item?.name}"`}
                  </GlobalText>

                  {/* Duration or lock info */}
                  {locked ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginTop: 2,
                      }}
                    >
                      <CoinIcon width={12} height={12} style={{ marginRight: 4 }} />
                      <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
                        {t('episodes_modal.unlock_now_message', {
                          cost: item.coin_cost,
                        })}
                      </GlobalText>
                    </View>
                  ) : (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginTop: 2,
                      }}
                    >
                      <DurationIcon width={14} height={14} style={{ marginRight: 4 }} />
                      <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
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
      </BottomSheet>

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
