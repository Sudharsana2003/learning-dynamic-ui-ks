import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Linking,
  AppState,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import BackButton from '@/components/StyledBackButton';
import GlobalText from '../components/common/GlobalText';
import { useUserBalance } from '@/contexts/UserBalanceContext';
import { useCheckIn } from '@/hooks/useCheckIn';
import { getAvailableRewards, claimReward, getReferralStats } from '@/api/rewards';
import { trackEvent } from '@/services/posthog';
import { toggleNotificationPreference } from '@/utils/notificationPreferences';

import GiftIcon from '../assets/ReferralScreen/Gift.svg';
import LoginIcon from '../assets/RewardsScreen/login.svg';
import BellIcon from '../assets/RewardsScreen/bell.svg';
import YTIcon from '../assets/RewardsScreen/yt.svg';
import InstaIcon from '../assets/RewardsScreen/instagram.svg';
import FBIcon from '../assets/RewardsScreen/fb.svg';
import TwitterIcon from '../assets/RewardsScreen/twitter.svg';
import TickIcon from '../assets/RewardsScreen/tick.svg';
import CoinIcon from '../assets/RewardsScreen/coin.svg';

import RewardsClaimedPopUp from '../screens/RewardsClaimedPopUp';
import NotificationEnableModal from '@/components/rewards/NotificationEnableModal';
import { AvailableRewardItem } from '../types/checkin';
import { playCheckinReward } from '@/utils/soundEffects';

const TASK_ICON_MAP: Record<string, React.ComponentType<any>> = {
  google_login: LoginIcon,
  enable_notifications: BellIcon,
  follow_youtube: YTIcon,
  follow_instagram: InstaIcon,
  follow_facebook: FBIcon,
  follow_twitter: TwitterIcon,
};

const TASK_BTN_KEY_MAP: Record<string, string> = {
  google_login: 'login',
  enable_notifications: 'turn_on',
  follow_youtube: 'follow',
  follow_instagram: 'follow',
  follow_facebook: 'follow',
  follow_twitter: 'follow',
};

const RewardsScreen = () => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const themeTextColor = colors.text.primary;
  const navigation = useNavigation<any>();
  const { balance, refreshBalance } = useUserBalance();

  const [rewardsPopupVisible, setRewardsPopupVisible] = useState(false);
  const [coinsEarned, setCoinsEarned] = useState(0);

  const [availableRewards, setAvailableRewards] = useState<AvailableRewardItem[]>([]);
  const [claimingTaskType, setClaimingTaskType] = useState<string | null>(null);
  const [notificationModalVisible, setNotificationModalVisible] = useState(false);
  const [referralRewardPerInvite, setReferralRewardPerInvite] = useState<number>(0);
  const [referralSystemActive, setReferralSystemActive] = useState(false);

  // Pending external-link claim: set when user leaves to YouTube/Instagram/etc.
  const pendingExternalClaimRef = useRef<string | null>(null);
  // Tracks whether this screen is the active navigation screen.
  const isFocusedRef = useRef(false);
  const appStatePrevRef = useRef(AppState.currentState);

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
      playCheckinReward();

      if (rewardsPopupTimeoutRef.current) {
        clearTimeout(rewardsPopupTimeoutRef.current);
      }

      rewardsPopupTimeoutRef.current = setTimeout(() => {
        setRewardsPopupVisible(false);
        rewardsPopupTimeoutRef.current = null;
      }, 2000);
    },
  });

  const fetchAvailableRewards = async () => {
    try {
      const [rewardsResponse, referralResponse] = await Promise.all([
        getAvailableRewards(),
        getReferralStats(),
      ]);
      setAvailableRewards(rewardsResponse.data.rewards ?? []);
      setReferralRewardPerInvite(referralResponse.data.reward_per_referral ?? 0);
      setReferralSystemActive(referralResponse.data.system_active === true);
    } catch (err) {
      console.error('Failed to fetch available rewards:', err);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      isFocusedRef.current = true;
      fetchCheckInStatus();
      fetchAvailableRewards().then(() => {
        // Case: user navigated away, came back to app, then navigated back to this screen
        if (pendingExternalClaimRef.current) {
          const taskType = pendingExternalClaimRef.current;
          pendingExternalClaimRef.current = null;
          executeClaim(taskType);
        }
      });
      return () => {
        isFocusedRef.current = false;
      };
    }, [])
  );

  // Case: user is already on this screen, opens external app, comes back (no navigation change)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground =
        appStatePrevRef.current === 'background' || appStatePrevRef.current === 'inactive';
      if (
        wasBackground &&
        nextState === 'active' &&
        isFocusedRef.current &&
        pendingExternalClaimRef.current
      ) {
        const taskType = pendingExternalClaimRef.current;
        pendingExternalClaimRef.current = null;
        executeClaim(taskType);
      }
      appStatePrevRef.current = nextState;
    });
    return () => sub.remove();
  }, []);

  const handleCheckIn = () => {
    performCheckInAction();
  };

  // Calls the claim API and shows the popup. Used both directly and after returning from external app.
  const executeClaim = async (taskType: string) => {
    setClaimingTaskType(taskType);
    try {
      const response = await claimReward(taskType);
      if (response.data.success) {
        const earned = response.data.coins_earned as number;

        await trackEvent('reward_task_claimed', {
          task_type: taskType,
          coins_earned: earned,
        });

        setCoinsEarned(earned);
        setRewardsPopupVisible(true);

        if (rewardsPopupTimeoutRef.current) {
          clearTimeout(rewardsPopupTimeoutRef.current);
        }
        rewardsPopupTimeoutRef.current = setTimeout(() => {
          setRewardsPopupVisible(false);
          rewardsPopupTimeoutRef.current = null;
        }, 2000);

        await Promise.all([refreshBalance(true), fetchAvailableRewards()]);
      }
    } catch (err: any) {
      console.error('Failed to claim reward:', err);
    } finally {
      setClaimingTaskType(null);
    }
  };

  const handleClaimReward = async (taskType: string, externalUrl: string | null) => {
    if (claimingTaskType) return;

    if (taskType === 'enable_notifications') {
      const { status } = await Notifications.getPermissionsAsync();

      if (status === 'denied') {
        setNotificationModalVisible(true);
        return;
      }

      if (status !== 'granted') {
        const { status: newStatus } = await Notifications.requestPermissionsAsync();
        if (newStatus !== 'granted') {
          setNotificationModalVisible(true);
          return;
        }
      }

      try {
        await toggleNotificationPreference(true);
      } catch (err) {
        console.error('Failed to enable notification preference:', err);
      }
    }

    if (externalUrl) {
      try {
        // Store the pending claim — actual API call + popup happens when user returns to app
        pendingExternalClaimRef.current = taskType;
        await Linking.openURL(externalUrl);
      } catch (err) {
        console.error('Failed to open external URL:', err);
        pendingExternalClaimRef.current = null;
      }
      return;
    }

    await executeClaim(taskType);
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
                      <Text style={{ color: colors.brand.gradientStart, fontWeight: 'bold' }}>
                        {count}
                      </Text>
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
                      : [
                          colors.brand.gradientStart,
                          colors.brand.gradientMid,
                          colors.brand.gradientEnd,
                        ]
                  }
                  locations={[0, 0.3, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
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
        {availableRewards
          .filter(({ can_claim }) => can_claim)
          .map(({ task, can_claim }) => {
            const Icon = TASK_ICON_MAP[task.task_type] ?? CoinIcon;
            const btnKey = TASK_BTN_KEY_MAP[task.task_type] ?? 'follow';
            const isClaiming = claimingTaskType === task.task_type;

            const btnText = isClaiming
              ? ''
              : can_claim
                ? t(`rewards_screen.earn_rewards.buttons.${btnKey}`)
                : t('rewards_screen.earn_rewards.buttons.claimed', 'Claimed');

            return (
              <TaskItem
                key={task.task_type}
                Icon={Icon}
                title={task.title}
                reward={`+${task.coin_reward} ${t('profile_screen.coins')}`}
                btnText={btnText}
                canClaim={can_claim}
                isClaiming={isClaiming}
                themeTextColor={themeTextColor}
                isDark={isDark}
                bgColor={isDark ? '#212121' : colors.background.secondary}
                onPress={
                  can_claim ? () => handleClaimReward(task.task_type, task.external_url) : undefined
                }
              />
            );
          })}

        {referralSystemActive && (
          <TaskItem
            Icon={GiftIcon}
            title={t('referral_screen.title')}
            reward={`+${referralRewardPerInvite * 5} ${t('profile_screen.coins')}`}
            btnText={t('referral_screen.invite_button', 'Invite')}
            canClaim={true}
            isClaiming={false}
            themeTextColor={themeTextColor}
            isDark={isDark}
            bgColor={isDark ? '#212121' : colors.background.secondary}
            onPress={() => navigation.navigate('ReferralScreen')}
          />
        )}
      </ScrollView>
      <RewardsClaimedPopUp
        visible={rewardsPopupVisible}
        coinsEarned={coinsEarned}
        onClose={() => setRewardsPopupVisible(false)}
      />
      <NotificationEnableModal
        visible={notificationModalVisible}
        onClose={() => setNotificationModalVisible(false)}
      />
    </SafeAreaView>
  );
};

interface TaskItemProps {
  Icon: React.ComponentType<any>;
  title: string;
  reward: string;
  btnText: string;
  canClaim: boolean;
  isClaiming: boolean;
  themeTextColor: string;
  isDark: boolean;
  bgColor: string;
  onPress?: () => void;
}

const TaskItem = ({
  Icon,
  title,
  reward,
  btnText,
  canClaim,
  isClaiming,
  themeTextColor,
  bgColor,
  onPress,
}: TaskItemProps) => {
  const { colors } = useTheme();
  return (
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

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onPress}
        disabled={isClaiming || (!canClaim && onPress === undefined)}
      >
        <LinearGradient
          colors={
            canClaim
              ? [colors.brand.gradientStart, colors.brand.gradientMid, colors.brand.gradientEnd]
              : ['#666', '#888']
          }
          locations={[0, 0.3, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.actionButton}
        >
          {isClaiming ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={[styles.actionBtnText, { color: themeTextColor }]}>{btnText}</Text>
          )}
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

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
    borderRadius: scaleSize(10),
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
    borderRadius: scaleSize(10),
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
    borderRadius: scaleSize(10),
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnText: { fontFamily: 'Roboto', fontSize: scaleSize(14), fontWeight: '700' },
  rewardCoinIcon: { marginRight: scaleSize(4) },
});

export default RewardsScreen;
