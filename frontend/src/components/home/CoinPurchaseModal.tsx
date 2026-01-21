import React, { useEffect, useState } from 'react';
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

interface CoinPurchaseModalProps {
  isVisible: boolean;
  onClose: () => void;
  fetchCallback: () => void;
  onPurchaseSuccess?: (coinAmount: number, price: number, currency: string) => void;
}

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({
  isVisible,
  onClose,
  fetchCallback,
  onPurchaseSuccess,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  // Use global balance context (cached, instant display)
  const { balance: userBalance, refreshBalance } = useUserBalance();

  useEffect(() => {
    if (isVisible) {
      // Refresh balance from context when modal opens
      refreshBalance(true);
    }
  }, [isVisible, refreshBalance]);

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.5}
      animationInTiming={300}
      animationOutTiming={300}
      style={styles.modal}
      accessibilityLabel={t('coin_purchase_modal.accessibility_label')}
    >
      <ScrollView
        style={[
          styles.container,
          { backgroundColor: colors.background.secondary, borderColor: colors.border.primary },
        ]}
      >
        {/* Close Button - Top Right */}
        <Pressable style={styles.closeButton} onPress={onClose}>
          <CloseIcon size={24} color={colors.text.primary} />
        </Pressable>

        {/* Header - Centered */}
        <View style={styles.header}>
          <CoinsPurchaseIcon width={24} height={24} />
          <View style={styles.balanceRow}>
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('coin_purchase_modal.title')}
            </GlobalText>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
                {t('coin_purchase_modal.balance')}{' '}
              </GlobalText>
              <CoinIcon width={16} height={16} />
              <GlobalText
                style={[typography.smallText, { color: colors.text.muted, marginLeft: 2 }]}
              >
                {userBalance ?? 0}
              </GlobalText>
            </View>
          </View>
        </View>

        {/* Balance */}

        <View style={[styles.messageContainer, { backgroundColor: colors.status.error }]}>
          <GlobalText style={styles.messageText}>{t('coin_purchase_modal.message')}</GlobalText>
        </View>

        <CoinPurchaseComponent
          fetchCallback={() => refreshBalance(true)}
          onPurchaseSuccess={onPurchaseSuccess}
        />
      </ScrollView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
    margin: 20,
  },
  container: {
    borderRadius: 8,
    padding: 16,
    width: '100%',
    maxHeight: '80%',
    borderWidth: 3,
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
  messageContainer: {
    borderRadius: 8,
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

export default CoinPurchaseModal;
