import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import CalendarIcon from '@/assets/homeScreen/calender.svg';
import TwoCoinsIcon from '@/assets/homeScreen/coin_group.svg';
import { useTheme } from '@/contexts/ThemeContext';
import MaskedView from '@react-native-masked-view/masked-view';
import { useTranslation } from 'react-i18next';
import RewardsClaimedPopUp from '@/screens/RewardsClaimedPopUp';
import { useCheckIn } from '@/hooks/useCheckIn';
import { playCheckinReward } from '@/utils/soundEffects';

interface DayCardProps {
  day: string;
  amount: string;
  isToday?: boolean;
  isCompleted?: boolean;
}

const DayCard = ({ day, amount, isToday, isCompleted }: DayCardProps) => {
  const { colors } = useTheme();
  const isWhiteTheme = colors.background.primary === '#FFFFFF';

  return (
    <View
      style={[
        styles.card,
        isToday ? styles.todayCardContainer : styles.futureCard,
        !isToday && {
          backgroundColor: colors.background.primary,
          borderColor: colors.border.primary,
        },
        isWhiteTheme && isToday && styles.todayCardLight,
        isCompleted && styles.completedCard,
      ]}
    >
      <View style={styles.cardContent}>
        <MaskedView maskElement={<Text style={styles.amountText}>{amount}</Text>}>
          <LinearGradient
            colors={['#EBBE55', '#F1D27E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <Text style={[styles.amountText, styles.transparentText]}>{amount}</Text>
          </LinearGradient>
        </MaskedView>
        <View style={styles.coinContainer}>
          <TwoCoinsIcon width={45} height={45} />
        </View>
      </View>

      {isToday ? (
        <LinearGradient colors={['#EBBE55', '#F1D27E']} style={styles.commonBadge}>
          <Text style={styles.todayLabelText}>{day}</Text>
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.commonBadge,
            styles.futureBadgeColor,
            { backgroundColor: colors.text.disabled },
          ]}
        >
          <Text style={[styles.dayText, { color: colors.text.primary }]}>{day}</Text>
        </View>
      )}
    </View>
  );
};

export default function DailyCheckInPopUp({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const [rewardsPopupVisible, setRewardsPopupVisible] = useState(false);
  const [coinsEarned, setCoinsEarned] = useState(0);

  const {
    checkInStatus,
    isLoading,
    isCheckingIn,
    error,
    fetchCheckInStatus,
    handleCheckIn: performCheckInAction,
    retryFetch,
    rewardsPopupTimeoutRef,
  } = useCheckIn({
    source: 'popup',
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

  useEffect(() => {
    if (visible) {
      fetchCheckInStatus();
    }
  }, [visible]);

  const handleCheckIn = () => {
    performCheckInAction();
  };

  const renderDayCards = () => {
    if (!checkInStatus) {
      return null;
    }

    return checkInStatus.reward_schedule.map((item, index) => {
      const isToday =
        item.day === checkInStatus.next_day_number &&
        !item.is_completed &&
        checkInStatus.can_checkin;

      if (item.day === 7) {
        return (
          <View
            key={item.day}
            style={[
              styles.day7Card,
              styles.futureCard,
              {
                backgroundColor: colors.background.primary,
                borderColor: colors.border.primary,
              },
              colors.background.primary === '#FFFFFF' && styles.futureCardLight,
              item.is_completed && styles.completedCard,
            ]}
          >
            <View style={styles.cardContent}>
              <MaskedView maskElement={<Text style={styles.amountText}>+{item.coins}</Text>}>
                <LinearGradient
                  colors={['#EBBE55', '#F1D27E']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={[styles.amountText, styles.transparentText]}>+{item.coins}</Text>
                </LinearGradient>
              </MaskedView>

              <View style={styles.coinContainer}>
                <TwoCoinsIcon width={45} height={45} />
              </View>
            </View>
            <View
              style={[
                styles.commonBadge,
                styles.futureBadgeColor,
                { backgroundColor: colors.text.disabled },
              ]}
            >
              <Text style={[styles.dayText, { color: colors.text.primary }]}>
                {t('daily_check_in_popup.day_7', 'Day 7')}
              </Text>
            </View>
          </View>
        );
      }

      return (
        <DayCard
          key={item.day}
          day={
            isToday
              ? t('daily_check_in_popup.today', 'Today')
              : t('daily_check_in_popup.day_n', `Day ${item.day}`, { day: item.day })
          }
          amount={`+${item.coins}`}
          isToday={isToday}
          isCompleted={item.is_completed}
        />
      );
    });
  };

  return (
    <>
      <Modal visible={visible} transparent animationType="fade">
        <View style={[styles.overlay, { backgroundColor: 'rgba(0,0,0,0.8)' }]}>
          <View style={styles.modalWrapper}>
            <View style={styles.headerIconWrapper}>
              <CalendarIcon width={141} height={151} />
            </View>

            <View
              style={[
                styles.container,
                {
                  backgroundColor: colors.background.primary,
                  borderColor: colors.border.primary,
                },
              ]}
            >
              <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                <Text style={[styles.closeIcon, { color: colors.text.primary }]}>✕</Text>
              </TouchableOpacity>

              <View style={styles.contentGroup}>
                <Text style={[styles.title, { color: colors.text.primary }]}>
                  {t('daily_check_in_popup.title', 'Daily Check in')}
                </Text>

                {isLoading && !checkInStatus ? (
                  <ActivityIndicator
                    size="large"
                    color={colors.text.primary}
                    style={{ marginVertical: 20 }}
                  />
                ) : error ? (
                  <View style={styles.errorContainer}>
                    <Text style={[styles.errorText, { color: '#FF6B6B' }]}>{error}</Text>
                    <TouchableOpacity onPress={retryFetch} style={styles.retryButton}>
                      <Text style={[styles.retryButtonText, { color: colors.text.primary }]}>
                        {t('common.retry', 'Retry')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <>
                    <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                      {t('daily_check_in_popup.subtitle', "You've checked in for {{count}} day!", {
                        count: checkInStatus?.current_streak || 0,
                      })}
                    </Text>

                    <View style={styles.grid}>{renderDayCards()}</View>

                    <TouchableOpacity
                      onPress={checkInStatus?.has_checked_in_today ? onClose : handleCheckIn}
                      activeOpacity={0.8}
                      disabled={
                        !checkInStatus?.has_checked_in_today &&
                        (!checkInStatus?.can_checkin || isCheckingIn)
                      }
                    >
                      <LinearGradient
                        colors={
                          !checkInStatus?.has_checked_in_today &&
                          (!checkInStatus?.can_checkin || isCheckingIn)
                            ? ['#666', '#888']
                            : [
                                colors.brand.gradientStart,
                                colors.brand.gradientMid,
                                colors.brand.gradientEnd,
                              ]
                        }
                        locations={[0, 0.3, 1]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.checkInButton}
                      >
                        {isCheckingIn ? (
                          <ActivityIndicator size="small" color={colors.text.primary} />
                        ) : (
                          <Text style={[styles.buttonText, { color: colors.text.primary }]}>
                            {checkInStatus?.has_checked_in_today
                              ? t('daily_check_in_popup.continue', 'Continue')
                              : t('daily_check_in_popup.check_in_button', 'Check in')}
                          </Text>
                        )}
                      </LinearGradient>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </View>
        </View>
      </Modal>
      {rewardsPopupVisible && (
        <RewardsClaimedPopUp
          visible={rewardsPopupVisible}
          coinsEarned={coinsEarned}
          onClose={() => setRewardsPopupVisible(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalWrapper: {
    width: '90%',
    maxWidth: 380,
    alignItems: 'center',
  },
  headerIconWrapper: {
    marginBottom: -75,
    zIndex: 10,
    elevation: Platform.OS === 'android' ? 10 : 0,
  },
  container: {
    width: '100%',
    borderRadius: 20,
    padding: 16,
    paddingTop: 80,
    alignItems: 'center',
    borderWidth: 1,
  },
  contentGroup: {
    transform: [{ translateY: -20 }],
    width: '100%',
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    right: 16,
    top: 16,
  },
  closeIcon: {
    fontSize: 24,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 16,
    marginTop: 8,
    marginBottom: 24,
  },
  errorContainer: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FF6B6B',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 20,
  },
  card: {
    width: '31%',
    height: 115,
    borderRadius: 12,
    marginBottom: 10,
    overflow: 'hidden',
  },
  todayCardContainer: {
    backgroundColor: '#1C1608',
    borderColor: '#EBBE55',
    borderWidth: 2,
  },
  futureCard: {
    backgroundColor: 'transparent',
    //borderColor: '#333',
    borderWidth: 1,
  },
  todayCardLight: {
    backgroundColor: '#FFFFFF',
  },
  futureCardLight: {
    backgroundColor: '#F2F2F2',
  },
  completedCard: {
    opacity: 0.5,
  },
  cardContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinContainer: {
    marginVertical: 4,
  },
  amountText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F1D27E',
  },
  commonBadge: {
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  futureBadgeColor: {
    backgroundColor: '#5C5C5C',
  },
  todayLabelText: {
    fontSize: 14,
    color: '#332200',
    fontWeight: '700',
  },
  dayText: {
    fontSize: 12,
    fontWeight: '600',
  },
  day7Card: {
    width: '100%',
    height: 115,
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 4,
  },
  checkInButton: {
    width: 314,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: {
    fontSize: 20,
    fontWeight: '700',
  },
  transparentText: {
    opacity: 0,
  },
});
