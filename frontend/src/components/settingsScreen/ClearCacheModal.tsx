import React from 'react';
import { View, StyleSheet, Pressable, Dimensions } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

interface ClearCacheModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm?: () => void;
}

const ClearCacheModal: React.FC<ClearCacheModalProps> = ({ visible, onClose, onConfirm }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const handleClearCache = async () => {
    if (onConfirm) {
      await onConfirm();
    }
    onClose();
  };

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
              { textAlign: 'center', marginBottom: 30, color: colors.text.primary },
            ]}
          >
            {t('clear_cache_modal.confirmation')}
          </GlobalText>
          <View style={styles.buttonContainer}>
            <Pressable
              onPress={onClose}
              style={[styles.cancelButton, { borderColor: colors.text.primary }]}
            >
              <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                {t('clear_cache_modal.cancel')}
              </GlobalText>
            </Pressable>
            <Pressable onPress={handleClearCache}>
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                locations={[0, 0.3, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.confirmButton, { borderColor: colors.brand.primary }]}
              >
                <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                  {t('clear_cache_modal.clear')}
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
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default ClearCacheModal;
