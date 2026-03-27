import React from 'react';
import { View, StyleSheet, Pressable, Dimensions } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/contexts/ThemeContext';

interface PremiumIconModalProps {
  visible: boolean;
  enabling: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

const PremiumIconModal: React.FC<PremiumIconModalProps> = ({
  visible,
  enabling,
  onClose,
  onConfirm,
}) => {
  const { colors } = useTheme();

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.8}
      style={styles.modal}
    >
      <View style={styles.modalContainer}>
        <View style={[styles.modalContent, { backgroundColor: colors.background.secondary }]}>
          <GlobalText
            style={[
              typography.heading2,
              { textAlign: 'center', marginBottom: 12, color: colors.text.primary },
            ]}
          >
            {enabling ? '✨ Unlock Your Premium Look' : 'Switch to Default Icon'}
          </GlobalText>
          <GlobalText
            style={[
              typography.bodyText,
              { textAlign: 'center', marginBottom: 28, color: colors.text.muted },
            ]}
          >
            {enabling
              ? 'Your exclusive app icon is ready. The app will restart to apply your premium style.'
              : 'The app will restart briefly to restore the original icon.'}
          </GlobalText>
          <View style={styles.buttonContainer}>
            <Pressable
              onPress={onClose}
              style={[styles.cancelButton, { borderColor: colors.text.primary }]}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                Maybe Later
              </GlobalText>
            </Pressable>
            <Pressable onPress={onConfirm} style={styles.confirmWrapper}>
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                locations={[0, 0.3, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.confirmButton, { borderColor: colors.brand.gradientStart }]}
              >
                <GlobalText style={[typography.bodyText, { color: colors.button.primaryText }]}>
                  Apply Now
                </GlobalText>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: Dimensions.get('window').width - 70,
    maxWidth: 350,
  },
  modalContent: {
    borderRadius: 8,
    alignItems: 'center',
    padding: 24,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmWrapper: {
    flex: 1,
  },
  confirmButton: {
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default PremiumIconModal;
