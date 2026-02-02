import React, { useMemo } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import GlobalText from '@/components/common/GlobalText';
import BackButton from '@/components/StyledBackButton';
import { scaleSize } from '@/utils/responsiveUtils';
import CoinIcon from '../assets/profilePage/coin.svg';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { RootStackParamList } from '@/types/navigation';

type MembershipScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'MembershipScreen'
>;

const GAP = scaleSize(24);

const COIN_PACKS = [
  { amount: '100', bonus: '+200', price: '₹95.00' },
  { amount: '200', price: '₹190.00' },
  { amount: '500', price: '₹480.00' },
  { amount: '1000', price: '₹950.00' },
];

const MEMBERSHIP_PLANS = [
  {
    id: 'weekly',
    title: 'Weekly Subscription',
    desc: 'Unlock all series for 7 days',
    price: '₹410.00/week',
    priceValue: '₹410.00',
    duration: 'week',
    strike: '₹620.00',
    autoRenew: 'Auto renew- Cancel anytime',
  },
  {
    id: 'monthly',
    title: 'Monthly Subscription',
    desc: 'Unlock all series for 30 days',
    price: '₹1500.00/month',
    priceValue: '₹1500.00',
    duration: 'month',
    autoRenew: 'Auto renew- Cancel anytime',
  },
  {
    id: 'annual',
    title: 'Annual Subscription',
    desc: 'Unlock all series for 1 year',
    price: '₹10,000/year',
    priceValue: '₹10,000',
    duration: 'year',
    autoRenew: 'Auto renew- Cancel anytime',
  },
];

const MembershipScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<MembershipScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const tips = (t('coins.tips.items', {
    returnObjects: true,
  }) || []) as string[];

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {/* HEADER: Centered title with gradient and Restore on the right */}
      <View style={styles.headerContainer}>
        <View style={styles.sideHeaderSlot}>
          <BackButton onPress={() => navigation.goBack()} color={colors.text.primary} />
        </View>
        <MaskedView
          style={styles.maskedView}
          maskElement={<GlobalText style={styles.headerTitle}>Kadhai Shorts</GlobalText>}
        >
          <LinearGradient
            colors={['#ECBD52', '#FCF3C4']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </MaskedView>
        <TouchableOpacity style={styles.sideHeaderSlot}>
          <GlobalText style={[styles.restoreText, { color: colors.text.primary }]}>
            Restore
          </GlobalText>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
      >
        <View style={styles.block}>
          <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
            Coins
          </GlobalText>
        </View>

        <View style={[styles.balanceContainer, { backgroundColor: colors.background.primary }]}>
          <View style={styles.balanceRow}>
            <GlobalText style={[styles.balanceLabel, { color: colors.text.primary }]}>
              {t('coin_purchase_modal.balance')}
            </GlobalText>
            <CoinIcon width={16} height={16} />
            <GlobalText style={[styles.balanceText, { color: colors.text.primary }]}>02</GlobalText>
          </View>
        </View>

        {/* GRID VIEW */}
        <View style={styles.coinGrid}>
          {COIN_PACKS.map((pack, index) => (
            <LinearGradient
              key={index}
              colors={['rgba(72,68,69,0.8)', 'rgba(40,40,40,0.8)']}
              style={styles.coinBox}
            >
              <View style={styles.coinRow}>
                <CoinIcon width={18} height={18} />
                <GlobalText style={[styles.coinAmount, { color: colors.text.primary }]}>
                  {pack.amount}
                </GlobalText>
                {pack.bonus && (
                  <GlobalText style={[styles.coinBonus, { color: colors.text.muted }]}>
                    {pack.bonus}
                  </GlobalText>
                )}
              </View>
              <GlobalText style={[styles.coinPrice, { color: colors.text.primary }]}>
                {pack.price}
              </GlobalText>
            </LinearGradient>
          ))}
        </View>

        {/* MEMBERSHIP */}
        <View style={[styles.block, styles.membershipBlock]}>
          <GlobalText style={[styles.membershipTitle, { color: colors.text.primary }]}>
            Membership
          </GlobalText>
          {MEMBERSHIP_PLANS.map((plan) => (
            <SubscriptionCard
              key={plan.id}
              plan={plan}
              styles={styles}
              onPress={() => navigation.navigate('DetailedMembershipScreen', { plan })}
            />
          ))}
        </View>

        {/* TIPS */}
        <View>
          <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
            Tips
          </GlobalText>
          <View style={styles.tipsList}>
            {tips.map((tip, i) => (
              <GlobalText key={i} style={[styles.tipText, { color: colors.text.muted }]}>
                {i + 1}. {tip}
              </GlobalText>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

/* ---------------- SUBSCRIPTION CARD ---------------- */

const SubscriptionCard = ({ plan, styles, onPress }: any) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <LinearGradient
        // Your exact requested background: rgba(251, 215, 133, 0.2) to rgba(34, 25, 5, 0.2)
        colors={['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']}
        // Logic for 98.77deg: roughly horizontal with a slight downward tilt
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.15 }}
        // CSS stops: -30.46% translates to 0, and 134.08% translates to 1 in RN
        locations={[0, 1]}
        style={styles?.subscriptionCard}
      >
        <View style={styles?.cardContentRow}>
          <View style={styles?.leftColumn}>
            <GlobalText style={styles?.subTitle}>{plan.title}</GlobalText>
            <GlobalText style={[styles?.subDesc, { color: colors.text.primary }]}>
              {plan.desc}
            </GlobalText>
            <GlobalText style={[styles?.subAuto, { color: colors.text.muted }]}>
              {plan.autoRenew}
            </GlobalText>
          </View>
          <View style={styles?.rightColumn}>
            <GlobalText style={[styles?.price, { color: colors.text.primary }]}>
              {plan.price}
            </GlobalText>
            {plan.strike && (
              <GlobalText style={[styles?.strike, { color: colors.text.muted }]}>
                {plan.strike}
              </GlobalText>
            )}
          </View>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
};
const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    scroll: { paddingHorizontal: 24, paddingBottom: 40 },
    block: { marginBottom: 24 },

    /* HEADER */
    headerContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      height: 60,
    },
    sideHeaderSlot: { width: 80, alignItems: 'flex-start', justifyContent: 'center' },
    maskedView: { height: 30, width: 200 },
    headerTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
    restoreText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },

    /* BALANCE (Above Grid) */
    balanceContainer: {
      marginBottom: 16,
      paddingBottom: 8,
    },
    balanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    /* BALANCE LABEL (The word "Balance:") */
    balanceLabel: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 14,
      letterSpacing: 0,
      color: '#FFFFFF',
      opacity: 0.8,
    },
    balanceText: { fontSize: 14, color: '#FFFFFF', fontWeight: '700' },

    sectionTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', marginBottom: 0 },
    membershipTitle: { fontSize: 20, fontWeight: '700', color: '#FFF', marginBottom: 16 },

    /* COINS GRID */
    coinGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 12,
    },
    coinBox: {
      width: '48%',
      height: 85,
      borderRadius: 10,
      paddingHorizontal: 16,
      justifyContent: 'center',
    },
    coinRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    coinAmount: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
    coinBonus: { fontSize: 13, color: '#B0B0B0' },
    coinPrice: { marginTop: 4, fontSize: 14, color: '#FFFFFF' },

    /* SUBSCRIPTION */
    subscriptionCard: {
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: '#BE973A',
      padding: 16,
      marginBottom: 16,
      // Add these two lines below
      minHeight: scaleSize(120), // Adjust this value (e.g., 140, 150) to reach your desired height
      justifyContent: 'center', // This ensures the content stays vertically centered in the taller card
    },
    cardContentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    leftColumn: { flex: 1 },
    rightColumn: { alignItems: 'flex-start' },
    subTitle: { fontSize: 18, fontWeight: '700', color: '#FBD785' },
    subDesc: { fontSize: 14, color: '#FFFFFF', marginVertical: 4 },
    subAuto: { fontSize: 11, color: '#AAAAAA' },
    price: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    strike: { fontSize: 12, color: '#888', textDecorationLine: 'line-through' },

    tipsList: { marginTop: 4 },
    tipText: { fontSize: 14, color: '#B0B0B0', lineHeight: 20 },
    membershipBlock: {
      marginVertical: 24,
    },
  });

export default MembershipScreen;
