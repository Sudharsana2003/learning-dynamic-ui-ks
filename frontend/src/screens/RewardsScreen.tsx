import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import BackButton from '@/components/StyledBackButton';
import GlobalText from '../components/common/GlobalText';
import { useUserBalance } from '@/contexts/UserBalanceContext';
import { useCheckIn } from '@/hooks/useCheckIn';

import LoginIcon from '../assets/RewardsScreen/login.svg';
import BellIcon from '../assets/RewardsScreen/bell.svg';
import YTIcon from '../assets/RewardsScreen/yt.svg';
import InstaIcon from '../assets/RewardsScreen/instagram.svg';
import FBIcon from '../assets/RewardsScreen/fb.svg';
import TwitterIcon from '../assets/RewardsScreen/twitter.svg';
import TickIcon from '../assets/RewardsScreen/tick.svg';
import CoinIcon from '../assets/RewardsScreen/coin.svg';

import RewardsClaimedPopUp from '../screens/RewardsClaimedPopUp';
import ComingSoonPopup from '../components/common/ComingSoonPopup';

const RewardsScreen = () => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const themeTextColor = colors.text.primary;
  const navigation = useNavigation<any>();
  const { balance } = useUserBalance();

  const [popupVisible, setPopupVisible] = React.useState(false);
  const showPopup = () => setPopupVisible(true);
  const hidePopup = () => setPopupVisible(false);
  const [comingSoonVisible, setComingSoonVisible] = React.useState(false);
  const showComingSoon = () => setComingSoonVisible(true);
  const hideComingSoon = () => setComingSoonVisible(false);

  const [rewardsPopupVisible, setRewardsPopupVisible] = useState(false);
  const [coinsEarned, setCoinsEarned] = useState(0);

  const {
    checkInStatus,
    isLoading: isLoadingStatus,
    isCheckingIn,
    error,
    fetchCheckInStatus,
    handleCheckIn: performCheckInAction,
    retryFetch,
    rewardsPopupTimeoutRef,
  } = useCheckIn({
    source: 'rewards_screen',
    onSuccess: (earnedCoins) => {
      setCoinsEarned(earnedCoins);
      setRewardsPopupVisible(true);

      // Clear any existing timeout
      if (rewardsPopupTimeoutRef.current) {
        clearTimeout(rewardsPopupTimeoutRef.current);
      }

      // Set timeout with ref for cleanup
      rewardsPopupTimeoutRef.current = setTimeout(() => {
        setRewardsPopupVisible(false);
        rewardsPopupTimeoutRef.current = null;
      }, 2000);
    },
  });

  // Fetch check-in status when screen comes into focus
  useFocusEffect(
    React.useCallback(() => {
      fetchCheckInStatus();
    }, [])
  );

  const handleCheckIn = () => {
    performCheckInAction();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header Section */}
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} color={themeTextColor} />
          <GlobalText style={[styles.headerTitle, { color: themeTextColor }]}>
            {t('rewards_screen.header.title')}
          </GlobalText>
        </View>

        {/* Balance Section */}
        <View style={styles.balanceSection}>
          <CoinIcon width={48} height={48} />
          <View style={styles.balanceTextGroup}>
            <Text style={[styles.balanceValue, { color: themeTextColor }]}>
              {balance !== null ? balance : '--'}
            </Text>
            <Text style={[styles.balanceLabel, { color: themeTextColor }]}>
              {t('rewards_screen.header.balance')}
            </Text>
          </View>
        </View>

        {/* Check-in Frame */}
        <View
          style={[
            styles.frame1,
            { backgroundColor: isDark ? '#1E1E1E' : colors.background.secondary },
          ]}
        >
          {isLoadingStatus ? (
            <ActivityIndicator size="large" color={themeTextColor} style={{ marginVertical: 20 }} />
          ) : error ? (
            <View style={styles.errorContainer}>
              <Text style={[styles.errorText, { color: '#FF6B6B' }]}>{error}</Text>
              <TouchableOpacity onPress={retryFetch} style={styles.retryButton}>
                <Text style={[styles.retryButtonText, { color: themeTextColor }]}>
                  {t('common.retry', 'Retry')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={[styles.checkInText, { color: themeTextColor }]}>
                {(() => {
                  const count = checkInStatus?.current_streak || 0;
                  const rawText = t('rewards_screen.check_in.checked_in_text');
                  const parts = rawText.split('{{count}}');
                  return (
                    <>
                      <Text>{parts[0]}</Text>
                      <Text style={{ color: '#FF9500', fontWeight: 'bold' }}>{count}</Text>
                      <Text>{parts[1]}</Text>
                    </>
                  );
                })()}
              </Text>

              <View style={styles.daysContainer}>
                {checkInStatus?.reward_schedule.map((item, index) => {
                  const isUpcoming = !item.is_completed;
                  const isToday =
                    item.day === checkInStatus.next_day_number &&
                    !item.is_completed &&
                    checkInStatus.can_checkin;
                  const subTextColor = isDark ? '#757575' : colors.text.secondary;

                  return (
                    <View
                      key={index}
                      style={[
                        styles.dayBox,
                        { backgroundColor: isDark ? '#2A2A2A' : colors.background.tertiary },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.dayAmtText,
                          {
                            color: isUpcoming ? themeTextColor : subTextColor,
                            marginBottom: scaleSize(6),
                          },
                        ]}
                      >
                        +
                        <Text style={isUpcoming ? { fontWeight: '900' } : { fontWeight: '700' }}>
                          {item.coins}
                        </Text>
                      </Text>

                      {item.is_completed ? (
                        <TickIcon
                          width={scaleSize(16)}
                          height={scaleSize(16)}
                          fill={themeTextColor}
                          color="#929596"
                          style={{ marginBottom: scaleSize(6) }}
                        />
                      ) : (
                        <CoinIcon
                          width={scaleSize(16)}
                          height={scaleSize(16)}
                          style={{ marginBottom: scaleSize(6) }}
                        />
                      )}

                      <Text
                        numberOfLines={1}
                        style={[
                          styles.dayLabelText,
                          { color: isUpcoming ? themeTextColor : subTextColor },
                        ]}
                      >
                        {isToday
                          ? t('rewards_screen.check_in.today')
                          : `${t('rewards_screen.check_in.day')} ${item.day}`}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleCheckIn}
                disabled={!checkInStatus?.can_checkin || isCheckingIn}
              >
                <LinearGradient
                  colors={
                    !checkInStatus?.can_checkin || isCheckingIn
                      ? ['#666', '#888']
                      : ['#CF2E4E', '#FF9500']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.checkInButton}
                >
                  {isCheckingIn ? (
                    <ActivityIndicator size="small" color={themeTextColor} />
                  ) : (
                    <Text style={[styles.checkInBtnText, { color: themeTextColor }]}>
                      {checkInStatus?.has_checked_in_today
                        ? t('rewards_screen.check_in.checked_in', 'Checked In!')
                        : `${t('rewards_screen.check_in.cta_prefix')} ${checkInStatus?.next_reward || 0} ${t('profile_screen.coins')}`}
                    </Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </>
          )}
        </View>

        <Text style={[styles.earnRewardsHeader, { color: themeTextColor }]}>
          {t('rewards_screen.earn_rewards.title')}
        </Text>

        {/* Tasks */}
        <TaskItem
          Icon={LoginIcon}
          title={t('rewards_screen.earn_rewards.tasks.login_google')}
          reward={`+30 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.login')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
        <TaskItem
          Icon={BellIcon}
          title={t('rewards_screen.earn_rewards.tasks.notifications')}
          reward={`+20 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.turn_on')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
        <TaskItem
          Icon={YTIcon}
          title={t('rewards_screen.earn_rewards.tasks.youtube')}
          reward={`+50 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
        <TaskItem
          Icon={InstaIcon}
          title={t('rewards_screen.earn_rewards.tasks.instagram')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
        <TaskItem
          Icon={FBIcon}
          title={t('rewards_screen.earn_rewards.tasks.facebook')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
        <TaskItem
          Icon={TwitterIcon}
          title={t('rewards_screen.earn_rewards.tasks.twitter')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
          onPress={showComingSoon}
        />
      </ScrollView>
      <ComingSoonPopup
        visible={comingSoonVisible}
        message={t('common.coming_soon_popup.message')}
        onClose={hideComingSoon}
      />
      <RewardsClaimedPopUp
        visible={rewardsPopupVisible}
        coinsEarned={coinsEarned}
        onClose={() => setRewardsPopupVisible(false)}
      />
    </SafeAreaView>
  );
};

const TaskItem = ({ Icon, title, reward, btnText, themeTextColor, bgColor, onPress }: any) => (
  <View style={[styles.taskContainer, { backgroundColor: bgColor }]}>
    <View style={styles.taskLeftSection}>
      <View style={styles.iconContainer}>
        <Icon width={44} height={44} fill={themeTextColor} color={themeTextColor} />
      </View>
      <View>
        <Text style={[styles.taskTitleText, { color: themeTextColor }]}>{title}</Text>
        <View style={styles.rewardRow}>
          <CoinIcon style={styles.rewardCoinIcon} width={16} height={16} />
          <Text style={[styles.rewardValueText, { color: themeTextColor }]}>{reward}</Text>
        </View>
      </View>
    </View>

    <TouchableOpacity activeOpacity={0.8} onPress={onPress}>
      <LinearGradient
        colors={['#CF2E4E', '#FF9500']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.actionButton}
      >
        <Text style={[styles.actionBtnText, { color: themeTextColor }]}>{btnText}</Text>
      </LinearGradient>
    </TouchableOpacity>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingTop: scaleSize(16),
    paddingBottom: scaleSize(40),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: scaleSize(16),
    paddingBottom: scaleSize(6),
  },
  headerTitle: {
    fontSize: scaleFontSize(20),
    fontWeight: '500',
    marginLeft: scaleSize(12),
  },
  balanceSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scaleSize(16),
    marginTop: scaleSize(10),
    marginBottom: scaleSize(20),
  },
  balanceTextGroup: { marginLeft: scaleSize(12) },
  balanceValue: {
    fontFamily: 'Roboto',
    fontWeight: '700',
    fontSize: scaleSize(24),
    marginBottom: scaleSize(8),
  },
  balanceLabel: { fontFamily: 'Roboto', fontWeight: '400', fontSize: scaleSize(14) },
  frame1: {
    borderRadius: 6,
    padding: scaleSize(16),
    marginBottom: scaleSize(24),
    marginHorizontal: scaleSize(16),
  },
  checkInText: {
    fontFamily: 'Roboto',
    fontSize: scaleSize(16),
    fontWeight: '400',
    marginBottom: scaleSize(16),
  },
  errorContainer: {
    alignItems: 'center',
    marginVertical: scaleSize(16),
  },
  errorText: {
    fontSize: scaleSize(14),
    marginBottom: scaleSize(12),
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: scaleSize(20),
    paddingVertical: scaleSize(8),
    borderRadius: scaleSize(20),
    borderWidth: 1,
    borderColor: '#FF6B6B',
  },
  retryButtonText: {
    fontSize: scaleSize(14),
    fontWeight: '600',
  },
  daysContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: scaleSize(16),
  },
  dayBox: {
    flex: 1,
    maxWidth: scaleSize(51),
    minHeight: scaleSize(81),
    borderRadius: scaleSize(6),
    paddingTop: scaleSize(8),
    paddingBottom: scaleSize(8),
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginHorizontal: scaleSize(2),
  },
  dayAmtText: { fontFamily: 'Roboto', fontSize: scaleSize(15) },
  dayLabelText: {
    fontFamily: 'Roboto',
    fontWeight: '400',
    fontSize: scaleSize(13),
    textAlign: 'center',
  },
  checkInButton: {
    width: '100%',
    height: scaleSize(35),
    borderRadius: scaleSize(25),
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkInBtnText: { fontFamily: 'Roboto', fontSize: scaleSize(16), fontWeight: 'bold' },
  earnRewardsHeader: {
    fontFamily: 'Roboto',
    fontWeight: '600',
    fontSize: scaleSize(20),
    marginBottom: scaleSize(16),
    paddingHorizontal: scaleSize(16),
  },
  taskContainer: {
    height: scaleSize(78),
    borderRadius: scaleSize(10),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: scaleSize(16),
    marginHorizontal: scaleSize(16),
    marginBottom: 16,
  },
  taskLeftSection: { flexDirection: 'row', alignItems: 'center' },
  iconContainer: {
    width: scaleSize(44),
    height: scaleSize(44),
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: scaleSize(12),
  },
  taskTitleText: { fontFamily: 'Roboto', fontSize: scaleSize(15), fontWeight: '500' },
  rewardRow: { flexDirection: 'row', alignItems: 'center', marginTop: scaleSize(4) },
  rewardValueText: { fontSize: scaleSize(16), fontFamily: 'Roboto' },
  actionButton: {
    width: scaleSize(85),
    height: scaleSize(34),
    borderRadius: scaleSize(25),
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: scaleSize(1),
    borderColor: '#CF2E4E',
  },
  actionBtnText: { fontFamily: 'Roboto', fontSize: scaleSize(14), fontWeight: '700' },
  rewardCoinIcon: { marginRight: scaleSize(4) },
});

export default RewardsScreen;
