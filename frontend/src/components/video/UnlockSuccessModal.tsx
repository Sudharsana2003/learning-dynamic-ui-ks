import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import LottieView from 'lottie-react-native';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import { typography } from '../../theme/typography';
import RightFullArrowIcon from '@assets/videoPlayer/RightFullArrowIcon.svg';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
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
  const { colors } = useTheme();
  const { t } = useTranslation();
  const previousBalance = useMemo(
    () => Math.max(0, (newBalance ?? 0) + (coinsSpent ?? 0)),
    [newBalance, coinsSpent]
  );

  const onCloseRef = useRef(onClose);
  const onModalHideRef = useRef(onModalHide);
  onCloseRef.current = onClose;
  onModalHideRef.current = onModalHide;
  const prevVisibleRef = useRef(visible);

  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;

    if (wasVisible && !visible && onModalHideRef.current) {
      onModalHideRef.current();
    }
  }, [visible]);

  // Auto-close after 3s
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      onCloseRef.current();
    }, 3000);
    return () => clearTimeout(t);
  }, [visible]);

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.squareContainer, { backgroundColor: `${colors.background.primary}80` }]}>
        {/* Lottie Animation */}
        <LottieView
          source={require('@assets/animations/Unlock.json')}
          autoPlay
          loop={false}
          style={styles.animation}
        />

        <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
          {t('unlock_success_modal.title', 'Episode Unlocked!')}
        </GlobalText>

        {/* Balance Row */}
        <View style={styles.balanceRow}>
          <GlobalText style={[typography.smallText, { marginRight: 4, color: colors.text.muted }]}>
            {t('unlock_success_modal.your_balance', 'Your Balance: ')}
          </GlobalText>
          <CoinIcon width={16} height={16} />
          <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
            {' '}
            {previousBalance}
          </GlobalText>
          <RightFullArrowIcon width={16} height={16} color={colors.text.muted} />
          <CoinIcon width={16} height={16} />
          <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
            {' '}
            {newBalance}
          </GlobalText>
        </View>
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
    zIndex: 250,
    elevation: 250,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0)',
  },
  squareContainer: {
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },

  animation: {
    width: 120,
    height: 120,
    marginBottom: 16,
  },
  title: {
    marginBottom: 12,
    textAlign: 'center',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

export default UnlockSuccessModal;
