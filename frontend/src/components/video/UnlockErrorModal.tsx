import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import { typography } from '../../theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Ionicons } from '@expo/vector-icons';

interface UnlockErrorModalProps {
  visible: boolean;
  errorType: 'insufficient_coins' | 'api_error';
  requiredCoins?: number;
  userBalance?: number;
  errorMessage?: string;
  onClose: () => void;
  onModalHide?: () => void;
}

const UnlockErrorModal: React.FC<UnlockErrorModalProps> = ({
  visible,
  errorType,
  requiredCoins,
  userBalance,
  errorMessage,
  onClose,
  onModalHide,
}) => {
  const { colors } = useTheme();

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

  // Auto-close after 4s
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      onCloseRef.current();
    }, 4000);
    return () => clearTimeout(t);
  }, [visible]);

  if (!visible) return null;

  const getMessage = () => {
    if (errorType === 'insufficient_coins') {
      if (typeof requiredCoins === 'number' && typeof userBalance === 'number') {
        if (userBalance >= requiredCoins) {
          return `Episode requires ${requiredCoins} coins. Current balance: ${userBalance}. Please try again.`;
        }
        return `You need ${requiredCoins} coins but only have ${userBalance}. Top up to continue.`;
      }
      return 'Insufficient coins to unlock this episode.';
    }
    return errorMessage || 'Failed to unlock episode. Your coins have not been deducted.';
  };

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.squareContainer, { backgroundColor: `${colors.background.primary}80` }]}>
        {/* Error Icon */}
        <View style={styles.iconContainer}>
          <Ionicons name="close-circle" size={100} color={colors.status.error} />
        </View>

        <GlobalText style={[typography.heading2, styles.title, { color: colors.status.error }]}>
          {errorType === 'insufficient_coins' ? 'Insufficient Coins' : 'Unlock Failed'}
        </GlobalText>

        <GlobalText style={[typography.bodyText, styles.message, { color: colors.text.secondary }]}>
          {getMessage()}
        </GlobalText>

        {/* Balance Display for insufficient coins */}
        {errorType === 'insufficient_coins' && (
          <View style={styles.balanceRow}>
            <GlobalText
              style={[typography.smallText, { marginRight: 4, color: colors.text.muted }]}
            >
              Your Balance:{' '}
            </GlobalText>
            <CoinIcon width={16} height={16} />
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {' '}
              {userBalance}
            </GlobalText>
          </View>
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
    maxWidth: 320,
  },
  iconContainer: {
    width: 120,
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    marginBottom: 12,
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 20,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
});

export default UnlockErrorModal;
