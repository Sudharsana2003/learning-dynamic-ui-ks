import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import CalendarIcon from '../../assets/homeScreen/calender.svg';
import TwoCoinsIcon from '../../assets/homeScreen/coin_group.svg';
import { useTheme } from '../../contexts/ThemeContext';
import MaskedView from '@react-native-masked-view/masked-view';
import { useTranslation } from 'react-i18next';

interface DayCardProps {
  day: string;
  amount: string;
  isToday?: boolean;
}

const DayCard = ({ day, amount, isToday }: DayCardProps) => {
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
        <View style={[styles.commonBadge, styles.futureBadgeColor]}>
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

  return (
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

              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                {t('daily_check_in_popup.subtitle', "You've checked in for 0 day!", { count: 0 })}
              </Text>

              <View style={styles.grid}>
                <DayCard day={t('daily_check_in_popup.today', 'Today')} amount="+10" isToday />
                <DayCard day={t('daily_check_in_popup.day_2', 'Day 2')} amount="+20" />
                <DayCard day={t('daily_check_in_popup.day_3', 'Day 3')} amount="+25" />
                <DayCard day={t('daily_check_in_popup.day_4', 'Day 4')} amount="+30" />
                <DayCard day={t('daily_check_in_popup.day_5', 'Day 5')} amount="+35" />
                <DayCard day={t('daily_check_in_popup.day_6', 'Day 6')} amount="+45" />

                <View
                  style={[
                    styles.day7Card,
                    styles.futureCard,
                    {
                      backgroundColor: colors.background.primary,
                      borderColor: colors.border.primary,
                    },
                    colors.background.primary === '#FFFFFF' && styles.futureCardLight,
                  ]}
                >
                  <View style={styles.cardContent}>
                    <MaskedView maskElement={<Text style={styles.amountText}>+45</Text>}>
                      <LinearGradient
                        colors={['#EBBE55', '#F1D27E']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                      >
                        <Text style={[styles.amountText, styles.transparentText]}>+45</Text>
                      </LinearGradient>
                    </MaskedView>

                    <View style={styles.coinContainer}>
                      <TwoCoinsIcon width={45} height={45} />
                    </View>
                  </View>
                  <View style={[styles.commonBadge, styles.futureBadgeColor]}>
                    <Text style={[styles.dayText, { color: colors.text.primary }]}>
                      {t('daily_check_in_popup.day_7', 'Day 7')}
                    </Text>
                  </View>
                </View>
              </View>

              <TouchableOpacity onPress={onClose} activeOpacity={0.8}>
                <LinearGradient
                  colors={['#CF2E4E', '#FF9500']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.checkInButton}
                >
                  <Text style={[styles.buttonText, { color: colors.text.primary }]}>
                    {t('daily_check_in_popup.check_in_button', 'Check in')}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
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
