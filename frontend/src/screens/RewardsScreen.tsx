import React from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useNavigation } from '@react-navigation/native';

import LoginIcon from '../assets/RewardsScreen/login.svg';
import BellIcon from '../assets/RewardsScreen/bell.svg';
import YTIcon from '../assets/RewardsScreen/yt.svg';
import InstaIcon from '../assets/RewardsScreen/instagram.svg';
import FBIcon from '../assets/RewardsScreen/fb.svg';
import TwitterIcon from '../assets/RewardsScreen/twitter.svg';
import TickIcon from '../assets/RewardsScreen/tick.svg';
import CoinIcon from '../assets/RewardsScreen/coin.svg';
import BackIcon from '../assets/RewardsScreen/LeftArrow.svg';

import RewardsClaimedPopUp from '../screens/RewardsClaimedPopUp';

const RewardsScreen = () => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const themeTextColor = colors.text.primary;
  const navigation = useNavigation<any>();
  const [popupVisible, setPopupVisible] = React.useState(false);
  const showPopup = () => setPopupVisible(true);
  const hidePopup = () => setPopupVisible(false);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Header Section */}
        <View style={styles.header}>
          <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()}>
            <BackIcon width={24} height={24} fill={themeTextColor} color={themeTextColor} />
          </TouchableOpacity>

          <Text style={[styles.headerTitle, { color: themeTextColor }]}>
            {t('rewards_screen.header.title')}
          </Text>
        </View>
        {/* TEMP BUTTON TO SHOW POPUP */}
        <TouchableOpacity
          style={{
            marginVertical: 12,
            padding: 12,
            backgroundColor: '#FF9500',
            borderRadius: 8,
            alignItems: 'center',
          }}
          onPress={showPopup}
        >
          <Text style={{ color: 'white', fontWeight: 'bold', fontSize: 16 }}>
            Show Rewards PopUp
          </Text>
        </TouchableOpacity>

        {/* Balance Section */}
        <View style={styles.balanceSection}>
          <CoinIcon width={48} height={48} />
          <View style={styles.balanceTextGroup}>
            <Text style={[styles.balanceValue, { color: themeTextColor }]}>20</Text>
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
          <Text style={[styles.checkInText, { color: themeTextColor }]}>
            {(() => {
              const rawText = t('rewards_screen.check_in.checked_in_text');
              const parts = rawText.split('{{count}}');
              return (
                <>
                  <Text>{parts[0]}</Text>
                  <Text style={{ color: '#FF9500', fontWeight: 'bold' }}>2</Text>
                  <Text>{parts[1]}</Text>
                </>
              );
            })()}
          </Text>

          <View style={styles.daysContainer}>
            {[
              { d: '1', amt: '10', done: true },
              { d: '2', amt: '10', done: true },
              { d: '3', amt: '30', done: false, today: true },
              { d: '4', amt: '20', done: false },
              { d: '5', amt: '25', done: false },
              { d: '6', amt: '30', done: false },
              { d: '7', amt: '50', done: false },
            ].map((item, index) => {
              const isUpcoming = !item.done;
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
                      { color: isUpcoming ? themeTextColor : subTextColor },
                    ]}
                  >
                    +
                    <Text style={isUpcoming ? { fontWeight: '900' } : { fontWeight: '700' }}>
                      {item.amt}
                    </Text>
                  </Text>

                  {item.done ? (
                    <TickIcon width={16} height={16} fill={themeTextColor} color={themeTextColor} />
                  ) : (
                    <CoinIcon width={16} height={16} />
                  )}

                  <Text
                    numberOfLines={1}
                    style={[
                      styles.dayLabelText,
                      { color: isUpcoming ? themeTextColor : subTextColor },
                    ]}
                  >
                    {item.today
                      ? t('rewards_screen.check_in.today')
                      : `${t('rewards_screen.check_in.day')} ${item.d}`}
                  </Text>
                </View>
              );
            })}
          </View>

          <TouchableOpacity activeOpacity={0.8}>
            <LinearGradient
              colors={['#CF2E4E', '#FF9500']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.checkInButton}
            >
              <Text style={[styles.checkInBtnText, { color: themeTextColor }]}>
                {t('rewards_screen.check_in.cta_prefix')} 30 {t('profile_screen.coins')}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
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
        />
        <TaskItem
          Icon={BellIcon}
          title={t('rewards_screen.earn_rewards.tasks.notifications')}
          reward={`+20 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.turn_on')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
        />
        <TaskItem
          Icon={YTIcon}
          title={t('rewards_screen.earn_rewards.tasks.youtube')}
          reward={`+50 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
        />
        <TaskItem
          Icon={InstaIcon}
          title={t('rewards_screen.earn_rewards.tasks.instagram')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
        />
        <TaskItem
          Icon={FBIcon}
          title={t('rewards_screen.earn_rewards.tasks.facebook')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
        />
        <TaskItem
          Icon={TwitterIcon}
          title={t('rewards_screen.earn_rewards.tasks.twitter')}
          reward={`+10 ${t('profile_screen.coins')}`}
          btnText={t('rewards_screen.earn_rewards.buttons.follow')}
          themeTextColor={themeTextColor}
          isDark={isDark}
          bgColor={isDark ? '#212121' : colors.background.secondary}
        />
      </ScrollView>
      {/* REWARDS CLAIMED POPUP MODAL */}
      {popupVisible && <RewardsClaimedPopUp onClose={hidePopup} />}
    </SafeAreaView>
  );
};

const TaskItem = ({ Icon, title, reward, btnText, themeTextColor, bgColor }: any) => (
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

    <TouchableOpacity activeOpacity={0.8}>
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
  scrollContent: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, height: 24 },
  headerTitle: { fontFamily: 'Roboto', fontWeight: '600', fontSize: 20, marginLeft: 10 },
  balanceSection: { flexDirection: 'row', alignItems: 'center', marginTop: 10, marginBottom: 20 },
  balanceTextGroup: { marginLeft: 12 },
  balanceValue: { fontFamily: 'Roboto', fontWeight: '700', fontSize: 24, marginBottom: 8 },
  balanceLabel: { fontFamily: 'Roboto', fontWeight: '400', fontSize: 14 },
  frame1: { width: '100%', borderRadius: 6, padding: 16, marginBottom: 24 },
  checkInText: { fontFamily: 'Roboto', fontSize: 16, fontWeight: '400', marginBottom: 16 },
  daysContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 16,
  },
  dayBox: {
    flex: 1,
    maxWidth: 51,
    height: 81,
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 2,
  },
  dayAmtText: { fontFamily: 'Roboto', fontSize: 15 },
  dayLabelText: { fontFamily: 'Roboto', fontWeight: '400', fontSize: 13, textAlign: 'center' },
  checkInButton: {
    width: '100%',
    height: 35,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: '#CF2E4E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkInBtnText: { fontFamily: 'Roboto', fontSize: 16, fontWeight: 'bold' },
  earnRewardsHeader: { fontFamily: 'Roboto', fontWeight: '600', fontSize: 20, marginBottom: 16 },
  taskContainer: {
    width: '100%',
    height: 78,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  taskLeftSection: { flexDirection: 'row', alignItems: 'center' },
  iconContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  taskTitleText: { fontFamily: 'Roboto', fontSize: 15, fontWeight: '500' },
  rewardRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  rewardValueText: { fontSize: 16, fontFamily: 'Roboto' },
  actionButton: {
    width: 85,
    height: 34,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CF2E4E',
  },
  actionBtnText: { fontFamily: 'Roboto', fontSize: 14, fontWeight: '700' },
  rewardCoinIcon: { marginRight: 4 },
});

export default RewardsScreen;
