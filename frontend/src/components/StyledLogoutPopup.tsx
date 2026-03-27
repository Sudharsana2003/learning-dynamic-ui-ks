import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from './common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import Modal from 'react-native-modal';
import { typography } from '../theme/typography';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

interface StyledLogoutPopupProps {
  isVisible: boolean;
  onCancel: () => void;
  onLogout: () => void;
}

const StyledLogoutPopup: React.FC<StyledLogoutPopupProps> = ({ isVisible, onCancel, onLogout }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onCancel}
      onBackButtonPress={onCancel}
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      hideModalContentWhileAnimating={true}
    >
      <View style={[styles.container, { backgroundColor: colors.background.card }]}>
        {/* Title */}
        <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
          {t('profile_screen.logout_message')}
        </GlobalText>

        {/* Buttons Container */}
        <View style={styles.buttonContainer}>
          {/* Cancel Button */}
          <TouchableOpacity
            style={[styles.cancelButton, { borderColor: colors.text.primary }]}
            onPress={onCancel}
            activeOpacity={0.8}
          >
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('profile_screen.cancel')}
            </GlobalText>
          </TouchableOpacity>

          {/* Logout Button with Gradient */}
          <TouchableOpacity
            style={styles.logoutButtonContainer}
            onPress={onLogout}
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
              style={styles.logoutButton}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                {t('profile_screen.logout')}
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
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
  cancelButtonText: {
    fontSize: scaleFontSize(16),
    fontWeight: '500',
  },
  logoutButtonContainer: {
    minWidth: scaleSize(120),
  },
  logoutButton: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
  // Removed - using typography.bodyText which is already theme-aware
});

export default StyledLogoutPopup;
