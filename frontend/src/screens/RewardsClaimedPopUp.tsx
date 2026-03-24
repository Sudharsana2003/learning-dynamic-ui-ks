import React from 'react';
import { View, Text, StyleSheet, Modal, Pressable, Dimensions, Platform } from 'react-native';
import CoinStack from '../assets/RewardsScreen/CoinStack.svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';

interface RewardsClaimedPopUpProps {
  onClose: () => void;
  coinsEarned: number;
  visible?: boolean;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const RewardsClaimedPopUp: React.FC<RewardsClaimedPopUpProps> = ({
  onClose,
  coinsEarned,
  visible = true,
}) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const containerBg = isDark ? '#212121' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#000000';
  const borderColor = '#929596';

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          style={[
            styles.container,
            {
              backgroundColor: containerBg,
              borderColor: borderColor,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          {/* 1. Coin Stack */}
          <View style={styles.coinStackContainer}>
            <CoinStack width={175} height={98} />
          </View>

          {/* 2. Rewards Text Group */}
          <View style={styles.textGroup}>
            <Text style={[styles.rewardsClaimedText, { color: textColor }]}>
              {t('rewards_screen.rewards_popup.rewards_claimed')}
            </Text>

            {/* Branding color (+X coins) stays red/orange */}
            <Text style={[styles.coinAmountText, { color: colors.brand.primary }]}>
              +{coinsEarned} {t('profile_screen.coins')}!
            </Text>
          </View>

          {/* 3. Footer */}
          <Text style={[styles.footerText, { color: textColor }]}>
            {t('rewards_screen.rewards_popup.daily_check_in')}
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    width: SCREEN_WIDTH > 450 ? 403 : '90%',
    borderWidth: 0.5,
    borderRadius: 16,
    padding: SCREEN_WIDTH < 350 ? 16 : 24,
    alignItems: 'center',
    justifyContent: 'center',
    maxHeight: '90%',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.25,
        shadowRadius: 3,
      },
      android: { elevation: 4 },
    }),
  },
  coinStackContainer: {
    width: 175,
    height: 98,
    marginBottom: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textGroup: {
    alignItems: 'center',
    marginBottom: 24,
  },
  rewardsClaimedText: {
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
  },
  coinAmountText: {
    marginTop: 8,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
  },
  footerText: {
    width: '100%',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 24,
  },
});

export default RewardsClaimedPopUp;
