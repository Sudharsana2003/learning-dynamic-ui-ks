import React, { useMemo, useRef, useEffect } from 'react';
import { View, StyleSheet, Pressable, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import { typography } from 'theme/typography';
import CloseIcon from '@assets/CloseIcon';
import { useTranslation } from 'react-i18next';
import { scaleSize } from '@/utils/responsiveUtils';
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
  onSubscribe?: () => void;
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
  onSubscribe,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const cost = episode?.coin_cost ?? 0;
  const epNum = episode?.episode_number ?? 1;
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

    const currentEpisodeNumber = episode.episode_number;
    const blockers = allEpisodes
      .filter((ep) => ep.episode_number < currentEpisodeNumber && ep.locked === true)
      .sort((a, b) => a.episode_number - b.episode_number);

    return blockers.length > 0 ? blockers[0] : null;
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
    if (isUnlockingRef.current) return;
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
            <CloseIcon size={18} color={colors.text.muted} />
          </Pressable>
        </View>
        {/* Episode */}
        <View style={styles.epRow}>
          <Image source={{ uri: poster }} style={styles.epImage} />
          <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
            Ep {epNum} - “{epTitle}”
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
                <CoinIcon width={14} height={15} />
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
                <CoinIcon width={14} height={15} />
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {userBalance}
                </GlobalText>
              </View>
            </View>
          </View>
        ) : (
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
        )}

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

          {!coinSystemEnabled ? (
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
            >
              <View style={styles.primaryInner}>
                <CoinIcon width={15} height={15} />
                <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                  {t('unlock_episode_modal.unlock_now')}
                </GlobalText>
              </View>
            </Pressable>
          ) : (
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: colors.status.error }]}
              onPress={onBuyCoins}
            >
              <View style={styles.primaryInner}>
                <CoinIcon width={14} height={14} />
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
              episodeNumber: blockingEpisode.episode_number,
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
    borderRadius: 16,
    paddingTop: scaleSize(18),
    paddingHorizontal: scaleSize(18),
    paddingBottom: scaleSize(24),
    flexDirection: 'column',
    rowGap: scaleSize(10),
    width: '80%',
    maxWidth: scaleSize(340),
  },
  closeBtn: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 8,
  },
  epImageContainer: {
    width: 32,
    height: 47,
    borderRadius: 4,
    overflow: 'hidden',
  },
  epImage: {
    width: 32,
    height: 47,
    borderRadius: 4,
  },
  placeholderImage: {
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },

  metaRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  metaBlock: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: scaleSize(12),
  },

  cancelTap: {
    paddingVertical: scaleSize(12),
    borderRadius: 6,
    paddingHorizontal: scaleSize(14),
    alignItems: 'center',
    borderWidth: 1,
  },

  primaryBtn: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(14),
    borderRadius: 6,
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
    gap: 8,
  },
  helper: {
    textAlign: 'center',
    marginTop: 4,
    fontSize: 12.5,
    fontWeight: '500',
  },
  subscriptionMessage: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
  },
});

export default UnlockEpisodeModal;
