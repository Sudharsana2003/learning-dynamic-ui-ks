import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import GiftAndCoin from '../../assets/buyCoins/Gift and Coin.svg';
import ShiningStars from '../../assets/buyCoins/shining golden-stars.svg';
import ShinningStarIcon from '../../assets/buyCoins/Shinning star.svg';
import FirstTimeOfferIcon from '../../assets/buyCoins/First time offer icon.svg';
import StarterPackIcon from '../../assets/buyCoins/Starter pack icon.svg';
import BestValuePackIcon from '../../assets/buyCoins/Best Value Pack Icon.svg';
import ClockIcon from '../../assets/buyCoins/Clock Icon.svg';
import CancelIcon from '../../assets/buyCoins/Cancel Icon.svg';
import { getCoinPackages } from '../../api/payment';
import { PurchaseService, CoinPackage } from '../../services/PurchaseService';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { ThemeColors } from '../../theme/colors';
import { useNavigation } from '@react-navigation/native';
import { SubscriptionService } from '@/services/SubscriptionService';

interface CoinPackageExtended extends CoinPackage {
  name?: string;
}

interface BuyCoinsModalProps {
  visible: boolean;
  episodeCost: any;
  userBalance: number;
  onClose: () => void;
  onPurchaseSuccess: () => void;
  onModalHide?: () => void;
  isFirstTimeUser?: boolean;
}

const getPackageIcon = (pkg: CoinPackageExtended) => {
  const name = (pkg.name || '').toLowerCase();
  if (name.includes('best') || name.includes('value')) {
    return <BestValuePackIcon width={42} height={42} />;
  }
  return <StarterPackIcon width={42} height={42} />;
};

const BuyCoinsModal: React.FC<BuyCoinsModalProps> = ({
  visible,
  userBalance,
  onClose,
  onPurchaseSuccess,
  isFirstTimeUser = false,
}) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const navigation = useNavigation<any>();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [packages, setPackages] = useState<CoinPackageExtended[]>([]);
  const [loading, setLoading] = useState(false);
  const [purchasingId, setPurchasingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Existing user view — subscription plans
  const [plans, setPlans] = useState<any[]>([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState<any>(null);
  const [plansLoading, setPlansLoading] = useState(false);

  const fetchCoinPackages = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCoinPackages();
      setPackages(response.data);
    } catch {
      setError(t('buy_coins_modal.failed_to_load_packages'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const fetchPlans = useCallback(async () => {
    if (isFirstTimeUser) return;
    try {
      setPlansLoading(true);
      const [plansData, statusData] = await Promise.all([
        SubscriptionService.getPlans(),
        SubscriptionService.getStatus(),
      ]);
      setPlans(plansData);
      setSubscriptionStatus(statusData);
    } catch (err) {
      console.error('Failed to fetch plans:', err);
    } finally {
      setPlansLoading(false);
    }
  }, [isFirstTimeUser]);

  useEffect(() => {
    if (visible) {
      fetchCoinPackages();
      fetchPlans();
    }
  }, [visible, fetchCoinPackages, fetchPlans]);

  const handleBuy = async (pkg: CoinPackageExtended) => {
    setPurchasingId(pkg.id);
    await PurchaseService.purchaseCoinPackage(pkg, {
      onLoading: (l) => {
        if (!l) setPurchasingId(null);
      },
      onError: (e) => {
        setError(e);
        setPurchasingId(null);
      },
      onSuccess: () => {
        setPurchasingId(null);
        onPurchaseSuccess();
        onClose();
      },
    });
  };

  const formatPlan = (plan: any) => {
    const priceSymbol = plan.currency === 'INR' ? '₹' : plan.currency;
    const periodMap: Record<string, string> = { weekly: 'week', monthly: 'month', annual: 'year' };
    const suffix = periodMap[plan.billing_period] ? `/${periodMap[plan.billing_period]}` : '';
    return {
      id: plan.id.toString(),
      title: t(`membership.${plan.billing_period}.title`, { defaultValue: plan.name }),
      desc: t(`membership.${plan.billing_period}.description`, {
        defaultValue: plan.description || '',
      }),
      price: `${priceSymbol}${plan.price}${suffix}`,
      autoRenew:
        plan.billing_period !== 'lifetime'
          ? t('membership.auto_renew', { defaultValue: 'Auto renew- Cancel anytime' })
          : t('membership.one_time_purchase', { defaultValue: 'One-time purchase' }),
      subscriptionPlan: plan,
    };
  };

  if (!visible) return null;

  // ── Existing user view — mirrors MembershipScreen layout ──────────────────
  if (!isFirstTimeUser) {
    return (
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.container, styles.existingContainer]}>
          <ScrollView
            style={styles.existingScrollView}
            contentContainerStyle={styles.existingScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Close button */}
            <Pressable style={styles.existingCloseBtn} onPress={onClose}>
              <CancelIcon width={28} height={28} />
            </Pressable>

            {/* Title + balance */}
            <View style={styles.header}>
              <Text style={[typography.heading1, styles.titleText]}>
                {t('buy_coins_modal.title')}
              </Text>
              <View style={styles.balancePill}>
                <Text style={[typography.smallText, styles.balanceLabel]}>
                  {t('buy_coins_modal.balance')}
                </Text>
                <CoinIcon width={16} height={16} />
                <Text style={[typography.smallText, styles.balanceValue]}>{userBalance}</Text>
              </View>
            </View>

            {/* Coins section */}
            <Text style={[typography.heading2, styles.sectionLabel]}>
              {t('profile_screen.coins', { defaultValue: 'Coins' })}
            </Text>

            {loading ? (
              <ActivityIndicator
                color={colors.brand.gradientStart}
                size="large"
                style={{ marginVertical: 24 }}
              />
            ) : (
              <View style={styles.coinGrid}>
                {packages.map((pkg) => (
                  <TouchableOpacity
                    key={pkg.id}
                    onPress={() => handleBuy(pkg)}
                    disabled={purchasingId !== null}
                    activeOpacity={0.8}
                    style={styles.coinBoxWrapper}
                  >
                    <LinearGradient
                      colors={['rgba(72,68,69,0.8)', 'rgba(40,40,40,0.8)']}
                      style={styles.coinBox}
                    >
                      {purchasingId === pkg.id ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <>
                          <View style={styles.coinBoxRow}>
                            <CoinIcon width={18} height={18} />
                            <Text style={styles.coinBoxAmount}>{pkg.coins}</Text>
                            {pkg.bonus_coins ? (
                              <Text style={styles.coinBoxBonus}>+{pkg.bonus_coins}</Text>
                            ) : null}
                          </View>
                          <Text style={styles.coinBoxPrice}>
                            {pkg.currency === 'INR' ? '₹' : '$'}
                            {pkg.price}
                          </Text>
                        </>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {error ? (
              <Text style={[{ color: colors.status.error, textAlign: 'center', marginBottom: 12 }]}>
                {error}
              </Text>
            ) : null}

            {/* Active subscription banner */}
            {subscriptionStatus?.has_subscription && (
              <LinearGradient
                colors={['rgba(46, 125, 50, 0.3)', 'rgba(27, 94, 32, 0.3)']}
                style={styles.activeSubBanner}
              >
                <Text style={styles.activeSubText}>
                  {t('buy_coins_modal.active_plan', { name: subscriptionStatus.plan_name })}
                </Text>
                <Text style={styles.activeSubExpiry}>
                  {t('buy_coins_modal.days_remaining', {
                    count: subscriptionStatus.days_remaining,
                  })}
                </Text>
              </LinearGradient>
            )}

            {/* Membership section */}
            <Text style={[typography.heading2, styles.sectionLabel, { marginTop: 24 }]}>
              {t('membership.membership_title', { defaultValue: 'Membership' })}
            </Text>

            {plansLoading ? (
              <ActivityIndicator
                color={colors.brand.gradientStart}
                size="large"
                style={{ marginVertical: 16 }}
              />
            ) : (
              plans.map((plan) => {
                const displayPlan = formatPlan(plan);
                const isActive = subscriptionStatus?.plan_id === plan.id;
                return (
                  <TouchableOpacity
                    key={plan.id}
                    onPress={() =>
                      navigation.navigate('DetailedMembershipScreen', { plan: displayPlan })
                    }
                    activeOpacity={0.8}
                    style={{ marginBottom: 16 }}
                  >
                    <LinearGradient
                      colors={
                        isActive
                          ? ['rgba(46, 125, 50, 0.3)', 'rgba(27, 94, 32, 0.3)']
                          : ['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0.15 }}
                      style={[styles.subCard, isActive && styles.subCardActive]}
                    >
                      <View style={styles.subCardContent}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.subCardTitle, isActive && { color: '#4CAF50' }]}>
                            {displayPlan.title}
                          </Text>
                          <Text style={[styles.subCardDesc, { color: colors.text.primary }]}>
                            {displayPlan.desc}
                          </Text>
                          <Text style={[styles.subCardAuto, { color: colors.text.muted }]}>
                            {displayPlan.autoRenew}
                          </Text>
                        </View>
                        <Text style={[styles.subCardPrice, { color: colors.text.primary }]}>
                          {displayPlan.price}
                        </Text>
                      </View>
                    </LinearGradient>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    );
  }

  // ── First-time user view ──────────────────────────────────────────────────
  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.container}>
        {/* Row 1: drag handle (center) + close button (right) */}
        <View style={styles.topBar}>
          <View style={styles.dragHandle} />
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={8}>
            <CancelIcon width={28} height={28} />
          </TouchableOpacity>
        </View>

        {/* Row 2: title (left) + balance pill (right) */}
        <View style={styles.header}>
          <Text style={[typography.heading1, styles.titleText]}>{t('buy_coins_modal.title')}</Text>
          <View style={styles.balancePill}>
            <Text style={[typography.smallText, styles.balanceLabel]}>
              {t('buy_coins_modal.balance')}
            </Text>
            <CoinIcon width={16} height={16} />
            <Text style={[typography.smallText, styles.balanceValue]}>{userBalance}</Text>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Welcome Offer Banner */}
          <View style={styles.welcomeBanner}>
            <GiftAndCoin width={52} height={52} />
            <View style={styles.bannerTextBlock}>
              <Text style={styles.bannerTitle}>{t('buy_coins_modal.welcome_title')}</Text>
              <Text style={styles.bannerHint}>{t('buy_coins_modal.welcome_hint')}</Text>
            </View>
            <View style={styles.shiningStarsContainer}>
              <ShiningStars width={44} height={44} />
            </View>
          </View>

          {/* Section Header */}
          <View style={styles.sectionHeader}>
            <FirstTimeOfferIcon width={22} height={22} />
            <Text style={[typography.heading2, styles.sectionTitle]}>
              {t('buy_coins_modal.first_time_offers')}
            </Text>
          </View>

          {/* Loading */}
          {loading && (
            <ActivityIndicator
              color={colors.brand.gradientStart}
              size="large"
              style={{ marginVertical: 24 }}
            />
          )}

          {/* Error */}
          {error ? (
            <Text
              style={[
                typography.smallText,
                { color: colors.status.error, textAlign: 'center', marginBottom: 12 },
              ]}
            >
              {error}
            </Text>
          ) : null}

          {/* Package Cards */}
          {!loading &&
            packages.map((pkg) => (
              <View key={pkg.id} style={styles.packageCard}>
                {/* Card Top Row: Icon + Name + Limited Badge */}
                <View style={styles.cardTopRow}>
                  <View style={styles.cardTitleRow}>
                    {getPackageIcon(pkg)}
                    <Text style={[typography.bodyText, styles.packageName]}>
                      {pkg.name || t('buy_coins_modal.coins_count', { count: pkg.coins })}
                    </Text>
                  </View>
                  <View style={styles.limitedBadge}>
                    <ClockIcon width={12} height={12} />
                    <Text style={styles.limitedText}>{t('buy_coins_modal.limited_time')}</Text>
                  </View>
                </View>

                {/* Coins + Bonus Badge */}
                <View style={styles.coinsRow}>
                  <CoinIcon width={32} height={32} />
                  <Text style={styles.coinAmount}>{pkg.coins}</Text>
                  {pkg.bonus_coins ? (
                    <View style={styles.bonusBadge}>
                      <ShinningStarIcon width={14} height={14} />
                      <Text style={styles.bonusText}>
                        {t('buy_coins_modal.bonus_coins', { count: pkg.bonus_coins })}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Price */}
                <View style={styles.priceRow}>
                  <Text style={styles.priceText}>{pkg.currency === 'INR' ? '₹' : '$'}</Text>
                  <Text style={styles.priceText}>{pkg.price}</Text>
                </View>

                {/* Duration */}
                <View style={styles.durationRow}>
                  <ClockIcon width={14} height={14} />
                  <Text style={styles.durationText}>{t('buy_coins_modal.first_7_days')}</Text>
                </View>

                {/* CTA Button */}
                <TouchableOpacity
                  onPress={() => handleBuy(pkg)}
                  disabled={purchasingId !== null}
                  style={styles.ctaWrapper}
                  activeOpacity={0.85}
                >
                  <LinearGradient
                    colors={[colors.brand.gradientStart, colors.brand.gradientEnd]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.ctaBtn}
                  >
                    {purchasingId === pkg.id ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.ctaBtnText}>
                        {t('buy_coins_modal.get_package', {
                          name: pkg.name || t('buy_coins_modal.coins_count', { count: pkg.coins }),
                        })}
                      </Text>
                    )}
                  </LinearGradient>
                </TouchableOpacity>

                {/* Hint */}
                <Text style={styles.hintText}>
                  {t('buy_coins_modal.try_premium_hint', {
                    currency: pkg.currency === 'INR' ? '₹' : '$',
                    price: pkg.price,
                  })}
                </Text>
              </View>
            ))}
        </ScrollView>
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: 'flex-end',
      zIndex: 300,
      elevation: 300,
    },
    backdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.65)',
    },
    container: {
      backgroundColor: colors.background.secondary,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      paddingHorizontal: 20,
      paddingTop: 12,
      maxHeight: '88%',
    },
    dragHandle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      marginBottom: 16,
      backgroundColor: colors.border.primary,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
      position: 'relative',
    },
    closeBtn: {
      position: 'absolute',
      right: 0,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      marginBottom: 16,
    },
    titleText: {
      color: colors.text.primary,
      marginRight: 12,
    },
    balancePill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      backgroundColor: colors.background.tertiary,
    },
    balanceLabel: {
      color: colors.text.muted,
      marginRight: 4,
    },
    balanceValue: {
      color: colors.text.primary,
      fontWeight: 'bold',
      marginLeft: 4,
    },
    scrollContent: {
      paddingBottom: 32,
    },

    // Welcome Banner
    welcomeBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#FF003380',
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
      marginBottom: 20,
      gap: 10,
      overflow: 'hidden',
    },
    bannerTextBlock: {
      flex: 1,
      gap: 3,
    },
    shiningStarsContainer: {
      position: 'absolute',
      bottom: 0,
      right: 0,
    },
    bannerTitle: {
      color: '#F9C31F',
      fontWeight: '500',
      fontSize: 13,
      lineHeight: 18,
    },
    bannerHint: {
      color: isDark ? '#FFFFFF' : '#5A1A26',
      fontSize: 11,
      fontWeight: '500',
    },

    // Section Header
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },
    sectionTitle: {
      color: colors.text.primary,
      marginLeft: 8,
    },

    // Package Card
    packageCard: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: '#FFCC2980',
      backgroundColor: isDark ? '#21212180' : colors.background.card,
      padding: 16,
      gap: 16,
      marginBottom: 14,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.25,
      shadowRadius: 3,
      elevation: 3,
    },
    cardTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    packageName: {
      color: colors.text.primary,
      fontWeight: '600',
    },
    limitedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#CF2E4E4D' : '#CF2E4ECC',
      paddingTop: 8,
      paddingBottom: 8,
      paddingLeft: 16,
      paddingRight: 16,
      borderRadius: 9999,
      gap: 4,
    },
    limitedText: {
      fontSize: 11,
      fontWeight: '500',
      color: '#FFFFFF',
    },
    coinsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    coinAmount: {
      fontSize: 24,
      fontWeight: '700',
      lineHeight: 24,
      color: colors.text.primary,
    },
    bonusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: isDark ? '#65500E40' : '#FFF8E1',
      borderRadius: 25,
      borderWidth: 0.5,
      borderColor: '#F3BE1F4D',
      paddingTop: 8,
      paddingBottom: 8,
      paddingLeft: 16,
      paddingRight: 16,
    },
    bonusText: {
      color: '#F3BE1F',
      fontSize: 12,
      fontWeight: '600',
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    priceText: {
      fontSize: 24,
      fontWeight: '700',
      color: colors.text.primary,
    },
    durationRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    durationText: {
      color: colors.text.primary,
      marginLeft: 6,
      fontSize: 12,
    },
    ctaWrapper: {
      borderRadius: 37,
      borderWidth: 1,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    ctaBtn: {
      height: 45,
      paddingTop: 8,
      paddingBottom: 8,
      paddingLeft: 16,
      paddingRight: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ctaBtnText: {
      color: '#FFFFFF',
      fontWeight: '500',
      fontSize: 15,
      lineHeight: 15,
    },
    hintText: {
      textAlign: 'center',
      fontSize: 16,
      fontWeight: '400',
      lineHeight: 16,
      color: colors.text.muted,
    },

    // ── Existing user view styles ─────────────────────────────────────────────
    existingContainer: {
      paddingHorizontal: 16,
      paddingTop: 16,
      maxHeight: '85%',
    },
    existingScrollView: {
      flexShrink: 1,
    },
    existingScrollContent: {
      paddingBottom: 24,
    },
    existingCloseBtn: {
      alignSelf: 'flex-end',
      marginBottom: 8,
    },
    sectionLabel: {
      color: colors.text.primary,
      marginBottom: 12,
    },

    // Coin grid (2-column)
    coinGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: 12,
      marginBottom: 24,
    },
    coinBoxWrapper: {
      width: '48%',
    },
    coinBox: {
      borderRadius: 10,
      paddingHorizontal: 16,
      height: 85,
      justifyContent: 'center',
    },
    coinBoxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    coinBoxAmount: {
      fontSize: 18,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    coinBoxBonus: {
      fontSize: 13,
      color: '#B0B0B0',
    },
    coinBoxPrice: {
      marginTop: 4,
      fontSize: 14,
      color: '#FFFFFF',
    },

    // Active subscription banner
    activeSubBanner: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#4CAF50',
      padding: 16,
      alignItems: 'center',
      marginBottom: 16,
    },
    activeSubText: {
      fontSize: 16,
      fontWeight: '700',
      color: '#4CAF50',
    },
    activeSubExpiry: {
      fontSize: 12,
      color: '#81C784',
      marginTop: 4,
    },

    // Subscription plan cards
    subCard: {
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: '#BE973A',
      padding: 16,
      minHeight: 100,
      justifyContent: 'center',
    },
    subCardActive: {
      borderColor: '#4CAF50',
    },
    subCardContent: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    subCardTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: '#FBD785',
    },
    subCardDesc: {
      fontSize: 14,
      marginVertical: 4,
    },
    subCardAuto: {
      fontSize: 11,
    },
    subCardPrice: {
      fontSize: 16,
      fontWeight: '700',
    },
  });

export default BuyCoinsModal;
