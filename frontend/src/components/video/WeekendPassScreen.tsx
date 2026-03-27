import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import BackButton from '@components/StyledBackButton';
import { useTheme } from '@/contexts/ThemeContext';
import { ThemeColors } from '@/theme/colors';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useWeekendOffer } from '@/hooks/useWeekendOffer';
import { PurchaseService, CoinPackage } from '@/services/PurchaseService';
import { verifyWeekendPassPurchase } from '@/api/payment';
import { useUserBalance } from '@/contexts/UserBalanceContext';
import { scaleFontSize, scaleSize } from '@/utils/responsiveUtils';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CrownIcon = require('@assets/weekendOffer/Crown Icon.svg').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const GoldenCrown = require('@assets/weekendOffer/Golden Crown.svg').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ClockIcon = require('@assets/weekendOffer/clock.svg').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const FilmIcon = require('@assets/weekendOffer/Film Icon.svg').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const CoinIcon = require('@assets/weekendOffer/Outline Coin Icon.svg').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdFreeIcon = require('@assets/weekendOffer/Ad free icon.svg').default;

const pad = (n: number) => String(n).padStart(2, '0');

/** Calculate seconds until end of the offer's availability end day (23:59:59 local time).
 *  @param endDay 0=Mon..6=Sun (Python weekday). Defaults to 6 (Sunday). */
const getSecondsUntilEndDay = (endDay: number = 6): number => {
  const now = new Date();
  // JS getDay(): 0=Sun..6=Sat → convert to Python weekday: 0=Mon..6=Sun
  const jsDay = now.getDay();
  const currentDay = jsDay === 0 ? 6 : jsDay - 1;
  let daysUntilEnd = endDay - currentDay;
  if (daysUntilEnd < 0) daysUntilEnd += 7;
  const endDate = new Date(now);
  endDate.setDate(now.getDate() + daysUntilEnd);
  endDate.setHours(23, 59, 59, 0);
  return Math.max(0, Math.floor((endDate.getTime() - now.getTime()) / 1000));
};

/** Calculate seconds from an ISO expiry string */
const getSecondsFromExpiry = (expiresAt: string): number => {
  const expiry = new Date(expiresAt).getTime();
  return Math.max(0, Math.floor((expiry - Date.now()) / 1000));
};

const getCurrencySymbol = (currency: string): string => {
  switch (currency) {
    case 'INR':
      return '\u20B9';
    case 'USD':
      return '$';
    default:
      return currency;
  }
};

const WeekendPassScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const { offer, eligible, alreadyPurchased, loading, activePass } = useWeekendOffer();
  const { refreshBalance } = useUserBalance();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [secondsLeft, setSecondsLeft] = useState(0);
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  // Initialize timer from active pass expiry or calculate end from offer's availability_end_day
  useEffect(() => {
    if (activePass?.expires_at) {
      setSecondsLeft(getSecondsFromExpiry(activePass.expires_at));
    } else {
      setSecondsLeft(getSecondsUntilEndDay(offer?.availability_end_day ?? 6));
    }
  }, [activePass, offer]);

  // Countdown tick
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft > 0]);

  const hours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;

  const handleActivate = useCallback(async () => {
    if (!offer || purchasing) return;
    setPurchaseError(null);

    // Build CoinPackage-compatible object for PurchaseService
    const weekendPackage: CoinPackage = {
      id: offer.id,
      coins: 0,
      bonus_coins: offer.bonus_coins,
      price: offer.price,
      currency: offer.currency,
      platform_store_id: offer.platform_store_id,
    };

    const result = await PurchaseService.purchaseCoinPackage(weekendPackage, {
      onLoading: setPurchasing,
      onError: (error) => {
        setPurchaseError(error);
        // Don't show alert for cancellation
        if (!error.includes('cancelled')) {
          Alert.alert(t('weekend_pass.purchase_error'), error);
        }
      },
      onSuccess: async () => {
        // Refresh coin balance if bonus coins were credited
        if (offer.bonus_coins > 0) {
          try {
            await refreshBalance();
          } catch {
            // Balance refresh is best-effort
          }
        }
        Alert.alert(t('weekend_pass.success_message'));
        navigation.goBack();
      },
    });

    // If PurchaseService succeeded but we want to also verify as weekend pass
    // (webhook handles the actual pass activation, verify is idempotent)
    if (result.success) {
      try {
        await verifyWeekendPassPurchase({
          platform_store_id: offer.platform_store_id,
          store_transaction_id: '', // Already handled by PurchaseService verify
          platform: Platform.OS,
        });
      } catch {
        // Verify is best-effort — webhook will handle it
      }
    }
  }, [offer, purchasing, navigation, t, refreshBalance]);

  const onBack = () => navigation.goBack();

  // Currency and price display from API data
  const currencySymbol = offer ? getCurrencySymbol(offer.currency) : '\u20B9';
  const displayPrice = offer ? `${currencySymbol}${parseFloat(offer.price).toFixed(0)}` : '';
  const displayOriginalPrice = offer
    ? `${currencySymbol}${parseFloat(offer.original_price).toFixed(0)}`
    : '';
  const displayDiscount =
    offer && offer.discount_percentage > 0 ? `${offer.discount_percentage}% OFF` : '';
  const displayBonusCoins = offer ? offer.bonus_coins : 0;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.brand.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background.primary}
      />

      {/* Back button */}
      <View style={styles.backButton}>
        <BackButton onPress={onBack} label={t('weekend_pass.back')} color={colors.text.primary} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero icon — remote URL from backend, local SVG fallback */}
        <View style={styles.crownContainer}>
          {offer?.icon_url ? (
            <Image source={{ uri: offer.icon_url }} style={styles.heroIcon} />
          ) : (
            <CrownIcon width={scaleSize(75)} height={scaleSize(75)} />
          )}
        </View>

        {/* Hero title — backend values with i18n fallback */}
        <Text style={styles.titleWhite}>{offer?.title_line1 || t('weekend_pass.title_line1')}</Text>
        {(() => {
          const line2 = offer?.title_line2 || t('weekend_pass.title_line2');
          return (
            <MaskedView maskElement={<Text style={styles.titleGold}>{line2}</Text>}>
              <LinearGradient
                colors={[colors.premium.gradientStart, colors.premium.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <Text style={[styles.titleGold, { opacity: 0 }]}>{line2}</Text>
              </LinearGradient>
            </MaskedView>
          );
        })()}

        {/* Subtitle */}
        <Text style={styles.subtitle}>
          {displayBonusCoins > 0
            ? t('weekend_pass.subtitle_with_bonus', {
                defaultValue: `Get ${displayBonusCoins} bonus coins with unlimited access`,
                bonusCoins: displayBonusCoins,
              })
            : offer?.description ||
              t('weekend_pass.subtitle_no_bonus', {
                defaultValue: 'Unlimited access all weekend',
              })}
        </Text>

        {/* Countdown timer card */}
        <View style={styles.timerCard}>
          <View style={styles.timerLabelRow}>
            <ClockIcon width={scaleSize(18)} height={scaleSize(18)} color={colors.text.primary} />
            <Text style={styles.timerLabelText}> {t('weekend_pass.offer_expires')}</Text>
          </View>
          <View style={styles.timerRow}>
            <View style={styles.timerUnit}>
              <Text style={styles.timerNumber}>{pad(hours)}</Text>
              <Text style={styles.timerUnitLabel}>{t('weekend_pass.hrs')}</Text>
            </View>
            <Text style={styles.timerColon}>:</Text>
            <View style={styles.timerUnit}>
              <Text style={styles.timerNumber}>{pad(minutes)}</Text>
              <Text style={styles.timerUnitLabel}>{t('weekend_pass.min')}</Text>
            </View>
            <Text style={styles.timerColon}>:</Text>
            <View style={styles.timerUnit}>
              <Text style={styles.timerNumber}>{pad(seconds)}</Text>
              <Text style={styles.timerUnitLabel}>{t('weekend_pass.sec')}</Text>
            </View>
          </View>
        </View>

        {/* Weekend Pass card — always dark red gradient, colors stay white */}
        <View style={styles.cardWrapper}>
          <LinearGradient
            colors={['rgba(49, 6, 15, 0.5)', 'rgba(178, 23, 54, 0.5)']}
            start={{ x: 0.006, y: 0.578 }}
            end={{ x: 0.994, y: 0.422 }}
            style={styles.passCardGradient}
          >
            <View style={styles.passCardContent}>
              {/* Card title row */}
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTitle}>{offer?.name ?? t('weekend_pass.card_title')}</Text>
                <GoldenCrown width={scaleSize(32)} height={scaleSize(32)} />
              </View>

              {/* Price — from API */}
              <Text style={styles.price}>{displayPrice}</Text>

              {/* Description */}
              {offer?.description || t('weekend_pass.card_desc') ? (
                <Text style={styles.cardDesc}>
                  {offer?.description || t('weekend_pass.card_desc')}
                </Text>
              ) : null}

              {/* Validity */}
              <Text style={styles.validity}>
                {t('weekend_pass.validity_label')}{' '}
                <Text style={styles.validityDays}>
                  {offer
                    ? `${t(`weekend_pass.day_${offer.availability_start_day}`)} – ${t(`weekend_pass.day_${offer.availability_end_day}`)}`
                    : t('weekend_pass.validity_days')}
                </Text>
              </Text>

              {/* Discount row — from API */}
              {displayDiscount ? (
                <View style={styles.discountRow}>
                  <Text style={styles.strikePrice}>{displayOriginalPrice}</Text>
                  <View style={styles.discountBadge}>
                    <Text style={styles.discountText}>{displayDiscount}</Text>
                  </View>
                </View>
              ) : null}

              {/* Feature list — driven by offer flags */}
              <View style={styles.featureList}>
                {offer?.unlimited_access && (
                  <FeatureRow
                    styles={styles}
                    icon={<FilmIcon width={scaleSize(22)} height={scaleSize(22)} />}
                    label={t('weekend_pass.feature_series')}
                  />
                )}
                {displayBonusCoins > 0 && (
                  <FeatureRow
                    styles={styles}
                    icon={<CoinIcon width={scaleSize(22)} height={scaleSize(22)} />}
                    label={
                      <Text style={styles.featureLabel}>
                        {t('weekend_pass.feature_coins_prefix')}
                        <Text style={styles.bonusHighlight}>
                          {displayBonusCoins} {t('weekend_pass.feature_coins_bonus')}
                        </Text>
                        {t('weekend_pass.feature_coins_suffix')}
                      </Text>
                    }
                  />
                )}
                {offer?.ad_free && (
                  <FeatureRow
                    styles={styles}
                    icon={<AdFreeIcon width={scaleSize(22)} height={scaleSize(22)} />}
                    label={t('weekend_pass.feature_adfree')}
                  />
                )}
              </View>

              {/* Popular dramas tag */}
              <Text style={styles.popularDramas}>
                <Text style={styles.popularHighlight}>{t('weekend_pass.popular_dramas')}</Text>
                <Text style={styles.popularSuffix}>{t('weekend_pass.popular_suffix')}</Text>
              </Text>
            </View>
          </LinearGradient>
        </View>

        {/* Bottom spacing for sticky button */}
        <View style={{ height: scaleSize(100) }} />
      </ScrollView>

      {/* Sticky CTA */}
      <View style={styles.bottomSection}>
        {purchaseError && <Text style={styles.errorText}>{purchaseError}</Text>}
        <TouchableOpacity
          style={[styles.ctaButton, (purchasing || alreadyPurchased) && styles.ctaButtonDisabled]}
          onPress={handleActivate}
          activeOpacity={0.85}
          disabled={purchasing || alreadyPurchased || !eligible}
        >
          {purchasing ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.ctaText}>
              {alreadyPurchased
                ? t('weekend_pass.already_active', 'Already Active')
                : displayPrice
                  ? t('weekend_pass.cta_with_price', {
                      defaultValue: `Activate for ${displayPrice}`,
                      price: displayPrice,
                    })
                  : t('weekend_pass.cta')}
            </Text>
          )}
        </TouchableOpacity>
        <Text style={styles.disclaimer}>
          {t('weekend_pass.disclaimer', {
            endDay: offer
              ? t(`weekend_pass.day_${offer.availability_end_day}`)
              : t('weekend_pass.day_6'),
          })}
        </Text>
      </View>
    </SafeAreaView>
  );
};

interface FeatureRowProps {
  styles: ReturnType<typeof createStyles>;
  icon: React.ReactNode;
  label: React.ReactNode | string;
}

const FeatureRow: React.FC<FeatureRowProps> = ({ styles, icon, label }) => (
  <View style={styles.featureRow}>
    <View style={styles.featureIconBox}>{icon}</View>
    {typeof label === 'string' ? <Text style={styles.featureLabel}>{label}</Text> : label}
  </View>
);

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },

    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Back button
    backButton: {
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(12),
    },

    // Scroll
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: scaleSize(20),
      alignItems: 'center',
      paddingTop: scaleSize(8),
    },

    // Crown
    crownContainer: {
      marginBottom: scaleSize(16),
    },
    heroIcon: {
      width: scaleSize(75),
      height: scaleSize(75),
    },

    // Hero text
    titleWhite: {
      color: colors.text.primary,
      fontSize: scaleFontSize(24),
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: scaleFontSize(30),
      marginBottom: scaleSize(8),
    },
    titleGold: {
      color: colors.premium.gradientStart,
      fontSize: scaleFontSize(24),
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: scaleFontSize(30),
      marginBottom: scaleSize(12),
    },
    subtitle: {
      color: colors.text.secondary,
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: scaleFontSize(22),
      marginBottom: scaleSize(20),
    },
    subtitleBold: {
      color: colors.text.primary,
      fontFamily: 'Roboto_400Regular',
    },

    // Timer card
    timerCard: {
      width: '100%',
      backgroundColor: isDark ? '#171111' : colors.background.card,
      borderRadius: scaleSize(12),
      padding: scaleSize(24),
      alignItems: 'center',
      marginBottom: scaleSize(20),
      borderWidth: 0.3,
      borderColor: colors.brand.primary,
      gap: scaleSize(24),
    },
    timerLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    timerLabelText: {
      color: colors.text.primary,
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_400Regular',
      lineHeight: scaleFontSize(22),
    },
    timerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(16),
    },
    timerUnit: {
      alignItems: 'center',
      minWidth: scaleSize(56),
    },
    timerNumber: {
      color: colors.text.primary,
      fontSize: scaleFontSize(36),
      fontFamily: 'Roboto_700Bold',
      lineHeight: scaleFontSize(44),
    },
    timerUnitLabel: {
      color: colors.text.muted,
      fontSize: scaleFontSize(11),
      fontFamily: 'Roboto_400Regular',
      letterSpacing: 1.2,
      marginTop: scaleSize(2),
    },
    timerColon: {
      color: colors.text.primary,
      fontSize: scaleFontSize(30),
      fontFamily: 'Roboto_700Bold',
      marginBottom: scaleSize(12),
    },

    // Weekend pass card — always dark red, text stays white
    cardWrapper: {
      width: '100%',
      borderRadius: scaleSize(8),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      shadowColor: '#FF3B6A',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.4,
      shadowRadius: scaleSize(20),
      elevation: 12,
      overflow: 'hidden',
      backgroundColor: '#1A0508',
      marginBottom: scaleSize(50),
    },
    passCardGradient: {},
    passCardContent: {
      padding: scaleSize(24),
      gap: scaleSize(16),
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(4),
    },
    cardTitle: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(20),
      fontFamily: 'Roboto_600SemiBold',
      lineHeight: scaleFontSize(26),
    },

    // Price
    price: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(41),
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: scaleFontSize(50),
    },

    // Description
    cardDesc: {
      color: '#CCCCCC',
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: scaleFontSize(22),
    },

    // Validity
    validity: {
      color: '#CCCCCC',
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: scaleFontSize(22),
    },
    validityDays: {
      color: '#D4185C',
      fontFamily: 'Roboto_600SemiBold',
    },

    // Discount
    discountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scaleSize(10),
    },
    strikePrice: {
      color: '#888888',
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_400Regular',
      lineHeight: scaleFontSize(22),
      textDecorationLine: 'line-through',
    },
    discountBadge: {
      backgroundColor: '#C4163A',
      borderRadius: scaleSize(10),
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(8),
    },
    discountText: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(13),
      fontFamily: 'Roboto_700Bold',
      letterSpacing: 0.5,
    },

    // Features
    featureList: {
      gap: scaleSize(12),
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(16),
    },
    featureIconBox: {
      width: scaleSize(40),
      height: scaleSize(40),
      borderRadius: scaleSize(8),
      backgroundColor: colors.brand.gradientMid,
      alignItems: 'center',
      justifyContent: 'center',
    },
    featureLabel: {
      color: '#CCCCCC',
      fontSize: scaleFontSize(14),
      fontFamily: 'Roboto_400Regular',
      lineHeight: scaleFontSize(20),
      flex: 1,
    },
    bonusHighlight: {
      color: '#D4185C',
      fontFamily: 'Roboto_600SemiBold',
    },

    // Popular dramas
    popularDramas: {
      textAlign: 'center',
      marginTop: scaleSize(4),
    },
    popularHighlight: {
      color: '#D4185C',
      fontSize: scaleFontSize(13),
      fontFamily: 'Roboto_600SemiBold',
      lineHeight: scaleFontSize(18),
    },
    popularSuffix: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(13),
      fontFamily: 'Roboto_400Regular',
      lineHeight: scaleFontSize(18),
    },

    // Bottom CTA
    bottomSection: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: colors.background.primary,
      paddingHorizontal: scaleSize(20),
      paddingTop: scaleSize(12),
      paddingBottom: scaleSize(28),
      borderTopWidth: 1,
      borderTopColor: colors.border.primary,
    },
    ctaButton: {
      backgroundColor: colors.brand.primary,
      borderRadius: scaleSize(37),
      height: scaleSize(59),
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(16),
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: scaleSize(10),
    },
    ctaButtonDisabled: {
      opacity: 0.6,
    },
    ctaText: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto_700Bold',
      letterSpacing: 0.3,
    },
    errorText: {
      color: colors.brand.primary,
      fontSize: scaleFontSize(13),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      marginBottom: scaleSize(8),
    },
    disclaimer: {
      color: colors.text.muted,
      fontSize: scaleFontSize(14),
      fontFamily: 'Roboto_700Bold',
      lineHeight: scaleFontSize(20),
      textAlign: 'center',
    },
  });

export default WeekendPassScreen;
