import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next'; // Added for translation
import GlobalText from './GlobalText';
import ComingSoonPopup from './ComingSoonPopup';
import { typography } from '../../theme/typography';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

import PlayIcon from '../../assets/profilePage/play.svg';
import DownloadIcon from '../../assets/profilePage/download.svg';
import HdIcon from '../../assets/profilePage/hd.svg';
import StarIcon from '../../assets/profilePage/star.svg';

interface JoinMembershipCardProps {
  onJoinPress: () => void;
  discountPercent?: number;
}

const JoinMembershipCard: React.FC<JoinMembershipCardProps> = ({
  onJoinPress,
  discountPercent,
}) => {
  const { t } = useTranslation(); // Initialize translation hook
  const { colors } = useTheme();
  const [isComingSoonPopupVisible, setIsComingSoonPopupVisible] = useState(false);

  const handleJoinPress = () => {
    onJoinPress();
  };

  return (
    <View style={styles.wrapper}>
      {discountPercent !== undefined && (
        <View style={styles.discountBadge}>
          <GlobalText style={styles.discountText}>
            {t('membership_card.discount_off', { percent: discountPercent })}
          </GlobalText>
        </View>
      )}

      <LinearGradient
        colors={[colors.premium.gradientStart, colors.premium.gradientEnd]}
        locations={[0.5145, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.container, { borderColor: colors.text.muted }]}
      >
        <View style={styles.middleRow}>
          <View style={styles.textContainer}>
            <GlobalText style={styles.title}>{t('membership_card.title')}</GlobalText>
            <GlobalText style={styles.subtitle}>{t('membership_card.subtitle')}</GlobalText>
          </View>

          <TouchableOpacity style={styles.joinButton} onPress={handleJoinPress}>
            <GlobalText style={styles.joinButtonText}>
              {t('membership_card.join_button')}
            </GlobalText>
          </TouchableOpacity>
        </View>

        <View style={styles.lowerRow}>
          <View style={styles.benefitColumn}>
            <View style={styles.benefitRow}>
              <PlayIcon width={scaleSize(18)} height={scaleSize(18)} />
              <GlobalText style={styles.benefitText}>
                {t('membership_card.benefit_unlimited')}
              </GlobalText>
            </View>

            <View style={styles.benefitRow}>
              <HdIcon width={scaleSize(18)} height={scaleSize(18)} />
              <GlobalText style={styles.benefitText}>{t('membership_card.benefit_hd')}</GlobalText>
            </View>
          </View>

          <View style={styles.benefitColumn}>
            <View style={styles.benefitRow}>
              <DownloadIcon width={scaleSize(18)} height={scaleSize(18)} />
              <GlobalText style={styles.benefitText}>
                {t('membership_card.benefit_download')}
              </GlobalText>
            </View>

            <View style={styles.benefitRow}>
              <StarIcon width={scaleSize(18)} height={scaleSize(18)} />
              <GlobalText style={styles.benefitText}>
                {t('membership_card.benefit_points')}
              </GlobalText>
            </View>
          </View>
        </View>
      </LinearGradient>

      <ComingSoonPopup
        visible={isComingSoonPopupVisible}
        message={t('common.coming_soon_popup.message')}
        onClose={() => setIsComingSoonPopupVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
  },
  container: {
    width: '100%',
    minHeight: scaleSize(140),
    justifyContent: 'space-between',
    paddingVertical: scaleSize(16),
    paddingHorizontal: scaleSize(14),
    borderRadius: scaleSize(10),
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  middleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textContainer: {
    flex: 1,
  },
  title: {
    ...typography.bodyText,
    fontSize: scaleFontSize(18),
    fontWeight: '700',
    color: '#673B21',
  },
  subtitle: {
    fontSize: scaleFontSize(13),
    color: '#6A3F12',
    marginTop: scaleSize(4),
  },
  joinButton: {
    width: scaleSize(103),
    height: scaleSize(30),
    borderRadius: scaleSize(10),
    backgroundColor: '#673B21',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: scaleSize(8),
  },
  joinButtonText: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(14),
    fontWeight: '600',
  },
  lowerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: scaleSize(12),
  },
  benefitColumn: {
    flex: 1,
    gap: scaleSize(12),
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(8),
  },
  benefitText: {
    fontSize: scaleFontSize(14),
    color: '#673B21',
  },
  discountBadge: {
    position: 'absolute',
    top: -scaleSize(10),
    right: scaleSize(12),
    minWidth: scaleSize(63),
    height: scaleSize(26),
    backgroundColor: '#FF3B30',
    borderTopLeftRadius: scaleSize(23),
    borderTopRightRadius: scaleSize(16),
    borderBottomLeftRadius: scaleSize(23),
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: scaleSize(8),
    zIndex: 10,
  },
  discountText: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(12),
    fontWeight: '700',
  },
});

export default JoinMembershipCard;
