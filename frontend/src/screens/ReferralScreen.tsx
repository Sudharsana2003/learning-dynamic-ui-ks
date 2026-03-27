import React, { useMemo, useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  Share,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '@/types/navigation';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { scaleFontSize, scaleSize } from '../utils/responsiveUtils';
import GlobalText from '../components/common/GlobalText';
import BackButton from '@/components/StyledBackButton';
import GiftBoxCoin from '../assets/ReferralScreen/GiftBoxCoin.svg';
import FriendsIcon from '../assets/ReferralScreen/friendsIcon.svg';
import CoinIcon from '../assets/profilePage/coin.svg';
import EllipseKS from '../assets/ReferralScreen/EllipseKS.svg';
import ClockIcon from '../assets/ReferralScreen/clock.svg';
import InfoIcon from '../assets/ReferralScreen/info.svg';
import GiftIcon from '../assets/ReferralScreen/Gift.svg';
import { getReferralStats } from '@/api/rewards';
import { ReferralStats } from '@/types/checkin';
import { buildSmartShareUrl } from '@/utils/deeplink';

type ReferralScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'ReferralScreen'>;

// Brand colors specific to this referral feature (not in the theme palette)
const BRAND = {
  goldGradient: ['#EBBA4A', '#FDF7CA', '#EFB858'] as const,
  goldGradientAlpha: [
    'rgba(235, 186, 74, 0.08)',
    'rgba(253, 247, 202, 0.08)',
    'rgba(239, 184, 88, 0.08)',
  ] as const,
  stepDescColor: '#EEC96B',
  howToHeaderTextColor: '#1A1A1A',
};

const GRADIENT_START = { x: 0.088, y: 0 };
const GRADIENT_END = { x: 1.026, y: 0 };

const ReferralScreen: React.FC = () => {
  const navigation = useNavigation<ReferralScreenNavigationProp>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isDark = colors.background.primary !== '#FFFFFF';
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [referralStats, setReferralStats] = useState<ReferralStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      setIsLoading(true);
      try {
        const response = await getReferralStats();
        setReferralStats(response.data);
      } catch (err) {
        console.error('Failed to fetch referral stats:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchStats();
  }, []);

  const totalReferrals = referralStats?.max_referrals_per_month ?? 0;
  const currentReferrals = referralStats?.monthly_successful_referrals ?? 0;
  const rewardPerReferral = referralStats?.reward_per_referral ?? 0;
  const maxCoinsPerMonth = totalReferrals * rewardPerReferral;
  const isCompleted = referralStats ? referralStats.monthly_remaining_slots === 0 : false;

  const daysUntilReset = useMemo(() => {
    const now = new Date();
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return endOfMonth.getDate() - now.getDate();
  }, []);

  const steps = [
    { id: '1', title: t('referral_screen.step_1_title'), desc: t('referral_screen.step_1_desc') },
    { id: '2', title: t('referral_screen.step_2_title'), desc: t('referral_screen.step_2_desc') },
    { id: '3', title: t('referral_screen.step_3_title'), desc: t('referral_screen.step_3_desc') },
  ];

  const handleInvite = async () => {
    try {
      const code = referralStats?.referral_code ?? '';
      const inviteUrl = code ? buildSmartShareUrl('referral', { code }) : null;
      await Share.share({
        message: inviteUrl
          ? `Join me on Kadhai Shorts! ${inviteUrl}`
          : 'Join me on Kadhai Shorts! Download the app now.',
      });
    } catch (_) {
      // user dismissed the share sheet
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <StatusBar barStyle="light-content" />

      {/* ── Header ── */}
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} color={colors.text.primary} />
        <GlobalText style={styles.headerTitle}>{t('referral_screen.title')}</GlobalText>
        <View style={styles.headerSpacer} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* ── Hero ── */}
          <View style={styles.heroRow}>
            <View style={styles.heroTextContainer}>
              <GlobalText style={styles.heroText}>
                {t('referral_screen.hero_text')}{' '}
                <GlobalText style={styles.heroHighlight}>
                  {`${maxCoinsPerMonth} ${t('profile_screen.coins')}`}
                </GlobalText>{' '}
                {t('referral_screen.hero_suffix')}
              </GlobalText>
            </View>
            <GiftBoxCoin width={scaleSize(120)} height={scaleSize(94)} />
          </View>

          {/* ── Rewards Reset Banner (completed state only) ── */}
          {isCompleted && (
            <View style={styles.resetBannerWrapper}>
              <LinearGradient
                colors={
                  isDark
                    ? ['rgba(0,0,0,0.5)', 'rgba(255,158,60,0.07)']
                    : ['rgba(255,200,100,0.18)', 'rgba(255,158,60,0.12)']
                }
                start={{ x: 0, y: 0.4 }}
                end={{ x: 1, y: 0.6 }}
                style={styles.resetBanner}
              >
                <ClockIcon width={scaleSize(20)} height={scaleSize(20)} />
                <GlobalText style={styles.resetBannerText}>
                  {t('referral_screen.rewards_reset', { days: daysUntilReset })}
                </GlobalText>
              </LinearGradient>
            </View>
          )}

          {/* ── Main Referral Card ── */}
          <View style={styles.card}>
            {/* Gold subtitle bar — only in empty state */}
            {!isCompleted && (
              <LinearGradient
                colors={BRAND.goldGradient}
                start={GRADIENT_START}
                end={GRADIENT_END}
                style={styles.cardGoldBar}
              >
                <GlobalText style={styles.cardTopText}>
                  {t('referral_screen.card_subtitle')}
                </GlobalText>
              </LinearGradient>
            )}

            {/* Card body */}
            <View style={styles.cardBody}>
              {isCompleted ? (
                /* ── Completed state ── */
                <>
                  {/* Monthly referrals subtitle */}
                  <GlobalText style={styles.referralStatus}>
                    {t('referral_screen.completed_subtitle')}
                  </GlobalText>
                  {/* N/N heading */}
                  <GlobalText style={styles.completedTitle}>
                    {t('referral_screen.completed_title', {
                      current: totalReferrals,
                      total: totalReferrals,
                    })}
                  </GlobalText>

                  {/* All slots filled */}
                  <View style={styles.friendsRow}>
                    {Array.from({ length: totalReferrals }).map((_, i) => (
                      <View key={i} style={styles.friendSlot}>
                        <EllipseKS width={scaleSize(44)} height={scaleSize(44)} />
                        <View style={styles.coinBadge}>
                          <CoinIcon width={scaleSize(12)} height={scaleSize(12)} />
                          <GlobalText style={styles.coinBadgeText}>+{rewardPerReferral}</GlobalText>
                        </View>
                      </View>
                    ))}
                  </View>

                  {/* Unlocked message */}
                  <GlobalText style={styles.unlockedText}>
                    {t('referral_screen.unlocked_message')}
                  </GlobalText>

                  {/* Invite Button */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={styles.inviteButtonWrapper}
                    onPress={handleInvite}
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
                      style={styles.inviteButton}
                    >
                      <GlobalText
                        style={styles.inviteButtonText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {t('referral_screen.invite_button')}
                      </GlobalText>
                    </LinearGradient>
                  </TouchableOpacity>

                  {/* Can still invite row */}
                  <View style={styles.canInviteRow}>
                    <InfoIcon width={scaleSize(20)} height={scaleSize(20)} />
                    <GlobalText style={styles.canInviteText}>
                      {t('referral_screen.can_invite')}
                    </GlobalText>
                  </View>

                  {/* New rewards hint */}
                  <View style={styles.newRewardsRow}>
                    <GiftIcon width={scaleSize(20)} height={scaleSize(20)} />
                    <GlobalText style={styles.newRewardsText}>
                      {t('referral_screen.new_rewards_hint')}
                    </GlobalText>
                  </View>
                </>
              ) : (
                /* ── In-progress / Empty state ── */
                <>
                  <GlobalText style={styles.referralStatus}>
                    {t('referral_screen.no_referrals', {
                      current: currentReferrals,
                      total: totalReferrals,
                    })}
                  </GlobalText>

                  {/* Friend Slots */}
                  <View style={styles.friendsRow}>
                    {Array.from({ length: totalReferrals }).map((_, i) => (
                      <View key={i} style={styles.friendSlot}>
                        {i < currentReferrals ? (
                          <>
                            <EllipseKS width={scaleSize(44)} height={scaleSize(44)} />
                            <View style={styles.coinBadge}>
                              <CoinIcon width={scaleSize(12)} height={scaleSize(12)} />
                              <GlobalText style={styles.coinBadgeText}>
                                +{rewardPerReferral}
                              </GlobalText>
                            </View>
                          </>
                        ) : (
                          <FriendsIcon width={scaleSize(44)} height={scaleSize(44)} />
                        )}
                      </View>
                    ))}
                  </View>

                  {/* Coin share hint */}
                  <View style={styles.shareHint}>
                    <CoinIcon width={scaleSize(20)} height={scaleSize(20)} />
                    <GlobalText style={styles.shareHintText}>
                      {t('referral_screen.share_hint')}
                    </GlobalText>
                  </View>

                  {/* Invite Button */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={styles.inviteButtonWrapper}
                    onPress={handleInvite}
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
                      style={styles.inviteButton}
                    >
                      <GlobalText
                        style={styles.inviteButtonText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {t('referral_screen.invite_button')}
                      </GlobalText>
                    </LinearGradient>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          {/* ── How to Earn Coins — one unified container ── */}
          <View style={styles.howToContainer}>
            {/* Gold header at the top of the container */}
            <LinearGradient
              colors={BRAND.goldGradient}
              start={GRADIENT_START}
              end={GRADIENT_END}
              style={styles.howToHeader}
            >
              <GlobalText style={styles.howToHeaderText}>
                {t('referral_screen.how_to_title')}
              </GlobalText>
            </LinearGradient>

            {/* All steps in one dark body — each step in its own rounded box */}
            <View style={styles.stepsBody}>
              {steps.map(({ id, title, desc }) => (
                <View key={id} style={styles.stepItem}>
                  <GlobalText style={styles.stepTitle}>{title}</GlobalText>
                  <GlobalText style={styles.stepDesc}>{desc}</GlobalText>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) => {
  const isDark = colors.background.primary !== '#FFFFFF';
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },

    /* header */
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(12),
    },
    headerTitle: {
      flex: 1,
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      letterSpacing: 0,
      textAlign: 'center',
      color: colors.text.primary,
    },
    headerSpacer: {
      width: scaleSize(24),
    },

    /* scroll */
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: scaleSize(16),
      paddingBottom: scaleSize(32),
      gap: scaleSize(16),
    },

    /* hero */
    heroRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginVertical: scaleSize(8),
      gap: scaleSize(12),
    },
    heroTextContainer: {
      flex: 1,
      flexShrink: 1,
      minWidth: 0,
    },
    heroText: {
      fontSize: scaleFontSize(22),
      fontWeight: '700',
      color: colors.text.primary,
    },
    heroHighlight: {
      fontSize: scaleFontSize(22),
      fontWeight: '700',
      color: colors.brand.primary,
    },

    /* rewards reset banner */
    resetBannerWrapper: {
      alignSelf: 'center',
      borderRadius: scaleSize(8),
      backgroundColor: colors.background.primary,
      shadowColor: '#F7E0A1',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.9,
      shadowRadius: scaleSize(18),
      elevation: 10,
    },
    resetBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
      paddingHorizontal: scaleSize(24),
      paddingVertical: scaleSize(10),
      borderRadius: scaleSize(8),
      borderWidth: 1,
      borderColor: '#F1C672',
      overflow: 'hidden',
    },
    resetBannerText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      letterSpacing: 0,
      color: isDark ? '#F2D481' : '#9B6B00',
    },

    /* main card — overflow hidden clips gold bar to rounded corners */
    card: {
      backgroundColor: colors.background.card,
      borderRadius: scaleSize(12),
      borderWidth: 1,
      borderColor: colors.border.input,
      overflow: 'hidden',
    },
    /* gold gradient bar spanning full card width at the top */
    cardGoldBar: {
      width: '100%',
      paddingVertical: scaleSize(12),
      paddingHorizontal: scaleSize(16),
    },
    cardTopText: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: BRAND.howToHeaderTextColor,
      textAlign: 'center',
    },
    /* dark body below the gold bar */
    cardBody: {
      padding: scaleSize(16),
      gap: scaleSize(16),
      alignItems: 'center',
    },
    referralStatus: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      letterSpacing: 0,
      color: colors.text.muted,
      textAlign: 'center',
    },
    referralCodeContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    referralCodeLabel: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: colors.text.secondary,
    },
    referralCodeText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(18),
      fontWeight: '700',
      color: colors.text.primary,
      letterSpacing: 2,
    },

    /* completed state */
    completedTitle: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      letterSpacing: 0,
      textAlign: 'center',
      color: colors.text.primary,
    },
    unlockedText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(12),
      fontWeight: '400',
      letterSpacing: 0,
      textAlign: 'center',
      color: colors.text.secondary,
    },
    canInviteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      gap: scaleSize(6),
    },
    canInviteText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(12),
      fontWeight: '400',
      letterSpacing: 0,
      color: colors.text.secondary,
      flexShrink: 1,
    },
    newRewardsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(6),
    },
    newRewardsText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(12),
      fontWeight: '400',
      letterSpacing: 0,
      color: isDark ? '#F2D481' : '#9B6B00',
      flexShrink: 1,
    },

    /* friend slots */
    friendsRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: scaleSize(16),
    },
    friendSlot: {
      width: scaleSize(46),
      height: scaleSize(46),
      borderRadius: scaleSize(10),
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
    },
    coinBadge: {
      position: 'absolute',
      bottom: scaleSize(-10),
      left: '50%',
      transform: [{ translateX: scaleSize(-21) }],
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scaleSize(4),
      width: scaleSize(42),
      borderRadius: scaleSize(12),
      paddingHorizontal: scaleSize(6),
      paddingVertical: scaleSize(3),
      backgroundColor: colors.brand.primary,
      zIndex: 2,
    },
    coinBadgeText: {
      fontSize: scaleFontSize(9),
      lineHeight: scaleFontSize(11),
      fontWeight: '500',
      color: '#FFFFFF',
      fontFamily: 'Roboto',
      includeFontPadding: false,
      textAlignVertical: 'center',
    },

    /* coin hint */
    shareHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(6),
    },
    shareHintText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(12),
      fontWeight: '400',
      letterSpacing: 0,
      color: isDark ? '#F2D481' : '#9B6B00',
      flexShrink: 1,
    },

    /* invite button */
    inviteButtonWrapper: {
      width: '100%',
      borderRadius: scaleSize(37),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      overflow: 'hidden',
    },
    inviteButton: {
      paddingVertical: scaleSize(14),
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: scaleSize(37),
    },
    inviteButtonText: {
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      color: colors.text.primary,
    },

    /* how-to — one unified rounded container */
    howToContainer: {
      borderRadius: scaleSize(12),
      borderWidth: 1,
      borderColor: colors.border.primary,
      overflow: 'hidden',
    },
    /* gold header at top of the container */
    howToHeader: {
      paddingVertical: scaleSize(12),
      paddingHorizontal: scaleSize(34),
    },
    howToHeaderText: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      letterSpacing: 0,
      textAlign: 'center',
      color: BRAND.howToHeaderTextColor,
    },
    /* dark body containing individually boxed steps */
    stepsBody: {
      backgroundColor: colors.background.secondary,
      padding: scaleSize(12),
      gap: scaleSize(10),
    },
    /* each step is its own rounded box */
    stepItem: {
      borderRadius: scaleSize(10),
      backgroundColor: colors.background.card,
      borderWidth: 1,
      borderColor: colors.border.primary,
      paddingVertical: scaleSize(16),
      paddingHorizontal: scaleSize(20),
    },
    stepTitle: {
      fontSize: scaleFontSize(16),
      fontWeight: '700',
      color: colors.text.primary,
      marginBottom: scaleSize(4),
    },
    stepDesc: {
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      color: isDark ? BRAND.stepDescColor : '#9B6B00',
    },
  });
};

export default ReferralScreen;
