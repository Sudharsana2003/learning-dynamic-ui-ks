import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from './common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import Modal from 'react-native-modal';
import { typography } from '../theme/typography';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';

interface StyledPopupAction {
  text: string;
  onPress: () => void;
  style?: 'primary' | 'secondary';
  disabled?: boolean;
}

interface StyledPopupProps {
  isVisible: boolean;
  title?: string;
  message?: string;
  primaryAction?: StyledPopupAction;
  secondaryAction?: StyledPopupAction;
  onBackdropPress?: () => void;
  showCloseButton?: boolean;
  type?: 'normal' | 'error' | 'success' | 'warning';
}

const StyledPopup: React.FC<StyledPopupProps> = ({
  isVisible,
  title,
  message,
  primaryAction,
  secondaryAction,
  onBackdropPress,
  showCloseButton = false,
  type = 'normal',
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const getGradientColors = (): [string, string, string] => {
    return [colors.brand.gradientStart, colors.brand.gradientMid, colors.brand.gradientEnd];
  };

  const handleBackdropPress = () => {
    if (onBackdropPress) {
      onBackdropPress();
    } else if (showCloseButton && secondaryAction) {
      secondaryAction.onPress();
    }
  };

  const handleBackButtonPress = () => {
    if (secondaryAction) {
      secondaryAction.onPress();
    } else if (onBackdropPress) {
      onBackdropPress();
    }
  };

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={handleBackdropPress}
      onBackButtonPress={handleBackButtonPress}
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      hideModalContentWhileAnimating={true}
    >
      <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
        {/* Title */}
        {title && (
          <GlobalText style={[typography.heading2, styles.title, { color: colors.text.primary }]}>
            {title}
          </GlobalText>
        )}

        {/* Message */}
        {message && (
          <GlobalText style={[typography.bodyText, styles.message, { color: colors.text.muted }]}>
            {message}
          </GlobalText>
        )}

        {/* Buttons Container */}
        {(primaryAction || secondaryAction) && (
          <View style={[styles.buttonContainer, !secondaryAction && styles.singleButtonLayout]}>
            {/* Secondary Button */}
            {secondaryAction && (
              <TouchableOpacity
                style={[styles.cancelButton, { borderColor: colors.text.primary }]}
                onPress={secondaryAction.onPress}
                activeOpacity={0.8}
                disabled={secondaryAction.disabled}
              >
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {secondaryAction.text}
                </GlobalText>
              </TouchableOpacity>
            )}

            {/* Primary Button */}
            {primaryAction && (
              <TouchableOpacity
                style={[!secondaryAction && styles.singleButtonContainer]}
                onPress={primaryAction.onPress}
                activeOpacity={0.8}
                disabled={primaryAction.disabled}
              >
                <LinearGradient
                  colors={getGradientColors()}
                  locations={[0, 0.3, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.logoutButton, primaryAction.disabled && styles.disabledButton]}
                >
                  <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                    {primaryAction.text}
                  </GlobalText>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        )}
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
    gap: scaleSize(10),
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
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(40),
    alignItems: 'center',
    justifyContent: 'center',
  },

  logoutButton: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(8),
    paddingHorizontal: scaleSize(40),
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
});

export default StyledPopup;
