import React, { useEffect } from 'react';
import { View, StyleSheet, Pressable, ScrollView } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import CoinsPurchaseIcon from '../../assets/topBar/CoinsPurchaseIcon.svg';
import { typography } from '../../theme/typography';
import CoinPurchaseComponent from 'components/common/CoinPurchaseComponent';
import CoinIcon from '../../assets/homeScreen/SingleCoin.svg';
import CloseIcon from '@assets/CloseIcon';
import { useTranslation } from 'react-i18next';
import { useUserBalance } from 'contexts/UserBalanceContext';
import { useTheme } from '../../contexts/ThemeContext';

interface CoinPurchaseBottomSheetProps {
  isVisible: boolean;
  onClose: () => void;
  fetchCallback: () => void;
  onPurchaseSuccess?: (coinAmount: number, price: number, currency: string) => void;
}

const CoinPurchaseBottomSheet: React.FC<CoinPurchaseBottomSheetProps> = ({
  isVisible,
  onClose,
  fetchCallback,
  onPurchaseSuccess,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { balance: userBalance, refreshBalance } = useUserBalance();

  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (isVisible) {
      // Wait until slide animation finishes before refreshing balance
      timeout = setTimeout(() => {
        refreshBalance(true);
      }, 300); // matches animationInTiming
    }
    return () => clearTimeout(timeout); // clean up on unmount or modal close
  }, [isVisible, refreshBalance]);

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      onModalShow={() => refreshBalance(true)} // ✅ runs after animation finishes
      backdropOpacity={0.5}
      animationIn={'slideInUp'}
      animationOut={'slideOutDown'}
      animationInTiming={300}
      animationOutTiming={300}
      swipeDirection={'down'}
      propagateSwipe={true}
      style={styles.bottomModal}
      accessibilityLabel={t('coin_purchase_modal.accessibility_label')}
      useNativeDriver
      useNativeDriverForBackdrop
      hideModalContentWhileAnimating
      coverScreen
      statusBarTranslucent
    >
      <View
        style={[
          styles.bottomContainer,
          {
            backgroundColor: colors.background.secondary,
          },
        ]}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Close Button */}
          <Pressable style={styles.closeButton} onPress={onClose}>
            <CloseIcon size={24} color={colors.text.primary} />
          </Pressable>

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.balanceRow}>
              <GlobalText style={[typography.heading1, { color: colors.text.primary }]}>
                {t('coin_purchase_modal.title')}
              </GlobalText>
            </View>
          </View>

          <View style={styles.profileMessageContainer}>
            <GlobalText style={[styles.messageText, { color: colors.text.secondary }]}>
              {t('coin_purchase_modal.profile_message')}
            </GlobalText>
          </View>

          {/* Purchase Options */}
          <CoinPurchaseComponent
            fetchCallback={() => refreshBalance(true)}
            onPurchaseSuccess={onPurchaseSuccess}
          />
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  bottomModal: {
    justifyContent: 'flex-end',
    margin: 0,
  },

  // Container styles

  bottomContainer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: '85%',
  },

  scrollView: {
    flexShrink: 1,
  },

  scrollContent: {
    paddingBottom: 16,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  closeButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 1,
  },
  balanceRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    marginBottom: 16,
    gap: 4,
  },
  balanceLabel: {
    ...typography.smallText,
    fontSize: 14,
  },
  balanceValue: {
    ...typography.smallText,
    fontSize: 14,
    fontWeight: '600',
  },
  profileMessageContainer: {
    paddingVertical: 5,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  messageText: {
    ...typography.bodyText,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '500',
  },
});

export default CoinPurchaseBottomSheet;
