import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Modal from 'react-native-modal';
import GlobalText from '../common/GlobalText';
import { typography } from '../../theme/typography';
import { useTranslation } from 'react-i18next';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

interface MembershipSuccessModalProps {
  isVisible: boolean;
  onClose: () => void;
}

const MembershipSuccessModal: React.FC<MembershipSuccessModalProps> = ({ isVisible, onClose }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.7}
      animationIn="fadeIn"
      animationOut="fadeOut"
      animationInTiming={300}
      animationOutTiming={300}
      style={styles.modal}
    >
      <View style={styles.container}>
        <GlobalText style={styles.heading}>
          {t('membership_success_modal.heading', 'Purchase Successful!')}
        </GlobalText>
        <GlobalText style={styles.subHeading}>
          {t('membership_success_modal.sub_heading', 'Your membership is now active')}
        </GlobalText>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: colors.brand.primary }]}
          onPress={onClose}
          activeOpacity={0.2}
        >
          <GlobalText style={styles.buttonText}>
            {t('membership_success_modal.start_watching', 'Start Watching')}
          </GlobalText>
        </TouchableOpacity>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: scaleSize(350),
    backgroundColor: '#0F0F0F',
    borderRadius: scaleSize(16),
    padding: scaleSize(24),
    gap: scaleSize(24),
    alignItems: 'center',
  },
  heading: {
    ...typography.heading2,
    fontSize: scaleFontSize(20),
    fontFamily: 'Roboto_600SemiBold',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  subHeading: {
    ...typography.heading2,
    fontSize: scaleFontSize(15),
    color: '#FFFFFF',
    textAlign: 'center',
  },
  button: {
    width: scaleSize(274),
    borderRadius: scaleSize(6),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(56),
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    ...typography.bodyText,
    fontSize: scaleFontSize(15),
    fontFamily: 'Roboto_500Medium',
    color: '#FFFFFF',
  },
});

export default MembershipSuccessModal;
