import React, { useMemo, useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import GlobalText from '@/components/common/GlobalText';
import BackButton from '@/components/StyledBackButton';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { RootStackParamList } from '@/types/navigation';
import { scaleFontSize, scaleSize } from '@/utils/responsiveUtils';
import VideoIcon from '@/assets/membership/Video.svg';
import HDIcon from '@/assets/membership/HD.svg';
import ADIcon from '@/assets/membership/AD.svg';
import AudioIcon from '@/assets/membership/Audio.svg';
import CloudDownloadIcon from '@/assets/membership/CloudDownload.svg';
import { SubscriptionService } from '@/services/SubscriptionService';
import { SubscriptionPlan, SubscriptionStatus } from '@/types/payment';

type MembershipListNavigationProp = NativeStackNavigationProp<RootStackParamList, 'MembershipList'>;

// Duration labels for formatting
const DURATION_LABEL: Record<string, string> = {
  weekly: 'week',
  monthly: 'month',
  quarterly: 'quarter',
  yearly: 'year',
  lifetime: '',
};

const MembershipList = () => {
  const navigation = useNavigation<MembershipListNavigationProp>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch subscription plans and status on mount
  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [plansData, statusData] = await Promise.all([
          SubscriptionService.getPlans(),
          SubscriptionService.getStatus(),
        ]);
        setPlans(plansData);
        setSubscriptionStatus(statusData);
      } catch (error) {
        console.error('Failed to fetch membership data:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  // Format plan for display
  const formatPlanForDisplay = useCallback(
    (plan: SubscriptionPlan) => {
      const priceSymbol = plan.currency === 'INR' ? '₹' : plan.currency;
      const periodSuffix = DURATION_LABEL[plan.billing_period]
        ? `/${DURATION_LABEL[plan.billing_period]}`
        : '';

      // Map billing period to translation key
      const titleKey = `membership.${plan.billing_period}.title`;
      const descKey = `membership.${plan.billing_period}.description`;

      return {
        id: plan.id.toString(),
        title: t(titleKey, { defaultValue: plan.name }),
        desc: t(descKey, {
          defaultValue: plan.description || t(`membership.${plan.billing_period}.description`),
        }),
        price: `${priceSymbol}${plan.price}${periodSuffix}`,
        priceValue: `${priceSymbol}${plan.price}`,
        duration: DURATION_LABEL[plan.billing_period] || '',
        autoRenew:
          plan.billing_period !== 'lifetime'
            ? t('membership.auto_renew')
            : t('membership.one_time_purchase', { defaultValue: 'One-time purchase' }),
        subscriptionPlan: plan, // Original API plan for purchase flow
      };
    },
    [t]
  );

  const BENEFITS = [
    { icon: VideoIcon, label: t('coins.benefits.unlimited_viewing') },
    { icon: HDIcon, label: t('coins.benefits.hd_quality') },
    { icon: ADIcon, label: t('coins.benefits.ad_free') },
    { icon: AudioIcon, label: t('coins.benefits.priority_support') },
    { icon: CloudDownloadIcon, label: t('coins.benefits.download') },
  ];

  const tipsData = t('coins.tips.items', { returnObjects: true });
  const tips = Array.isArray(tipsData) ? tipsData : [];

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {/* HEADER */}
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
        <View style={styles.sideHeaderSlot} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* UNLOCK ALL EPISODES HEADING */}
        <GlobalText style={[styles.unlockHeading, { color: colors.text.primary }]}>
          {t('membership.unlock_all_episodes')}
        </GlobalText>

        {/* ACTIVE SUBSCRIPTION BANNER */}
        {subscriptionStatus?.has_subscription && (
          <TouchableOpacity
            style={styles.activeSubscriptionBanner}
            activeOpacity={0.8}
            onPress={() => navigation.navigate('ManageMembershipScreen')}
          >
            <LinearGradient
              colors={['rgba(46, 125, 50, 0.3)', 'rgba(27, 94, 32, 0.3)']}
              style={styles.activeSubscriptionGradient}
            >
              <GlobalText style={styles.activeSubscriptionText}>
                {t('coins.active_subscription', {
                  defaultValue: `Active: ${subscriptionStatus.plan_name}`,
                  plan: subscriptionStatus.plan_name,
                })}
              </GlobalText>
              <GlobalText style={styles.activeSubscriptionExpiry}>
                {t('coins.expires_in', {
                  defaultValue: `${subscriptionStatus.days_remaining} days remaining`,
                  days: subscriptionStatus.days_remaining,
                })}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        )}

        {/* MEMBERSHIP PLANS */}
        <View style={styles.plansContainer}>
          {isLoading ? (
            <ActivityIndicator size="large" color={colors.text.primary} style={{ marginTop: 20 }} />
          ) : plans.length > 0 ? (
            plans.map((apiPlan) => {
              const plan = formatPlanForDisplay(apiPlan);
              const isActive = subscriptionStatus?.plan_id === apiPlan.id;
              return (
                <TouchableOpacity
                  key={plan.id}
                  onPress={() => navigation.navigate('DetailedMembershipScreen', { plan })}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={
                      isActive
                        ? ['rgba(46, 125, 50, 0.3)', 'rgba(27, 94, 32, 0.3)']
                        : ['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0.15 }}
                    locations={[0, 1]}
                    style={[styles.planCard, isActive && styles.activePlanCard]}
                  >
                    {isActive && (
                      <View style={styles.activeBadge}>
                        <GlobalText style={styles.activeBadgeText}>
                          {t('membership_list.active')}
                        </GlobalText>
                      </View>
                    )}
                    <View style={styles.planContent}>
                      <View style={styles.planLeft}>
                        <GlobalText style={[styles.planTitle, isActive && { color: '#4CAF50' }]}>
                          {plan.title}
                        </GlobalText>
                        <GlobalText style={[styles.planDesc, { color: colors.text.primary }]}>
                          {plan.desc}
                        </GlobalText>
                        <GlobalText style={[styles.planAutoRenew, { color: colors.text.primary }]}>
                          {plan.autoRenew}
                        </GlobalText>
                      </View>
                      <View style={styles.planRight}>
                        <GlobalText style={[styles.planPrice, { color: colors.text.primary }]}>
                          {plan.price}
                        </GlobalText>
                      </View>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              );
            })
          ) : (
            <GlobalText style={[styles.tipText, { color: colors.text.muted, textAlign: 'center' }]}>
              {t('coins.no_plans', { defaultValue: 'No subscription plans available' })}
            </GlobalText>
          )}
        </View>

        {/* BENEFITS SECTION */}
        <View style={styles.benefitsSection}>
          <View style={styles.benefitsHeader}>
            <LinearGradient
              colors={['#EBBD53', '#FBF2C0']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.benefitsLine}
            />
            <View style={styles.benefitsTitleContainer}>
              <MaskedView
                style={styles.benefitsTitleMask}
                maskElement={
                  <GlobalText style={styles.benefitsTitle}>{t('coins.benefits.title')}</GlobalText>
                }
              >
                <LinearGradient
                  colors={['#ECBD52', '#FCF3C4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ flex: 1 }}
                />
              </MaskedView>
            </View>
            <LinearGradient
              colors={['#EBBD53', '#FBF2C0']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.benefitsLine}
            />
          </View>

          <View style={styles.benefitsList}>
            {BENEFITS.map((benefit, index) => {
              const IconComponent = benefit.icon;
              return (
                <View key={index} style={styles.benefitItem}>
                  <IconComponent width={scaleSize(45)} height={scaleSize(45)} />
                  <GlobalText style={[styles.benefitLabel, { color: colors.text.primary }]}>
                    {benefit.label}
                  </GlobalText>
                </View>
              );
            })}
          </View>
        </View>

        {/* TIPS SECTION */}
        <View style={styles.tipsSection}>
          <GlobalText style={[styles.tipsTitle, { color: colors.text.primary }]}>
            {t('coins.tips.title')}
          </GlobalText>
          <View style={styles.tipsList}>
            {tips.length > 0 ? (
              tips.map((tip, index) => (
                <GlobalText key={index} style={[styles.tipText, { color: colors.text.primary }]}>
                  {index + 1}. {tip}
                </GlobalText>
              ))
            ) : (
              <GlobalText style={[styles.tipText, { color: colors.text.primary }]}>
                {t('membership_list.no_tips_available')}
              </GlobalText>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    scroll: {
      paddingHorizontal: 24,
      paddingBottom: 40,
    },

    /* HEADER */
    headerContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      height: 60,
    },
    sideHeaderSlot: {
      width: 80,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    maskedView: {
      height: 30,
      width: 200,
    },
    headerTitle: {
      fontSize: scaleFontSize(22),
      fontWeight: '700',
      textAlign: 'center',
    },

    /* UNLOCK HEADING */
    unlockHeading: {
      fontSize: scaleFontSize(18),
      fontWeight: '600',
      textAlign: 'center',
      marginBottom: 20,
      marginTop: 24,
    },

    /* MEMBERSHIP PLANS */
    plansContainer: {
      gap: 16,
      marginBottom: 24,
    },
    planCard: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#BE973A',
      padding: 16,
    },
    planContent: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    planLeft: {
      flex: 1,
    },
    planRight: {
      alignItems: 'flex-end',
      alignSelf: 'center',
    },
    planTitle: {
      fontSize: scaleFontSize(18),
      fontWeight: '600',
      color: '#FBD785',
      marginBottom: 4,
    },
    planDesc: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      marginBottom: 4,
    },
    planAutoRenew: {
      fontSize: scaleFontSize(12),
      fontWeight: '400',
    },
    planPrice: {
      fontSize: scaleFontSize(16),
      fontWeight: '400',
    },
    planStrike: {
      fontSize: scaleFontSize(12),
      textDecorationLine: 'line-through',
      marginTop: 2,
    },

    /* BENEFITS SECTION */
    benefitsSection: {
      marginBottom: 24,
    },
    benefitsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 20,
    },
    benefitsLine: {
      flex: 1,
      height: 3,
    },
    benefitsTitleContainer: {
      backgroundColor: colors.background.primary,
      paddingHorizontal: 12,
    },
    benefitsTitleMask: {
      height: 30,
      minWidth: 100,
    },
    benefitsTitle: {
      fontSize: scaleFontSize(20),
      fontWeight: '700',
      textAlign: 'center',
    },
    benefitsList: {
      gap: 16,
    },
    benefitItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    benefitLabel: {
      fontSize: scaleFontSize(16),
      fontWeight: '600',
    },

    /* TIPS SECTION */
    tipsSection: {
      marginBottom: 24,
    },
    tipsTitle: {
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      marginBottom: 12,
    },
    tipsList: {
      gap: 12,
    },
    tipText: {
      fontSize: scaleFontSize(14),
      lineHeight: 20,
      fontWeight: '400',
    },

    /* ACTIVE SUBSCRIPTION BANNER */
    activeSubscriptionBanner: {
      marginBottom: 16,
    },
    activeSubscriptionGradient: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#4CAF50',
      padding: 16,
      alignItems: 'center',
    },
    activeSubscriptionText: {
      fontSize: scaleFontSize(16),
      fontWeight: '700',
      color: '#4CAF50',
    },
    activeSubscriptionExpiry: {
      fontSize: scaleFontSize(12),
      color: '#81C784',
      marginTop: 4,
    },

    /* ACTIVE PLAN CARD */
    activePlanCard: {
      borderColor: '#4CAF50',
    },
    activeBadge: {
      position: 'absolute',
      top: -8,
      right: 16,
      backgroundColor: '#4CAF50',
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 12,
      zIndex: 1,
    },
    activeBadgeText: {
      fontSize: scaleFontSize(10),
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });

export default MembershipList;
