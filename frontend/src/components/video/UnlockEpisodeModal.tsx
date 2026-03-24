import React, { useMemo, useRef, useEffect } from 'react';
import { View, StyleSheet, Pressable, Image, ActivityIndicator } from 'react-native';
import GlobalText from '../common/GlobalText';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import { typography } from 'theme/typography';
import CloseIcon from '@assets/CloseIcon';
import { useTranslation } from 'react-i18next';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';
import { useNavigation } from '@react-navigation/native';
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
  allEpisodes?: any[];
  showInsufficientMessage?: boolean;
  coinSystemEnabled?: boolean;
  membershipEnabled?: boolean;
  onSubscribe?: () => void;
  unlocking?: boolean;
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
  showInsufficientMessage = false,
  coinSystemEnabled = true,
  membershipEnabled = false,
  onSubscribe,
  unlocking = false,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const cost = episode?.coin_cost ?? 0;

  const epLabel = useMemo(() => {
    if (!allEpisodes || !episode) return '1';
    const hasMultipleSeasons = allEpisodes.some(
      (e: any) => e.season_number !== undefined && e.season_number !== allEpisodes[0]?.season_number
    );
    if (hasMultipleSeasons && episode.season_number !== undefined) {
      const seasonEps = allEpisodes.filter((e: any) => e.season_number === episode.season_number);
      const posInSeason = seasonEps.findIndex((e: any) => e.id === episode.id) + 1;
      return `S${episode.season_number} · E${posInSeason}`;
    }
    const idx = allEpisodes.findIndex((e: any) => e.id === episode.id);
    return `E${(idx >= 0 ? idx : 0) + 1}`;
  }, [allEpisodes, episode]);
  const epTitle = episode?.name || 'Episode';
  const poster = episode?.show?.thumbnail || '';

  const canUnlock = useMemo(() => {
    return userBalance >= cost || Math.abs(userBalance - cost) < 0.01;
  }, [userBalance, cost]);

  const isEarliestLocked = useMemo(() => {
    if (!allEpisodes || !episode) {
      return true; // Default to allowing if no data
    }

    if (episode.locked === false) {
      return true;
    }

    const earliestLocked = allEpisodes.find((e) => e.locked === true);
    return !earliestLocked || earliestLocked.id === episode.id;
  }, [allEpisodes, episode]);

  const blockingEpisode = useMemo(() => {
    if (!allEpisodes || !episode || isEarliestLocked) return null;

    const currentIndex = allEpisodes.findIndex((e: any) => e.id === episode.id);
    if (currentIndex <= 0) return null;

    const hasMultipleSeasons = allEpisodes.some(
      (e: any) => e.season_number !== undefined && e.season_number !== allEpisodes[0]?.season_number
    );

    // Find the first locked episode before this one (by array position)
    for (let i = 0; i < currentIndex; i++) {
      if (allEpisodes[i].locked === true) {
        const blocker = allEpisodes[i];
        let label: string;
        if (hasMultipleSeasons && blocker.season_number !== undefined) {
          const seasonEps = allEpisodes.filter(
            (e: any) => e.season_number === blocker.season_number
          );
          const posInSeason = seasonEps.findIndex((e: any) => e.id === blocker.id) + 1;
          label = `S${blocker.season_number} · E${posInSeason}`;
        } else {
          label = `${i + 1}`;
        }
        return { ...blocker, _displayLabel: label };
      }
    }
    return null;
  }, [allEpisodes, episode, isEarliestLocked]);

  const isUnlockingRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      isUnlockingRef.current = false;

      if (onModalHide) {
        onModalHide();
      }
    }
  }, [visible, onModalHide]);

  const handleUnlock = () => {
    if (isUnlockingRef.current || unlocking) return;
    isUnlockingRef.current = true;
    onCloseEpisodesModal?.();
    onUnlock();
  };

  const handleClose = () => {
    isUnlockingRef.current = false;
    onClose();
    onOpenEpisodesList?.();
  };

  const handleCloseWithoutReopening = () => {
    isUnlockingRef.current = false;
    onClose();
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      {/* Backdrop */}
      <Pressable style={styles.backdrop} onPress={handleClose} />
      {/* CARD */}
      <View style={[styles.card, { backgroundColor: colors.background.secondary, zIndex: 10 }]}>
        {/* Title row */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1 }}>
            <GlobalText
              style={[typography.heading2, { textAlign: 'center', color: colors.text.primary }]}
            >
              {t('unlock_episode_modal.title')}
            </GlobalText>
          </View>
          <Pressable onPress={handleClose} style={{ marginLeft: 8 }}>
            <CloseIcon size={scaleSize(18)} color={colors.text.muted} />
          </Pressable>
        </View>
        {/* Episode */}
        <View style={styles.epRow}>
          <Image source={{ uri: poster }} style={styles.epImage} />
          <GlobalText style={[typography.bodyText, { color: colors.text.primary, flexShrink: 1 }]}>
            {epLabel} - “{epTitle}”
          </GlobalText>
        </View>

        {/* Cost & Balance */}
        {coinSystemEnabled ? (
          <View style={styles.metaRow}>
            <View style={styles.metaBlock}>
              <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                {t('unlock_episode_modal.this_episode')}{' '}
              </GlobalText>
              <View style={styles.coinRow}>
                <CoinIcon width={scaleSize(14)} height={scaleSize(15)} />
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {cost}
                </GlobalText>
              </View>
            </View>

            <View style={styles.metaBlock}>
              <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                {t('unlock_episode_modal.your_balance')}{' '}
              </GlobalText>
              <View style={styles.coinRow}>
                <CoinIcon width={scaleSize(14)} height={scaleSize(15)} />
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {userBalance}
                </GlobalText>
              </View>
            </View>
          </View>
        ) : membershipEnabled ? (
          <View style={styles.subscriptionMessage}>
            <GlobalText
              style={[typography.bodyText, { color: colors.text.secondary, textAlign: 'center' }]}
            >
              {t(
                'unlock_episode_modal.subscription_required',
                'This content requires an active subscription to view.'
              )}
            </GlobalText>
          </View>
        ) : null}

        {/* Actions */}
        <View style={styles.actions}>
          <Pressable
            onPress={handleClose}
            style={[styles.cancelTap, { borderColor: colors.border.primary }]}
          >
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('my_list_screen.cancel_button')}
            </GlobalText>
          </Pressable>

          {!coinSystemEnabled && membershipEnabled ? (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.status.error }]}
              onPress={() => {
                onSubscribe?.();
                onCloseEpisodesModal?.();
                handleCloseWithoutReopening();
                navigation.navigate('MembershipList' as never);
              }}
            >
              <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                {t('unlock_episode_modal.subscribe', 'Subscribe')}
              </GlobalText>
            </Pressable>
          ) : !isEarliestLocked ? (
            // Must unlock previous episodes first
            <Pressable
              style={[
                styles.primaryBtn,
                styles.primaryBtnDisabled,
                { backgroundColor: colors.background.card },
              ]}
              disabled
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                {t('unlock_episode_modal.unlock_previous_first')}
              </GlobalText>
            </Pressable>
          ) : canUnlock ? (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.status.error }]}
              onPress={handleUnlock}
              disabled={unlocking}
            >
              {unlocking ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <View style={styles.primaryInner}>
                  <CoinIcon width={scaleSize(15)} height={scaleSize(15)} />
                  <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                    {t('unlock_episode_modal.unlock_now')}
                  </GlobalText>
                </View>
              )}
            </Pressable>
          ) : (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.status.error }]}
              onPress={onBuyCoins}
            >
              <View style={styles.primaryInner}>
                <CoinIcon width={scaleSize(14)} height={scaleSize(14)} />
                <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                  {t('unlock_episode_modal.buy_more_coins')}
                </GlobalText>
              </View>
            </Pressable>
          )}
        </View>

        {/* Helper messages */}
        {!isEarliestLocked && blockingEpisode && (
          <GlobalText style={[styles.helper, { color: colors.text.secondary }]}>
            {t('unlock_episode_modal.sequential_unlock_message', {
              episodeNumber: blockingEpisode._displayLabel,
            })}
          </GlobalText>
        )}
        {coinSystemEnabled && isEarliestLocked && showInsufficientMessage && (
          <GlobalText style={[styles.helper, { color: colors.status.error }]}>
            {t('unlock_episode_modal.need_more_coins')}
          </GlobalText>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 200,
    elevation: 200,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  card: {
    borderRadius: scaleSize(16),
    paddingTop: scaleSize(18),
    paddingHorizontal: scaleSize(18),
    paddingBottom: scaleSize(24),
    flexDirection: 'column',
    rowGap: scaleSize(10),
    width: '85%',
    maxWidth: scaleSize(360),
  },
  closeBtn: {
    position: 'absolute',
    right: scaleSize(10),
    top: scaleSize(10),
    width: scaleSize(32),
    height: scaleSize(32),
    borderRadius: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
  },

  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: scaleSize(8),
  },
  epImageContainer: {
    width: scaleSize(32),
    height: scaleSize(47),
    borderRadius: scaleSize(4),
    overflow: 'hidden',
  },
  epImage: {
    width: scaleSize(32),
    height: scaleSize(47),
    borderRadius: scaleSize(4),
  },
  placeholderImage: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },

  metaRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingVertical: scaleSize(8),
    columnGap: scaleSize(16),
    rowGap: scaleSize(6),
  },
  metaBlock: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(4) },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: scaleSize(2) },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: scaleSize(12),
  },

  cancelTap: {
    paddingVertical: scaleSize(12),
    borderRadius: scaleSize(6),
    paddingHorizontal: scaleSize(14),
    alignItems: 'center',
    borderWidth: 1,
  },

  primaryBtn: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(14),
    borderRadius: scaleSize(6),
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  primaryBtnDisabled: {
    opacity: 0.6,
  },
  primaryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: scaleSize(8),
  },
  helper: {
    textAlign: 'center',
    marginTop: scaleSize(4),
    fontSize: scaleFontSize(12.5),
    fontWeight: '500',
  },
  subscriptionMessage: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
  },
});

export default UnlockEpisodeModal;
