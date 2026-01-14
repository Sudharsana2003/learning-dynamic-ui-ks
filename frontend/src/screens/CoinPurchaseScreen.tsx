import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import Modal from 'react-native-modal';
import { typography } from '../theme/typography';
import CoinPurchaseComponent from 'components/common/CoinPurchaseComponent';
import CloseIcon from '@assets/CloseIcon';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

interface CoinPurchaseModalProps {
  isVisible: boolean;
  onClose: () => void;
  fetchCallback: () => void;
}

const { height: screenHeight } = Dimensions.get('window');

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({
  isVisible,
  onClose,
  fetchCallback,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <>
      <Modal
        isVisible={isVisible}
        onBackdropPress={onClose}
        onSwipeComplete={onClose}
        swipeDirection="down"
        style={styles.modal}
        backdropOpacity={0.8}
        animationIn="slideInUp"
        animationOut="slideOutDown"
      >
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={[typography.bodyText, styles.title, { color: colors.text.primary }]}>
              {t('coin_purchase_screen.title')}
            </Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <CloseIcon size={27} color={colors.text.muted} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.smallText, styles.subtitle, { color: colors.text.primary }]}>
            {t('coin_purchase_screen.subtitle')}
          </Text>

          {/* Coin Purchase Component */}
          <CoinPurchaseComponent fetchCallback={fetchCallback} />
        </View>
      </Modal>
    </>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    modal: {
      justifyContent: 'flex-end',
      margin: 0,
    },
    container: {
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 40,
      maxHeight: screenHeight * 0.9,
      backgroundColor: colors.background.primary,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 10,
    },
    title: {
      color: '#fff',
      fontSize: 24,
    },
    closeButton: {
      padding: 5,
    },
    subtitle: {
      color: '#fff',
      marginBottom: 20,
      marginHorizontal: 10,
      fontSize: 16,
    },
    successToast: {
      position: 'absolute',
      bottom: 80,
      left: 20,
      right: 20,
      backgroundColor: '#fff',
      borderRadius: 12,
      padding: 16,
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: 0.25,
      shadowRadius: 3.84,
      elevation: 5,
      zIndex: 9999,
    },
    successToastText: {
      fontSize: 16,
      marginBottom: 4,
      color: '#0D8C3E',
    },
    successToastSubtext: {
      fontSize: 14,
      opacity: 0.9,
      color: '#000',
    },
  });

export default CoinPurchaseModal;
