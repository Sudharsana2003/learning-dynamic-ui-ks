import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from '../common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import Modal from 'react-native-modal';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

interface SuccessPopupProps {
  isVisible: boolean;
  title?: string;
  message?: string;
  buttonText?: string;
  onConfirm: () => void;
}

const SuccessPopup: React.FC<SuccessPopupProps> = ({
  isVisible,
  title = 'Thank you',
  message = 'for your feedback and we will get back to you as soon as possible',
  buttonText = 'Confirm',
  onConfirm,
}) => {
  const { colors } = useTheme();

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onConfirm}
      onBackButtonPress={onConfirm}
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      hideModalContentWhileAnimating={true}
    >
      <View style={[styles.container, { backgroundColor: colors.background.card }]}>
        {/* Green Checkmark Icon */}
        <View style={styles.iconContainer}>
          <View style={styles.checkCircle}>
            <View style={styles.checkmark}>
              <View style={[styles.checkmarkShort, { backgroundColor: colors.text.primary }]} />
              <View style={[styles.checkmarkLong, { backgroundColor: colors.text.primary }]} />
            </View>
          </View>
        </View>

        {/* Title */}
        <GlobalText style={[styles.title, { color: colors.text.primary }]}>{title}</GlobalText>

        {/* Message */}
        <GlobalText style={[styles.message, { color: colors.text.muted }]}>{message}</GlobalText>

        {/* Confirm Button with Gradient */}
        <TouchableOpacity style={styles.buttonContainer} onPress={onConfirm} activeOpacity={0.8}>
          <LinearGradient
            colors={[
              colors.brand.gradientStart,
              colors.brand.gradientMid,
              colors.brand.gradientEnd,
            ]}
            locations={[0, 0.3, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.button}
          >
            <GlobalText style={[styles.buttonText, { color: colors.text.primary }]}>
              {buttonText}
            </GlobalText>
          </LinearGradient>
        </TouchableOpacity>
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
    width: '100%',
    maxWidth: scaleSize(320),
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5,
  },
  iconContainer: {
    marginBottom: scaleSize(16),
  },
  checkCircle: {
    width: scaleSize(56),
    height: scaleSize(56),
    borderRadius: scaleSize(12),
    backgroundColor: '#22C55E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkmark: {
    width: scaleSize(24),
    height: scaleSize(18),
    position: 'relative',
  },
  checkmarkShort: {
    position: 'absolute',
    width: scaleSize(8),
    height: scaleSize(3),
    borderRadius: 1,
    transform: [{ rotate: '45deg' }],
    left: scaleSize(2),
    top: scaleSize(10),
  },
  checkmarkLong: {
    position: 'absolute',
    width: scaleSize(16),
    height: scaleSize(3),
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
    left: scaleSize(6),
    top: scaleSize(8),
  },
  title: {
    fontSize: scaleSize(18),
    fontFamily: 'Roboto_600SemiBold',
    textAlign: 'center',
    marginBottom: scaleSize(8),
  },
  message: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    textAlign: 'center',
    lineHeight: scaleSize(20),
    marginBottom: scaleSize(24),
  },
  buttonContainer: {
    width: '100%',
  },
  button: {
    borderRadius: scaleSize(10),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(40),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: '#FFFFFF', // Always white on gradient button
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
  },
});

export default SuccessPopup;
