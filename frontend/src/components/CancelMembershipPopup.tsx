import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from './common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import Modal from 'react-native-modal';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

interface CancelMembershipPopupProps {
  isVisible: boolean;
  onBack: () => void;
  onConfirm: () => void;
}

const CancelMembershipPopup: React.FC<CancelMembershipPopupProps> = ({
  isVisible,
  onBack,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onBack}
      onBackButtonPress={onBack}
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      hideModalContentWhileAnimating={true}
    >
      <View style={[styles.container, { backgroundColor: colors.background.card }]}>
        {/* Title */}
        <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
          {t('manage_membership.cancel_title', { defaultValue: 'Cancel Membership' })}
        </GlobalText>

        {/* Message */}
        <GlobalText style={[typography.bodyText, styles.message, { color: colors.text.muted }]}>
          {t('manage_membership.cancel_confirm', {
            defaultValue:
              'To cancel your membership, manage your subscription through the app store.',
          })}
        </GlobalText>

        {/* Buttons Container */}
        <View style={styles.buttonContainer}>
          {/* Back Button */}
          <TouchableOpacity
            style={[styles.backButton, { borderColor: colors.text.primary }]}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('common.back', { defaultValue: 'Back' })}
            </GlobalText>
          </TouchableOpacity>

          {/* Confirm Button with Gradient */}
          <TouchableOpacity
            style={styles.confirmButtonContainer}
            onPress={onConfirm}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={[
                colors.brand.gradientStart,
                colors.brand.gradientMid,
                colors.brand.gradientEnd,
              ]}
              locations={[0, 0.3, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.confirmButton}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                {t('manage_membership.cancel_action', { defaultValue: 'Cancel' })}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
    margin: scaleSize(20),
  },
  container: {
    borderRadius: scaleSize(10),
    padding: scaleSize(24),
    gap: scaleSize(24),
    width: '100%',
    maxWidth: scaleSize(320),
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5,
  },
  title: {
    textAlign: 'center',
  },
  message: {
    textAlign: 'center',
    lineHeight: 22,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
  confirmButtonContainer: {
    minWidth: scaleSize(120),
  },
  confirmButton: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
});

export default CancelMembershipPopup;
