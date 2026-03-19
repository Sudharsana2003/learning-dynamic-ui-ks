import React, { useMemo, useEffect, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import GlobalText from '@/components/common/GlobalText';
import BackButton from '@/components/StyledBackButton';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import CoinIcon from '../assets/profilePage/coin.svg';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { RootStackParamList } from '@/types/navigation';
import { SubscriptionService } from '@/services/SubscriptionService';
import { SubscriptionPlan, SubscriptionStatus } from '@/types/payment';
import { useUserBalance } from '@/contexts/UserBalanceContext';
import { PurchaseService, CoinPackage } from '@/services/PurchaseService';
import { profileCacheService } from '@/services/cache';
import { useCacheScope } from '@/hooks/useCacheScope';
import { trackEvent } from '@/services/posthog';
import { usePurchaseToast } from '@/hooks/usePurchaseToast';
import StyledPurchaseSuccessfulToast from '@/components/common/StyledPurchaseSuccessfulToast';
import { useWeekendOffer } from '@/hooks/useWeekendOffer';
import StarIcon from '../assets/buyCoins/star.svg';

type MembershipScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'MembershipScreen'
>;

// Duration descriptions for each billing period - now using translation keys
const getDurationDesc = (t: any, period: string): string => {
  const key = `membership.duration.${period}`;
  return t(key, { defaultValue: 'Unlock all series' });
};

const getDurationLabel = (t: any, period: string): string => {
  if (period === 'lifetime') return '';
  const key = `membership.duration_label.${period}`;
  return t(key, { defaultValue: period });
};

const MembershipScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<MembershipScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { balance, refreshBalance } = useUserBalance();
  const scope = useCacheScope();
  const { toastOpacity, toastMessage, toastSubMessage, showToast } = usePurchaseToast();
  const {
    offer: weekendOffer,
    eligible: weekendEligible,
    activePass: weekendActivePass,
    loading: weekendLoading,
  } = useWeekendOffer();

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRestoring, setIsRestoring] = useState(false);

  // Coin packages state
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [coinPackagesLoading, setCoinPackagesLoading] = useState(false);
  const [coinPurchaseLoading, setCoinPurchaseLoading] = useState(false);
  const [coinError, setCoinError] = useState<string | null>(null);

  const tips = (t('coins.tips.items', {
    returnObjects: true,
  }) || []) as string[];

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

  // Handle restore purchases
  const handleRestore = useCallback(async () => {
    setIsRestoring(true);
    try {
      await SubscriptionService.restorePurchases({
        onSuccess: (subscription) => {
          setSubscriptionStatus(subscription);
          Alert.alert(
            t('common.success'),
            t('coins.restore_success', { defaultValue: 'Purchases restored successfully!' })
          );
        },
        onError: (error) => {
          Alert.alert(t('common.error'), error);
        },
      });
    } catch (error) {
      Alert.alert(
        t('common.error'),
        t('coins.restore_failed', { defaultValue: 'Failed to restore purchases' })
      );
    } finally {
      setIsRestoring(false);
    }
  }, [t]);

  // Fetch coin packages
  const fetchCoinPackages = useCallback(async () => {
    try {
      setCoinPackagesLoading(true);
      setCoinError(null);
      const result = await profileCacheService.fetchCoinPackages(scope);
      setCoinPackages(result.data || []);
    } catch (error) {
      console.error('Failed to fetch coin packages:', error);
      setCoinError(
        t('coin_purchase_component.load_error', { defaultValue: 'Failed to load packages' })
      );
    } finally {
      setCoinPackagesLoading(false);
    }
  }, [scope, t]);

  useEffect(() => {
    fetchCoinPackages();
  }, [fetchCoinPackages]);

  // Handle coin package purchase
  const handleCoinPurchase = useCallback(
    async (pkg: CoinPackage) => {
      setCoinError(null);

      await trackEvent('coin_purchase_initiated', {
        package_id: pkg.id,
        coins: pkg.coins,
        bonus_coins: pkg.bonus_coins || 0,
        total_coins: pkg.coins + (pkg.bonus_coins || 0),
        price: pkg.price,
        currency: pkg.currency,
        source: 'membership_screen',
        platform: Platform.OS,
      });

      await PurchaseService.purchaseCoinPackage(pkg, {
        onLoading: (loading: boolean) => {
          setCoinPurchaseLoading(loading);
        },
        onError: async (error) => {
          setCoinError(error);
          await trackEvent('coin_purchase_failed', {
            package_id: pkg.id,
            coins: pkg.coins,
            price: pkg.price,
            error_message: error || 'Unknown error',
            source: 'membership_screen',
            platform: Platform.OS,
          });
        },
        onSuccess: async (totalCoins) => {
          setCoinError(null);
          await trackEvent('coin_purchase_completed', {
            package_id: pkg.id,
            coins_purchased: pkg.coins,
            bonus_coins: pkg.bonus_coins || 0,
            total_coins_received: pkg.coins + (pkg.bonus_coins || 0),
            price: pkg.price,
            currency: pkg.currency,
            new_balance: totalCoins,
            source: 'membership_screen',
            platform: Platform.OS,
          });
          refreshBalance();
          const currencySymbol = pkg.currency === 'INR' ? '₹' : '$';
          showToast(
            t('profile_screen.purchase_successful'),
            t('profile_screen.purchase_successful_message', {
              coinAmount: pkg.coins + (pkg.bonus_coins || 0),
              currencySymbol,
              price: pkg.price,
            })
          );
        },
      });
    },
    [t, refreshBalance]
  );

  // Format plan for display
  const formatPlanForDisplay = useCallback(
    (plan: SubscriptionPlan) => {
      const priceSymbol = plan.currency === 'INR' ? '₹' : plan.currency;
      const durationLabel = getDurationLabel(t, plan.billing_period);
      const periodSuffix = durationLabel ? `/${durationLabel}` : '';

      // Map billing period to translation key
      const titleKey = `membership.${plan.billing_period}.title`;
      const descKey = `membership.${plan.billing_period}.description`;

      return {
        id: plan.id.toString(),
        title: t(titleKey, { defaultValue: plan.name }),
        desc: t(descKey, {
          defaultValue: plan.description || getDurationDesc(t, plan.billing_period),
        }),
        price: `${priceSymbol}${plan.price}${periodSuffix}`,
        priceValue: `${priceSymbol}${plan.price}`,
        duration: durationLabel,
        autoRenew:
          plan.billing_period !== 'lifetime'
            ? t('membership.auto_renew', { defaultValue: 'Auto renew- Cancel anytime' })
            : t('membership.one_time_purchase', { defaultValue: 'One-time purchase' }),
        subscriptionPlan: plan, // Original API plan for purchase flow
      };
    },
    [t]
  );

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      {/* HEADER: Centered title with gradient and Restore on the right */}
      <View style={styles.headerContainer}>
        <View style={styles.sideHeaderSlot}>
          <BackButton onPress={() => navigation.goBack()} color={colors.text.primary} />
        </View>
        <MaskedView
          style={styles.maskedView}
          maskElement={
            <GlobalText style={styles.headerTitle}>
              {t('membership.header_title', { defaultValue: 'Kadhai Shorts' })}
            </GlobalText>
          }
        >
          <LinearGradient
            colors={['#ECBD52', '#FCF3C4']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </MaskedView>
        <TouchableOpacity
          style={styles.sideHeaderSlot}
          onPress={handleRestore}
          disabled={isRestoring}
        >
          {isRestoring ? (
            <ActivityIndicator size="small" color={colors.text.primary} />
          ) : (
            <GlobalText style={[styles.restoreText, { color: colors.text.primary }]}>
              {t('membership.restore', { defaultValue: 'Restore' })}
            </GlobalText>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[1]}
      >
        <View style={styles.block}>
          <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
            {t('profile_screen.coins', { defaultValue: 'Coins' })}
          </GlobalText>
        </View>

        <View style={[styles.balanceContainer, { backgroundColor: colors.background.primary }]}>
          <View style={styles.balanceRow}>
            <GlobalText style={[styles.balanceLabel, { color: colors.text.primary }]}>
              {t('coin_purchase_modal.balance')}
            </GlobalText>
            <CoinIcon width={16} height={16} />
            <GlobalText style={[styles.balanceText, { color: colors.text.primary }]}>
              {balance?.toString().padStart(2, '0') || '00'}
            </GlobalText>
          </View>
        </View>

        {/* WEEKEND PASS */}
        {!weekendLoading && (weekendEligible || weekendActivePass) && (
          <TouchableOpacity
            onPress={() => navigation.navigate('WeekendPassScreen')}
            activeOpacity={0.8}
            style={{ marginBottom: 16 }}
          >
            <View style={{ position: 'relative' }}>
              {!weekendActivePass && weekendOffer && weekendOffer.discount_percentage > 0 && (
                <LinearGradient
                  colors={['#FBDB8D', '#DE942E']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.weekendPassBadge}
                >
                  <GlobalText style={styles.weekendPassBadgeText}>
                    {weekendOffer.discount_percentage}%{' '}
                    {t('buycoins_membership.off', { defaultValue: 'OFF' })}
                  </GlobalText>
                </LinearGradient>
              )}
              {weekendActivePass ? (
                <View style={styles.weekendPassCard}>
                  <LinearGradient
                    colors={['rgba(46, 125, 50, 0.4)', 'rgba(27, 94, 32, 0.4)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.weekendPassCardInner}
                  >
                    <View style={{ flex: 1 }}>
                      <GlobalText style={styles.weekendPassTitle}>
                        {t('weekend_pass.active_title', {
                          defaultValue: `${weekendOffer?.name ?? 'Weekend Pass'} Active`,
                          name: weekendOffer?.name ?? 'Weekend Pass',
                        })}
                      </GlobalText>
                      <GlobalText style={styles.weekendPassDesc}>
                        {t('weekend_pass.active_desc', {
                          defaultValue: `Unlimited access until ${weekendOffer ? t(`weekend_pass.day_${weekendOffer.availability_end_day}`) : t('weekend_pass.day_6')}`,
                          endDay: weekendOffer
                            ? t(`weekend_pass.day_${weekendOffer.availability_end_day}`)
                            : t('weekend_pass.day_6'),
                        })}
                      </GlobalText>
                    </View>
                  </LinearGradient>
                </View>
              ) : (
                <View style={styles.weekendPassShadowRing}>
                  <View style={styles.weekendPassCardOfferWrapper}>
                    <LinearGradient
                      colors={['#1C0810', '#6E1525']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.weekendPassCardInner}
                    >
                      <View style={{ backgroundColor: 'transparent' }}>
                        <StarIcon width={48} height={48} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <GlobalText style={styles.weekendPassTitle}>
                          {weekendOffer?.name ||
                            t('buycoins_membership.binge_deal_title', {
                              defaultValue: 'Weekend Binge Deal!',
                            })}
                        </GlobalText>
                        {weekendOffer ? (
                          <>
                            <View style={styles.weekendPassDayRow}>
                              <GlobalText
                                style={[styles.weekendPassDesc, { flex: 1 }]}
                                numberOfLines={1}
                              >
                                {t(`weekend_pass.day_${weekendOffer.availability_start_day}`)} –{' '}
                                {t(`weekend_pass.day_${weekendOffer.availability_end_day}`)}
                              </GlobalText>
                              <GlobalText style={styles.weekendPassSeeDetails}>
                                {t('buycoins_membership.see_details', {
                                  defaultValue: 'See Details',
                                })}
                              </GlobalText>
                            </View>
                            <GlobalText style={styles.weekendPassDesc}>
                              {`${t('buycoins_membership.from', { defaultValue: 'From' })} ${weekendOffer.currency === 'INR' ? '₹' : '$'}${weekendOffer.price}`}
                            </GlobalText>
                          </>
                        ) : (
                          <GlobalText style={styles.weekendPassDesc}>
                            {t('weekend_pass.generic_desc', {
                              defaultValue: 'Unlimited weekend access',
                            })}
                          </GlobalText>
                        )}
                      </View>
                    </LinearGradient>
                  </View>
                </View>
              )}
            </View>
          </TouchableOpacity>
        )}

        {/* COIN PACKAGES GRID */}
        {coinError && (
          <GlobalText style={[styles.coinErrorText, { color: colors.status?.error || '#FF5252' }]}>
            {coinError}
          </GlobalText>
        )}
        {coinPurchaseLoading && (
          <ActivityIndicator size="small" color={colors.text.primary} style={{ marginBottom: 8 }} />
        )}
        <View style={styles.coinGrid}>
          {coinPackagesLoading ? (
            <ActivityIndicator
              size="large"
              color={colors.text.primary}
              style={{ flex: 1, marginVertical: 20 }}
            />
          ) : coinPackages.length > 0 ? (
            coinPackages.map((pkg) => (
              <TouchableOpacity
                key={pkg.id}
                activeOpacity={0.7}
                disabled={coinPurchaseLoading}
                onPress={() => handleCoinPurchase(pkg)}
                style={{ width: '48%' }}
              >
                <LinearGradient
                  colors={['rgba(72,68,69,0.8)', 'rgba(40,40,40,0.8)']}
                  style={[styles.coinBox, coinPurchaseLoading && { opacity: 0.5 }]}
                >
                  <View style={styles.coinRow}>
                    <CoinIcon width={18} height={18} />
                    <GlobalText style={[styles.coinAmount, { color: colors.text.primary }]}>
                      {pkg.coins}
                    </GlobalText>
                    {(pkg.bonus_coins ?? 0) > 0 && (
                      <GlobalText style={[styles.coinBonus, { color: colors.text.muted }]}>
                        +{pkg.bonus_coins}
                      </GlobalText>
                    )}
                  </View>
                  <GlobalText style={[styles.coinPrice, { color: colors.text.primary }]}>
                    {pkg.currency === 'INR' ? '₹' : '$'}
                    {pkg.price}
                  </GlobalText>
                </LinearGradient>
              </TouchableOpacity>
            ))
          ) : !coinError ? (
            <GlobalText
              style={[styles.tipText, { color: colors.text.muted, textAlign: 'center', flex: 1 }]}
            >
              {t('coins.no_packages', { defaultValue: 'No coin packages available' })}
            </GlobalText>
          ) : null}
        </View>

        {/* ACTIVE SUBSCRIPTION BANNER */}
        {subscriptionStatus?.has_subscription && (
          <View style={styles.activeSubscriptionBanner}>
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
          </View>
        )}

        {/* MEMBERSHIP */}
        <View style={[styles.block, styles.membershipBlock]}>
          <GlobalText style={[styles.membershipTitle, { color: colors.text.primary }]}>
            {t('membership.membership_title', { defaultValue: 'Membership' })}
          </GlobalText>
          {isLoading ? (
            <ActivityIndicator size="large" color={colors.text.primary} style={{ marginTop: 20 }} />
          ) : plans.length > 0 ? (
            plans.map((plan) => {
              const displayPlan = formatPlanForDisplay(plan);
              return (
                <SubscriptionCard
                  key={plan.id}
                  plan={displayPlan}
                  styles={styles}
                  isActive={subscriptionStatus?.plan_id === plan.id}
                  onPress={() =>
                    navigation.navigate('DetailedMembershipScreen', { plan: displayPlan })
                  }
                />
              );
            })
          ) : (
            <GlobalText style={[styles.tipText, { color: colors.text.muted, textAlign: 'center' }]}>
              {t('coins.no_plans', { defaultValue: 'No subscription plans available' })}
            </GlobalText>
          )}
        </View>

        {/* TIPS */}
        <View>
          <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
            {t('membership.tips_title', { defaultValue: 'Tips' })}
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

      {/* Purchase Success Toast */}
      {toastMessage && (
        <StyledPurchaseSuccessfulToast
          opacity={toastOpacity}
          message={toastMessage}
          subMessage={toastSubMessage}
        />
      )}
    </SafeAreaView>
  );
};

/* ---------------- SUBSCRIPTION CARD ---------------- */

const SubscriptionCard = ({ plan, styles, onPress, isActive }: any) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <LinearGradient
        colors={
          isActive
            ? ['rgba(46, 125, 50, 0.3)', 'rgba(27, 94, 32, 0.3)']
            : ['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.15 }}
        locations={[0, 1]}
        style={[styles?.subscriptionCard, isActive && styles?.activeCard]}
      >
        {isActive && (
          <View style={styles?.activeBadge}>
            <GlobalText style={styles?.activeBadgeText}>
              {t('membership.active_badge', { defaultValue: 'Active' })}
            </GlobalText>
          </View>
        )}
        <View style={styles?.cardContentRow}>
          <View style={styles?.leftColumn}>
            <GlobalText style={[styles?.subTitle, isActive && { color: '#4CAF50' }]}>
              {plan.title}
            </GlobalText>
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

    coinErrorText: {
      fontSize: 13,
      textAlign: 'center',
      marginBottom: 8,
    },
    tipsList: { marginTop: 4 },
    tipText: { fontSize: 14, color: '#B0B0B0', lineHeight: 20 },
    membershipBlock: {
      marginVertical: 24,
    },

    /* WEEKEND PASS */
    weekendPassCard: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: scaleSize(8),
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(24),
      gap: scaleSize(16),
    },
    weekendPassShadowRing: {
      borderRadius: scaleSize(10),
      shadowColor: '#FF3B6A',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.6,
      shadowRadius: scaleSize(10),
      elevation: scaleSize(8),
    },
    weekendPassCardOfferWrapper: {
      borderRadius: scaleSize(8),
      borderWidth: scaleSize(2),
      borderColor: colors.brand.primary,
      overflow: 'hidden',
    },
    weekendPassCardInner: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(24),
      gap: scaleSize(16),
    },
    weekendPassTitle: {
      fontSize: scaleFontSize(16),
      fontWeight: '700',
      color: '#FBD785',
    },
    weekendPassDesc: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: '#FFFFFF',
      marginTop: scaleSize(4),
    },
    weekendPassDayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: scaleSize(4),
    },
    weekendPassSeeDetails: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: '#FBDB8D',
      textDecorationLine: 'underline' as const,
    },
    weekendPassBadge: {
      position: 'absolute',
      top: scaleSize(-10),
      right: scaleSize(12),
      borderRadius: 9999,
      paddingVertical: scaleSize(4),
      paddingHorizontal: scaleSize(10),
      zIndex: 1,
    },
    weekendPassBadgeText: {
      fontSize: scaleFontSize(10),
      fontWeight: '500',
      color: '#212121',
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
      fontSize: 16,
      fontWeight: '700',
      color: '#4CAF50',
    },
    activeSubscriptionExpiry: {
      fontSize: 12,
      color: '#81C784',
      marginTop: 4,
    },

    /* ACTIVE CARD */
    activeCard: {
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
    },
    activeBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });

export default MembershipScreen;
