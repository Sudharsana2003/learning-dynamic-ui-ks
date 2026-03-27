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
import StarIcon from '../../assets/buyCoins/star.svg';
import ShinningStarIcon from '../../assets/buyCoins/Shinning star.svg';
import FirstTimeOfferIcon from '../../assets/buyCoins/First time offer icon.svg';
import StarterPackIcon from '../../assets/buyCoins/Starter pack icon.svg';
import BestValuePackIcon from '../../assets/buyCoins/Best Value Pack Icon.svg';
import ClockIcon from '../../assets/buyCoins/Clock Icon.svg';
import CancelIcon from '../../assets/buyCoins/Cancel Icon.svg';
import UnlockIcon from '../../assets/buyCoins/Unlock.svg';
import { getCoinPackages } from '../../api/payment';
import { PurchaseService, CoinPackage } from '../../services/PurchaseService';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { ThemeColors } from '../../theme/colors';
import { useNavigation } from '@react-navigation/native';
import { SubscriptionService } from '@/services/SubscriptionService';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { useWeekendOffer } from '@/hooks/useWeekendOffer';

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
  membershipEnabled?: boolean;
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
  episodeCost,
  userBalance,
  onClose,
  onPurchaseSuccess,
  membershipEnabled = false,
}) => {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const navigation = useNavigation<any>();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [packages, setPackages] = useState<CoinPackageExtended[]>([]);
  const [isNewUser, setIsNewUser] = useState(false);
  const [loading, setLoading] = useState(false);
  const [purchasingId, setPurchasingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Existing user view — subscription plans
  const [plans, setPlans] = useState<any[]>([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState<any>(null);
  const [plansLoading, setPlansLoading] = useState(false);

  // Weekend pass
  const {
    offer: weekendOffer,
    eligible: weekendEligible,
    activePass: weekendActivePass,
    loading: weekendLoading,
  } = useWeekendOffer();

  const fetchPlans = useCallback(async () => {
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
  }, []);

  const fetchCoinPackages = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCoinPackages();
      const { is_new_user, packages: pkgs } = response.data;
      setIsNewUser(is_new_user);
      setPackages(pkgs);
      if (!is_new_user) {
        fetchPlans();
      }
    } catch {
      setError(t('buy_coins_modal.failed_to_load_packages'));
    } finally {
      setLoading(false);
    }
  }, [t, fetchPlans]);

  useEffect(() => {
    if (visible) {
      fetchCoinPackages();
    }
  }, [visible, fetchCoinPackages]);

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
    const periodKeys: Record<string, string> = {
      weekly: 'weekly',
      monthly: 'monthly',
      annual: 'yearly',
      yearly: 'yearly',
      quarterly: 'quarterly',
    };
    const periodKey = periodKeys[plan.billing_period];
    const suffix = periodKey ? `/${t(`membership.duration_label.${periodKey}`)}` : '';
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
  if (!isNewUser) {
    return (
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.container, styles.existingContainer]}>
          <ScrollView
            style={styles.existingScrollView}
            contentContainerStyle={styles.existingScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Title row: title + close button */}
            <View style={styles.existingTitleRow}>
              <Text style={[typography.heading1, styles.titleText]}>
                {t('buy_coins_modal.title')}
              </Text>
              <Pressable onPress={onClose}>
                <CancelIcon width={28} height={28} />
              </Pressable>
            </View>

            {/* Episode cost + balance row */}
            <View style={styles.episodeBalanceRow}>
              <Text style={styles.episodeLabel}>
                {t('buy_coins_modal.this_episode', { defaultValue: 'This episode:' })}
              </Text>
              <CoinIcon width={16} height={16} />
              <Text style={styles.episodeValue}>{String(episodeCost).padStart(2, '0')}</Text>
              <Text style={styles.episodeLabel}>
                {t('buy_coins_modal.balance', { defaultValue: 'Balance:' })}
              </Text>
              <CoinIcon width={16} height={16} />
              <Text style={styles.episodeValue}>{String(userBalance).padStart(2, '0')}</Text>
            </View>

            {/* Weekend Pass Section */}
            {!weekendLoading && (weekendEligible || weekendActivePass) && (
              <TouchableOpacity
                onPress={() => {
                  onClose();
                  navigation.navigate('WeekendPassScreen');
                }}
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
                      <Text style={styles.weekendPassBadgeText}>
                        {weekendOffer.discount_percentage}%{' '}
                        {t('buycoins_membership.off', { defaultValue: 'OFF' })}
                      </Text>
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
                          <Text style={styles.weekendPassTitle}>
                            {t('weekend_pass.active_title', {
                              defaultValue: `${weekendOffer?.name ?? 'Weekend Pass'} Active`,
                              name: weekendOffer?.name ?? 'Weekend Pass',
                            })}
                          </Text>
                          <Text style={styles.weekendPassDesc}>
                            {t('weekend_pass.active_desc', {
                              defaultValue: `Unlimited access until ${weekendOffer ? t(`weekend_pass.day_${weekendOffer.availability_end_day}`) : t('weekend_pass.day_6')}`,
                              endDay: weekendOffer
                                ? t(`weekend_pass.day_${weekendOffer.availability_end_day}`)
                                : t('weekend_pass.day_6'),
                            })}
                          </Text>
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
                            <Text style={styles.weekendPassTitle}>
                              {weekendOffer?.name ||
                                t('buycoins_membership.binge_deal_title', {
                                  defaultValue: 'Weekend Binge Deal!',
                                })}
                            </Text>
                            {weekendOffer ? (
                              <>
                                <View style={styles.weekendPassDayRow}>
                                  <Text
                                    style={[styles.weekendPassDesc, { flex: 1 }]}
                                    numberOfLines={1}
                                  >
                                    {t(`weekend_pass.day_${weekendOffer.availability_start_day}`)} –{' '}
                                    {t(`weekend_pass.day_${weekendOffer.availability_end_day}`)}
                                  </Text>
                                  <Text style={styles.weekendPassSeeDetails}>
                                    {t('buycoins_membership.see_details', {
                                      defaultValue: 'See Details',
                                    })}
                                  </Text>
                                </View>
                                <Text style={styles.weekendPassDesc}>
                                  {`${t('buycoins_membership.from', { defaultValue: 'From' })} ${weekendOffer.currency === 'INR' ? '₹' : '$'}${weekendOffer.price}`}
                                </Text>
                              </>
                            ) : (
                              <Text style={styles.weekendPassDesc}>
                                {t('weekend_pass.generic_desc', {
                                  defaultValue: 'Unlimited weekend access',
                                })}
                              </Text>
                            )}
                          </View>
                        </LinearGradient>
                      </View>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            )}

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

            {/* Unlock Rest of Episodes banner */}
            <TouchableOpacity style={styles.unlockBanner} activeOpacity={0.8}>
              <LinearGradient
                colors={['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.15 }}
                style={styles.unlockGradient}
              >
                <View style={styles.unlockLeft}>
                  <View style={styles.unlockTitleRow}>
                    <UnlockIcon width={32} height={32} />
                    <Text style={styles.unlockTitle}>
                      {t('buy_coins_modal.unlock_rest', {
                        defaultValue: 'Unlock Rest of the Episodes',
                      })}
                    </Text>
                  </View>
                  <Text style={styles.unlockBonus}>
                    +20 {t('buy_coins_modal.bonus_coins_label', { defaultValue: 'Bonus Coins' })}
                  </Text>
                </View>
                <View style={styles.unlockRight}>
                  <Text style={styles.unlockPrice}>₹350.00</Text>
                  <Text style={styles.unlockOriginalPrice}>₹620.00</Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            {/* Active subscription banner */}
            {membershipEnabled && subscriptionStatus?.has_subscription && (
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
            {membershipEnabled && (
              <Text style={[typography.heading2, styles.sectionLabel, { marginTop: 24 }]}>
                {t('membership.membership_title', { defaultValue: 'Membership' })}
              </Text>
            )}

            {membershipEnabled &&
              (plansLoading ? (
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
                      style={{
                        marginBottom: 16,
                        marginTop: plan.billing_period === 'weekly' ? 12 : 0,
                      }}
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
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={[styles.subCardPrice, { color: colors.text.primary }]}>
                              {displayPlan.price}
                            </Text>
                            {plan.billing_period === 'weekly' && !isActive && (
                              <Text style={styles.subCardOriginalPrice}>₹620.00</Text>
                            )}
                          </View>
                        </View>
                      </LinearGradient>
                      {/* TODO: Limited Time badge temporarily disabled
                    {plan.billing_period === 'weekly' && !isActive && (
                      <View style={styles.limitedTimeBadge}>
                        <Text style={styles.limitedTimeBadgeText}>
                          {t('buy_coins_modal.limited_time')} 23:40:05
                        </Text>
                      </View>
                    )} */}
                    </TouchableOpacity>
                  );
                })
              ))}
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
              <StarIcon width={44} height={44} />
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
                    colors={[
                      colors.brand.gradientStart,
                      colors.brand.gradientMid,
                      colors.brand.gradientEnd,
                    ]}
                    locations={[0, 0.3, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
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
      borderTopLeftRadius: scaleSize(20),
      borderTopRightRadius: scaleSize(20),
      paddingHorizontal: scaleSize(20),
      paddingTop: scaleSize(12),
      maxHeight: '88%',
    },
    dragHandle: {
      alignSelf: 'center',
      width: scaleSize(40),
      height: scaleSize(4),
      borderRadius: scaleSize(2),
      marginBottom: scaleSize(16),
      backgroundColor: colors.border.primary,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: scaleSize(16),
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
      marginBottom: scaleSize(16),
    },
    titleText: {
      color: colors.text.primary,
      marginRight: scaleSize(12),
    },
    balancePill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: scaleSize(12),
      paddingVertical: scaleSize(6),
      borderRadius: scaleSize(10),
      backgroundColor: colors.background.tertiary,
    },
    balanceLabel: {
      color: colors.text.muted,
      marginRight: scaleSize(4),
    },
    balanceValue: {
      color: colors.text.primary,
      fontWeight: 'bold',
      marginLeft: scaleSize(4),
    },
    scrollContent: {
      paddingBottom: scaleSize(32),
    },

    // Welcome Banner
    welcomeBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#FF003380',
      borderRadius: scaleSize(12),
      paddingHorizontal: scaleSize(10),
      paddingVertical: scaleSize(8),
      marginBottom: scaleSize(20),
      gap: scaleSize(10),
      overflow: 'hidden',
    },
    bannerTextBlock: {
      flex: 1,
      gap: scaleSize(3),
    },
    shiningStarsContainer: {
      position: 'absolute',
      bottom: 0,
      right: 0,
    },
    bannerTitle: {
      color: '#FBD785',
      fontWeight: '500',
      fontSize: scaleFontSize(13),
      lineHeight: scaleFontSize(18),
    },
    bannerHint: {
      color: isDark ? '#FFFFFF' : '#5A1A26',
      fontSize: scaleFontSize(11),
      fontWeight: '500',
    },

    // Section Header
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: scaleSize(14),
    },
    sectionTitle: {
      color: colors.text.primary,
      marginLeft: scaleSize(8),
    },

    // Package Card
    packageCard: {
      borderRadius: scaleSize(16),
      borderWidth: 1,
      borderColor: '#FFCC2980',
      backgroundColor: isDark ? '#21212180' : colors.background.card,
      padding: scaleSize(16),
      gap: scaleSize(16),
      marginBottom: scaleSize(14),
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.25,
      shadowRadius: scaleSize(3),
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
      gap: scaleSize(8),
    },
    packageName: {
      color: colors.text.primary,
      fontWeight: '600',
    },
    limitedBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.brand.gradientMid,
      paddingTop: scaleSize(8),
      paddingBottom: scaleSize(8),
      paddingLeft: scaleSize(16),
      paddingRight: scaleSize(16),
      borderRadius: scaleSize(10),
      gap: scaleSize(4),
    },
    limitedText: {
      fontSize: scaleFontSize(11),
      fontWeight: '500',
      color: '#FFFFFF',
    },
    coinsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
    },
    coinAmount: {
      fontSize: scaleFontSize(24),
      fontWeight: '700',
      lineHeight: scaleFontSize(24),
      color: colors.text.primary,
    },
    bonusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
      backgroundColor: isDark ? '#65500E40' : '#FFF8E1',
      borderRadius: scaleSize(10),
      borderWidth: 0.5,
      borderColor: '#F3BE1F4D',
      paddingTop: scaleSize(8),
      paddingBottom: scaleSize(8),
      paddingLeft: scaleSize(16),
      paddingRight: scaleSize(16),
    },
    bonusText: {
      color: '#F3BE1F',
      fontSize: scaleFontSize(12),
      fontWeight: '600',
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(4),
    },
    priceText: {
      fontSize: scaleFontSize(24),
      fontWeight: '700',
      color: colors.text.primary,
    },
    durationRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    durationText: {
      color: colors.text.primary,
      marginLeft: scaleSize(6),
      fontSize: scaleFontSize(12),
    },
    ctaWrapper: {
      borderRadius: scaleSize(37),
      borderWidth: 1,
      borderColor: 'transparent',
      overflow: 'hidden',
    },
    ctaBtn: {
      height: scaleSize(45),
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(16),
      alignItems: 'center',
      justifyContent: 'center',
    },
    ctaBtnText: {
      color: '#FFFFFF',
      fontWeight: '500',
      fontSize: scaleFontSize(15),
      lineHeight: scaleFontSize(15),
    },
    hintText: {
      textAlign: 'center',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      lineHeight: scaleFontSize(16),
      color: colors.text.muted,
    },

    // Weekend Pass card (active/green state — gradient is the outer card)
    weekendPassCard: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: scaleSize(8),
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(24),
      gap: scaleSize(16),
    },
    weekendPassShadowRing: {},
    // Weekend Pass offer state — border + clip wrapper
    weekendPassCardOfferWrapper: {
      borderRadius: scaleSize(8),
      borderWidth: scaleSize(2),
      borderColor: colors.brand.primary,
      overflow: 'hidden',
    },
    // Inner gradient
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
      textDecorationLine: 'underline',
    },
    weekendPassBadge: {
      position: 'absolute',
      top: scaleSize(-10),
      right: scaleSize(12),
      borderRadius: scaleSize(10),
      paddingVertical: scaleSize(4),
      paddingHorizontal: scaleSize(10),
      zIndex: 1,
    },
    weekendPassBadgeText: {
      fontSize: scaleFontSize(10),
      fontWeight: '500',
      color: '#212121',
    },

    // ── Existing user view styles ─────────────────────────────────────────────
    existingContainer: {
      paddingHorizontal: scaleSize(16),
      paddingTop: scaleSize(16),
      maxHeight: '85%',
    },
    existingScrollView: {
      flexShrink: 1,
    },
    existingScrollContent: {
      paddingBottom: scaleSize(24),
    },
    existingCloseBtn: {
      alignSelf: 'flex-end',
      marginBottom: scaleSize(8),
    },
    existingTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: scaleSize(8),
    },
    episodeBalanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(6),
      marginBottom: scaleSize(16),
    },
    episodeLabel: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: colors.text.primary,
    },
    episodeValue: {
      fontSize: scaleFontSize(14),
      fontWeight: '600',
      color: colors.text.primary,
    },

    // Unlock Rest of Episodes banner
    unlockBanner: {
      borderRadius: scaleSize(12),
      borderWidth: 1,
      borderColor: '#FFCC2980',
      marginBottom: scaleSize(24),
      overflow: 'hidden',
    },
    unlockGradient: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingHorizontal: scaleSize(14),
      paddingVertical: scaleSize(12),
      gap: scaleSize(10),
    },
    unlockLeft: {
      flexDirection: 'column',
      gap: scaleSize(3),
      flex: 1,
    },
    unlockTitleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scaleSize(10),
    },
    unlockTextBlock: {
      gap: scaleSize(3),
      flexShrink: 1,
    },
    unlockTitle: {
      fontSize: scaleFontSize(15),
      fontWeight: '600',
      color: colors.text.primary,
      lineHeight: scaleFontSize(20),
      flexShrink: 1,
    },
    unlockBonus: {
      fontSize: scaleFontSize(13),
      fontWeight: '400',
      color: colors.text.muted,
      lineHeight: scaleFontSize(16),
    },
    unlockRight: {
      alignItems: 'flex-end',
      gap: scaleSize(2),
      minWidth: scaleSize(90),
    },
    unlockPrice: {
      fontSize: scaleFontSize(15),
      fontWeight: '600',
      color: colors.text.primary,
      lineHeight: scaleFontSize(20),
      textAlign: 'right',
    },
    unlockOriginalPrice: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: colors.text.muted,
      lineHeight: scaleFontSize(16),
      textDecorationLine: 'line-through',
      textAlign: 'right',
    },

    // Limited Time badge on subscription cards
    limitedTimeBadge: {
      position: 'absolute',
      top: scaleSize(-12),
      right: scaleSize(12),
      backgroundColor: colors.brand.primary,
      borderRadius: scaleSize(10),
      paddingHorizontal: scaleSize(10),
      height: scaleSize(24),
      alignItems: 'center',
      justifyContent: 'center',
    },
    limitedTimeBadgeText: {
      fontSize: scaleFontSize(12),
      fontWeight: '400',
      color: '#FFFFFF',
      lineHeight: scaleFontSize(14),
    },
    sectionLabel: {
      color: colors.text.primary,
      marginBottom: scaleSize(12),
    },

    // Coin grid (2-column)
    coinGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: scaleSize(10),
      marginBottom: scaleSize(16),
    },
    coinBoxWrapper: {
      width: '48%',
      height: scaleSize(70),
    },
    coinBox: {
      borderRadius: scaleSize(10),
      paddingHorizontal: scaleSize(14),
      flex: 1,
      justifyContent: 'center',
    },
    coinBoxRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(5),
    },
    coinBoxAmount: {
      fontSize: scaleFontSize(16),
      fontWeight: '700',
      color: '#FFFFFF',
    },
    coinBoxBonus: {
      fontSize: scaleFontSize(11),
      color: '#B0B0B0',
    },
    coinBoxPrice: {
      marginTop: scaleSize(3),
      fontSize: scaleFontSize(13),
      color: '#FFFFFF',
    },

    // Active subscription banner
    activeSubBanner: {
      borderRadius: scaleSize(12),
      borderWidth: 1,
      borderColor: '#4CAF50',
      padding: scaleSize(16),
      alignItems: 'center',
      marginBottom: scaleSize(16),
    },
    activeSubText: {
      fontSize: scaleFontSize(16),
      fontWeight: '700',
      color: '#4CAF50',
    },
    activeSubExpiry: {
      fontSize: scaleFontSize(12),
      color: '#81C784',
      marginTop: scaleSize(4),
    },

    // Subscription plan cards
    subCard: {
      borderRadius: scaleSize(12),
      borderWidth: 1.5,
      borderColor: '#BE973A',
      padding: scaleSize(16),
      minHeight: scaleSize(100),
      justifyContent: 'center',
    },
    subCardActive: {
      borderColor: '#4CAF50',
    },
    subCardContent: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    subCardTitle: {
      fontSize: scaleFontSize(15),
      fontWeight: '700',
      color: '#FBD785',
    },
    subCardDesc: {
      fontSize: scaleFontSize(12),
      marginVertical: scaleSize(3),
    },
    subCardAuto: {
      fontSize: scaleFontSize(11),
    },
    subCardPrice: {
      fontSize: scaleFontSize(15),
      fontWeight: '700',
      flexShrink: 0,
      marginTop: scaleSize(10),
    },
    subCardOriginalPrice: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      color: colors.text.muted,
      textDecorationLine: 'line-through' as const,
      textAlign: 'right',
      marginTop: scaleSize(2),
    },
  });

export default BuyCoinsModal;
