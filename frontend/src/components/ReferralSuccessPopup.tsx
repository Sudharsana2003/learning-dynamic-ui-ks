import React from 'react';
import { View, StyleSheet, TouchableOpacity, Modal, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import GlobalText from './common/GlobalText';
import { scaleFontSize, scaleSize } from '../utils/responsiveUtils';
import GiftIcon from '../assets/ReferralScreen/Gift.svg';
import FlashIcon from '../assets/ReferralScreen/Flash.svg';

interface ReferralSuccessPopupProps {
  visible: boolean;
  coinsEarned?: number;
  onClose: () => void;
  onClaim: () => void;
}

const ReferralSuccessPopup: React.FC<ReferralSuccessPopupProps> = ({
  visible,
  coinsEarned = 50,
  onClose,
  onClaim,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.modalWrapper}>
          {/* Flash burst — absolutely positioned behind the whole popup */}
          <View style={styles.flashWrapper} pointerEvents="none">
            <FlashIcon width={scaleSize(340)} height={scaleSize(340)} />
          </View>

          {/* Gift icon floating above card */}
          <View style={styles.headerIconWrapper}>
            <GiftIcon width={scaleSize(90)} height={scaleSize(90)} />
          </View>

          {/* Card body */}
          <View
            style={[
              styles.container,
              {
                backgroundColor: colors.background.card,
                borderColor: colors.border.primary,
              },
            ]}
          >
            {/* Close button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
            >
              <View
                style={[
                  styles.closeIconBox,
                  {
                    backgroundColor: colors.background.secondary,
                    borderColor: colors.border.primary,
                  },
                ]}
              >
                <GlobalText style={[styles.closeIcon, { color: colors.text.primary }]}>
                  ✕
                </GlobalText>
              </View>
            </TouchableOpacity>

            {/* Content */}
            <View style={styles.content}>
              <GlobalText style={[styles.title, { color: colors.text.primary }]}>
                {t('referral_success_popup.title')}
              </GlobalText>

              <GlobalText style={[styles.description, { color: colors.text.secondary }]}>
                {t('referral_success_popup.description', { coins: coinsEarned })}
              </GlobalText>

              {/* Claim Rewards gradient button */}
              <TouchableOpacity
                activeOpacity={0.85}
                style={styles.claimButtonWrapper}
                onPress={onClaim}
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
                  style={styles.claimButton}
                >
                  <GlobalText style={styles.claimButtonText} numberOfLines={1} adjustsFontSizeToFit>
                    {t('referral_success_popup.claim_button')}
                  </GlobalText>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  modalWrapper: {
    width: '85%',
    maxWidth: 360,
    alignItems: 'center',
  },
  flashWrapper: {
    position: 'absolute',
    top: scaleSize(-125),
    alignSelf: 'center',
    zIndex: 0,
  },
  headerIconWrapper: {
    marginBottom: scaleSize(-56),
    zIndex: 2,
    elevation: Platform.OS === 'android' ? 10 : 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    borderRadius: scaleSize(10),
    paddingTop: scaleSize(74),
    paddingBottom: scaleSize(28),
    paddingHorizontal: scaleSize(24),
    alignItems: 'center',
    borderWidth: 1,
    zIndex: 1,
  },
  closeButton: {
    position: 'absolute',
    right: scaleSize(16),
    top: scaleSize(16),
    zIndex: 1,
  },
  closeIconBox: {
    width: scaleSize(32),
    height: scaleSize(32),
    borderRadius: scaleSize(16),
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: {
    fontSize: scaleFontSize(13),
    fontWeight: '600',
  },
  content: {
    width: '100%',
    alignItems: 'center',
    gap: scaleSize(12),
  },
  title: {
    fontFamily: 'Roboto',
    fontSize: scaleFontSize(24),
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    fontFamily: 'Roboto',
    fontSize: scaleFontSize(16),
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: scaleFontSize(23),
  },
  claimButtonWrapper: {
    width: '100%',
    borderRadius: scaleSize(37),
    overflow: 'hidden',
    marginTop: scaleSize(4),
  },
  claimButton: {
    paddingVertical: scaleSize(14),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: scaleSize(37),
  },
  claimButtonText: {
    fontSize: scaleFontSize(20),
    fontWeight: '600',
    color: '#FFFFFF',
  },
});

export default ReferralSuccessPopup;
