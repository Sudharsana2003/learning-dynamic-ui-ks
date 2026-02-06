import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '@/types/navigation';
import DualCoinIcon from '../assets/profilePage/DualCoinIcon.svg';
import LeftArrowIcon from '../assets/profilePage/LeftArrow.svg';
import RightArrowIcon from '../assets/profilePage/RightArrow.svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useUserBalance } from '../contexts/UserBalanceContext';
import ComingSoonPopup from '../components/common/ComingSoonPopup';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';

type MyWalletScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'MyWalletScreen'>;

const MyWalletScreen: React.FC = () => {
  const [autoplay, setAutoplay] = useState(true);
  const [isComingSoonPopupVisible, setIsComingSoonPopupVisible] = useState(false);
  const navigation = useNavigation<MyWalletScreenNavigationProp>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { balance: coinBalance } = useUserBalance();

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background.primary }]}
      edges={['left', 'right']}
    >
      <StatusBar barStyle="light-content" />

      {/* --- Header Section --- */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
        >
          <LeftArrowIcon
            width={scaleSize(10)}
            height={scaleSize(18)}
            fill={colors.text.primary}
            color={colors.text.primary}
          />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text.primary }]}>
          {t('my_wallet_screen.title')}
        </Text>
      </View>

      {/* --- Coin Display Section --- */}
      <View style={styles.content}>
        <DualCoinIcon width={scaleSize(111.4)} height={scaleSize(90)} />

        {/* Balance Information */}
        <View style={styles.balanceRow}>
          <View style={styles.balanceItem}>
            <Text style={[styles.balanceLabel, { color: colors.text.secondary }]}>
              {t('profile_screen.coins')}
            </Text>
            <Text style={[styles.balanceValue, { color: colors.text.primary }]}>{coinBalance}</Text>
          </View>
          <View style={styles.balanceItem}>
            <Text style={[styles.balanceLabel, { color: colors.text.secondary }]}>
              {t('my_wallet_screen.reward_coins')}
            </Text>
            <Text style={[styles.balanceValue, { color: colors.text.primary }]}>0</Text>
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.btnContainer}
          onPress={() => navigation.navigate('MembershipScreen')}
        >
          <LinearGradient
            colors={['#CF2E4E', '#FF9500']}
            start={{ x: 0.5395, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradientBtn}
          >
            <Text style={[styles.btnText, { color: colors.text.primary }]}>
              {t('my_wallet_screen.top_up')}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* --- Navigation List --- */}
      <View style={styles.listSection}>
        <MenuRow
          label={t('my_wallet_screen.transaction_history')}
          textColor={colors.text.primary}
          onPress={() => navigation.navigate('TransactionHistoryScreen')}
        />
        <MenuRow
          label={t('my_wallet_screen.reward_coins')}
          textColor={colors.text.primary}
          onPress={() => navigation.navigate('RewardsScreen')}
        />
        <MenuRow
          label={t('my_wallet_screen.consumption_records')}
          textColor={colors.text.primary}
          onPress={() => navigation.navigate('ConsumptionRecordsScreen')}
        />

        {/* Toggle Switch Row */}
        <View style={styles.listItem}>
          <Text style={[styles.listItemText, { color: colors.text.primary }]}>
            {t('my_wallet_screen.autoplay_next_video')}
          </Text>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => setAutoplay(!autoplay)}
            style={[styles.toggleTrack, { backgroundColor: autoplay ? '#CF2E4E' : '#000' }]}
          >
            <View
              style={[styles.toggleThumb, { alignSelf: autoplay ? 'flex-end' : 'flex-start' }]}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Coming Soon Popup */}
      <ComingSoonPopup
        visible={isComingSoonPopupVisible}
        message={t('common.coming_soon_popup.message')}
        onClose={() => setIsComingSoonPopupVisible(false)}
      />
    </SafeAreaView>
  );
};

const MenuRow = ({
  label,
  textColor,
  onPress,
}: {
  label: string;
  textColor: string;
  onPress?: () => void;
}) => {
  return (
    <TouchableOpacity style={styles.listItem} activeOpacity={0.6} onPress={onPress}>
      <Text style={[styles.listItemText, { color: textColor }]}>{label}</Text>
      <RightArrowIcon
        width={scaleSize(6)}
        height={scaleSize(10)}
        fill={textColor}
        color={textColor}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scaleSize(20),
    paddingVertical: scaleSize(8),
    marginTop: Platform.OS === 'android' ? scaleSize(20) : 0,
  },
  backButton: {
    marginRight: scaleSize(16),
  },
  headerTitle: {
    fontSize: scaleFontSize(20),
    fontWeight: '500',
    fontFamily: 'Inter',
    lineHeight: scaleFontSize(24),
  },
  content: {
    alignItems: 'center',
    marginTop: scaleSize(40),
  },
  balanceRow: {
    flexDirection: 'row',
    width: scaleSize(206),
    justifyContent: 'space-between',
    marginVertical: scaleSize(32),
  },
  balanceItem: {
    alignItems: 'center',
  },
  balanceLabel: {
    fontFamily: 'Roboto',
    fontWeight: '400',
    fontSize: scaleFontSize(14),
    lineHeight: scaleFontSize(18),
    textAlign: 'center',
    marginBottom: scaleSize(8),
  },
  balanceValue: {
    fontSize: scaleFontSize(30),
    fontWeight: 'bold',
    lineHeight: scaleFontSize(36),
  },
  btnContainer: {
    width: scaleSize(251),
    height: scaleSize(35),
    borderRadius: scaleSize(25),
    overflow: 'hidden',
    borderWidth: scaleSize(1),
    borderColor: '#CF2E4E',
  },
  gradientBtn: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnText: {
    fontWeight: '500',
    fontSize: scaleFontSize(16),
    lineHeight: scaleFontSize(20),
  },
  listSection: {
    marginTop: scaleSize(48),
    paddingHorizontal: scaleSize(20),
  },
  listItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: scaleSize(4),
    marginBottom: scaleSize(16),
  },
  listItemText: {
    fontSize: scaleFontSize(16),
    fontFamily: 'Roboto',
    fontWeight: '400',
    lineHeight: scaleFontSize(20),
  },
  toggleTrack: {
    width: scaleSize(34),
    height: scaleSize(18),
    borderRadius: scaleSize(100),
    paddingHorizontal: scaleSize(2),
    justifyContent: 'center',
  },
  toggleThumb: {
    width: scaleSize(14),
    height: scaleSize(14),
    backgroundColor: '#FFF',
    borderRadius: scaleSize(7),
    elevation: 2,
    shadowColor: '#272727',
    shadowOffset: { width: 0, height: scaleSize(2) },
    shadowOpacity: 0.1,
  },
});

export default MyWalletScreen;
