import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import GlobalText from './GlobalText';
import Modal from 'react-native-modal';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

interface ScreenrecordPreventionModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
  buttonText?: string;
}

const ScreenrecordPreventionModal: React.FC<ScreenrecordPreventionModalProps> = ({
  visible,
  onClose,
  title = 'Copyright Attributes,\nrestricted screen recording',
  message,
  buttonText = 'Okay',
}) => {
  return (
    <Modal
      isVisible={visible}
      hasBackdrop={false}
      animationIn="fadeIn"
      animationOut="fadeOut"
      animationInTiming={200}
      animationOutTiming={200}
      style={styles.modal}
      onBackButtonPress={onClose}
      customBackdrop={
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose}>
          <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
        </Pressable>
      }
    >
      <View style={styles.container}>
        <GlobalText style={styles.title}>{title}</GlobalText>
        {message && <GlobalText style={styles.message}>{message}</GlobalText>}

        <Pressable
          onPress={onClose}
          style={({ pressed }) => [styles.buttonWrapper, pressed && styles.buttonPressed]}
        >
          <LinearGradient
            colors={['#FF2D55', '#FF2D55']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.button}
          >
            <GlobalText style={styles.buttonText}>{buttonText}</GlobalText>
          </LinearGradient>
        </Pressable>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
    margin: 0,
  },
  container: {
    backgroundColor: '#1C1C1E',
    borderRadius: scaleSize(16),
    paddingVertical: scaleSize(24),
    paddingHorizontal: scaleSize(24),
    width: '85%',
    maxWidth: scaleSize(340),
    alignItems: 'center',
  },
  title: {
    fontSize: scaleFontSize(16),
    fontFamily: 'Roboto_500Medium',
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: scaleFontSize(22),
    marginBottom: scaleSize(16),
  },
  message: {
    fontSize: scaleFontSize(14),
    fontFamily: 'Roboto_400Regular',
    color: '#A0A0A0',
    textAlign: 'center',
    lineHeight: scaleFontSize(20),
    marginBottom: scaleSize(20),
  },
  buttonWrapper: {
    width: '100%',
    borderRadius: scaleSize(12),
    overflow: 'hidden',
  },
  buttonPressed: {
    opacity: 0.8,
  },
  button: {
    paddingVertical: scaleSize(14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: scaleFontSize(16),
    fontFamily: 'Roboto_600SemiBold',
    color: '#FFFFFF',
    textAlign: 'center',
  },
});

export default ScreenrecordPreventionModal;
