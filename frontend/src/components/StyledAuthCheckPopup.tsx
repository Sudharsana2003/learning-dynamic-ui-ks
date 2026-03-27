import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from './common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import Modal from 'react-native-modal';
import { typography } from '../theme/typography';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';

interface StyledAuthCheckPopupProps {
  isVisible: boolean;
  title: string;
  message: string;
  confirmButtonText: string;
  cancelButtonText: string;
  onConfirm: () => void;
  onCancel: () => void;
}

const StyledAuthCheckPopup: React.FC<StyledAuthCheckPopupProps> = ({
  isVisible,
  title,
  message,
  confirmButtonText,
  cancelButtonText,
  onConfirm,
  onCancel,
}) => {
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
      <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
        {/* Title */}
        <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
          {title}
        </GlobalText>

        {/* Message */}
        <GlobalText style={[typography.bodyText, styles.message, { color: colors.text.muted }]}>
          {message}
        </GlobalText>

        {/* Buttons Container */}
        <View style={styles.buttonContainer}>
          {/* Cancel Button - only show if cancelButtonText is provided */}
          {cancelButtonText ? (
            <TouchableOpacity
              style={[styles.cancelButton, { borderColor: colors.text.primary }]}
              onPress={onCancel}
              activeOpacity={0.8}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                {cancelButtonText}
              </GlobalText>
            </TouchableOpacity>
          ) : null}

          {/* Confirm Button with Gradient */}
          <TouchableOpacity
            style={[
              styles.logoutButtonContainer,
              !cancelButtonText && styles.singleButtonContainer,
            ]}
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
              style={styles.logoutButton}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                {confirmButtonText}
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
  singleButtonLayout: {
    justifyContent: 'center',
  },
  singleButtonContainer: {
    flex: 1,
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
  // Removed - using typography with theme-aware colors
});

export default StyledAuthCheckPopup;
