import React, { use, useEffect, useState } from 'react';
import { View, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import GlobalText from './GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import CoinIcon from '../../assets/homeScreen/SingleCoin.svg';
import SecurePaymentBg from '../../assets/profilePage/SecurePaymentCardBg.svg';
import BuyCoinsError from '../../assets/profilePage/Buycoinserror.svg';
import { PurchaseService, CoinPackage } from '../../services/PurchaseService';
import { typography } from '../../theme/typography';
import { useCommerceAnalytics } from '../../hooks/useAnalytics';
import AnalyticsService from '../../services/AnalyticsService';
import { useTranslation } from 'react-i18next';
import { trackEvent } from '../../services/posthog';
import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';
import { profileCacheService } from '../../services/cache';
import { useCacheScope } from '../../hooks/useCacheScope';
import { useUserBalance } from '../../contexts/UserBalanceContext';

interface CoinPurchaseComponentProps {
  fetchCallback: () => void;
  onPurchaseSuccess?: (coinAmount: number, price: string, currency: string) => void;
  onLoadingChange?: (loading: boolean) => void;
  onErrorChange?: (hasError: boolean) => void;
}

const CoinPurchaseComponent: React.FC<CoinPurchaseComponentProps> = ({
  fetchCallback,
  onPurchaseSuccess,
  onLoadingChange,
  onErrorChange,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const scope = useCacheScope();
  const { coinSystemEnabled } = useUserBalance();
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [LottieView, setLottieView] = useState<any>(null);

  // Don't render if coin system is disabled
  if (!coinSystemEnabled) {
    return null;
  }

  // Initialize commerce analytics
  const { logPurchaseStart, logPurchaseComplete, logPurchaseFailed } = useCommerceAnalytics();

  useEffect(() => {
    if (fetchLoading && !LottieView) {
      import('lottie-react-native')
        .then((module) => {
          setLottieView(() => module.default);
        })
        .catch((err) => console.log('Failed to load lottie:', err));
    }
  }, [fetchLoading, LottieView]);

  const fetchCoinPackages = async () => {
    try {
      setFetchLoading(true);
      onLoadingChange?.(true);
      setFetchError(null);
      onErrorChange?.(false);

      // Use cache service with 6-hour TTL
      const result = await profileCacheService.fetchCoinPackages(scope);
      setCoinPackages(result.data || []);

      // Track that user viewed the coin purchase options
      await trackEvent('coin_packages_viewed', {
        packages_count: result.data?.length || 0,
        packages_available: (result.data || []).map((pkg: CoinPackage) => ({
          package_id: pkg.id,
          coins: pkg.coins,
          price: pkg.price,
          bonus_coins: pkg.bonus_coins || 0,
        })),
        from_cache: result.fromCache,
        cache_state: result.state,
        not_modified: result.notModified || false,
        platform: Platform.OS,
      });
    } catch (error) {
      console.error('Failed to fetch coin packages:', error);
      setFetchError(t('coin_purchase_component.load_error'));
      onErrorChange?.(true);
    } finally {
      setFetchLoading(false);
      onLoadingChange?.(false);
    }
  };
  useEffect(() => {
    fetchCoinPackages();
  }, []);

  const handlePurchase = async (pkg: CoinPackage) => {
    setError(null);
    onErrorChange?.(false);

    await trackEvent('coin_purchase_initiated', {
      package_id: pkg.id,
      coins: pkg.coins,
      bonus_coins: pkg.bonus_coins || 0,
      total_coins: pkg.coins + (pkg.bonus_coins || 0),
      price: pkg.price,
      currency: pkg.currency,
      price_per_coin: (parseFloat(pkg.price) / (pkg.coins + (pkg.bonus_coins || 0))).toFixed(4),
      platform: Platform.OS,
    });

    // Track purchase start (existing analytics)
    logPurchaseStart(pkg.id.toString(), pkg.coins, pkg.price);

    // Track additional purchase metadata
    AnalyticsService.logEvent('coin_purchase_initiated', {
      package_id: pkg.id,
      coin_amount: pkg.coins,
      price: pkg.price,
      currency: pkg.currency,
      description: pkg.description,
      platform_store_id: pkg.platform_store_id,
      initiated_timestamp: new Date().toISOString(),
    });

    const result = await PurchaseService.purchaseCoinPackage(pkg, {
      onLoading: (loading: boolean) => {
        setLoading(loading);
        onLoadingChange?.(loading);
      },
      onError: async (error) => {
        setError(error);
        onErrorChange?.(true);

        // Track PostHog: Purchase failed
        await trackEvent('coin_purchase_failed', {
          package_id: pkg.id,
          coins: pkg.coins,
          price: pkg.price,
          currency: pkg.currency,
          error_message: error || 'Unknown error',
          error_category: error?.includes('cancelled')
            ? 'user_cancelled'
            : error?.includes('billing')
              ? 'billing_error'
              : error?.includes('network')
                ? 'network_error'
                : 'unknown',
          platform: Platform.OS,
        });

        // Track purchase failure (existing analytics)
        logPurchaseFailed(pkg.id.toString(), error || 'Unknown error');

        AnalyticsService.logEvent('coin_purchase_failed', {
          package_id: pkg.id,
          coin_amount: pkg.coins,
          price: pkg.price,
          currency: pkg.currency,
          error_reason: error || 'Unknown error',
          failure_timestamp: new Date().toISOString(),
        });
      },
      onSuccess: async (totalCoins, price, currency) => {
        setError(null);
        onErrorChange?.(false);

        // Track PostHog: Purchase successful - critical for revenue tracking
        await trackEvent('coin_purchase_completed', {
          package_id: pkg.id,
          coins_purchased: pkg.coins,
          bonus_coins: pkg.bonus_coins || 0,
          total_coins_received: pkg.coins + (pkg.bonus_coins || 0),
          price: pkg.price,
          currency: pkg.currency,
          revenue_amount: pkg.price, // Critical: actual revenue
          new_balance: totalCoins,
          platform: Platform.OS,
        });

        // Track successful purchase (existing analytics)
        logPurchaseComplete(pkg.id.toString(), pkg.coins, pkg.price, 'in_app_purchase');

        AnalyticsService.logEvent('coin_purchase_completed', {
          package_id: pkg.id,
          coin_amount: pkg.coins,
          price: pkg.price,
          currency: currency,
          total_coins_after: totalCoins,
          completion_timestamp: new Date().toISOString(),
        });

        // Trigger external success callback if provided
        if (onPurchaseSuccess) {
          onPurchaseSuccess(totalCoins, price, currency);
        }

        // Refresh coin balance
        fetchCallback();
      },
    });
  };
  return (
    <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
      {fetchError ? (
        <View style={styles.errorContainer}>
          <BuyCoinsError width={scaleSize(100)} height={scaleSize(100)} style={styles.errorIcon} />
          <GlobalText
            style={[typography.bodyText, styles.errorText, { color: colors.text.primary }]}
          >
            Loading Failed Please. Try again in a moment
          </GlobalText>
        </View>
      ) : fetchLoading ? (
        <View style={styles.loadingContainer}>
          {LottieView && (
            <LottieView
              source={require('../../assets/animations/coin_loading.json')}
              autoPlay
              loop
              style={styles.lottieAnimation}
            />
          )}
          <GlobalText style={[styles.loadingText, { color: colors.text.primary }]}>
            Loading packages...
          </GlobalText>
        </View>
      ) : null}

      {error && (
        <View style={styles.errorContainer}>
          <GlobalText
            style={[typography.bodyText, styles.errorTextRed, { color: colors.status.error }]}
          >
            Payment failed. Please try again.
          </GlobalText>
        </View>
      )}

      {loading && (
        <View style={styles.errorContainer}>
          <GlobalText
            style={[typography.bodyText, styles.errorText, { color: colors.text.primary }]}
          >
            Loading...
          </GlobalText>
        </View>
      )}

      {!fetchLoading && coinPackages.length > 0 ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          {coinPackages.map((pkg) => (
            <Pressable key={pkg.id} onPress={() => handlePurchase(pkg)} disabled={loading}>
              <LinearGradient
                colors={['#FFE99E', '#FED974']}
                style={[styles.packageItem, { borderColor: colors.text.muted }]}
              >
                <View style={styles.coinIcon}>
                  <CoinIcon width={scaleSize(40)} height={scaleSize(40)} />
                </View>

                <View style={styles.packageContent}>
                  <View style={styles.packageHeader}>
                    <GlobalText style={[typography.bodyText, styles.coinAmount]}>
                      {pkg.coins} {t('coin_purchase_component.coins')}
                    </GlobalText>
                    <GlobalText style={[typography.bodyText, styles.price]}>
                      {pkg.currency === 'INR' ? '₹' : '$'}
                      {pkg.price}
                    </GlobalText>
                  </View>

                  <View style={styles.packageDetails}>
                    {pkg.bonus_coins && pkg.bonus_coins > 0 ? (
                      <GlobalText style={[typography.bodyText, styles.bonusText]}>
                        + {pkg.bonus_coins} {t('coin_purchase_component.bonus_coins')}
                      </GlobalText>
                    ) : null}
                    <GlobalText style={[typography.bodyText, styles.pricePerCoin]}>
                      {pkg.currency === 'INR' ? '₹' : '$'}
                      {(parseFloat(pkg.price) / (pkg.coins + (pkg.bonus_coins || 0))).toFixed(2)}/
                      {t('coin_purchase_component.per_coin')}
                    </GlobalText>
                  </View>
                </View>
              </LinearGradient>
            </Pressable>
          ))}

          {/* Secure Payment Section */}
          <View style={styles.securePaymentContainer}>
            <View style={styles.securePaymentBg}>
              <SecurePaymentBg width="100%" height="100%" preserveAspectRatio="none" />
            </View>
            <View style={styles.securePaymentTextOverlay}>
              <GlobalText style={styles.securePaymentTitle}>
                {t('coin_purchase_component.secure_payment')}
              </GlobalText>
              <GlobalText style={styles.securePaymentDescription}>
                {t('coin_purchase_component.secure_payment_description')}
              </GlobalText>
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    height: '100%',
    width: '100%',
  },
  loadingContainer: {
    padding: getResponsiveSpacing(20),
    alignItems: 'center',
  },
  lottieAnimation: {
    width: scaleSize(100),
    height: scaleSize(100),
    marginBottom: getResponsiveSpacing(10),
  },
  loadingText: {
    ...typography.bodyText,
    textAlign: 'center',
    fontSize: scaleFontSize(16),
    fontWeight: '500',
  },
  errorContainer: {
    padding: getResponsiveSpacing(20),
    marginBottom: getResponsiveSpacing(10),
    alignItems: 'center',
  },
  errorIcon: {
    marginBottom: getResponsiveSpacing(10),
  },
  errorText: {
    textAlign: 'center',
    fontSize: scaleFontSize(14),
  },
  errorTextRed: {
    textAlign: 'center',
    fontSize: scaleFontSize(14),
  },

  packageItem: {
    width: '100%',
    borderRadius: scaleSize(10),
    borderWidth: 1,
    padding: getResponsiveSpacing(14),
    flexDirection: 'row',
    marginBottom: getResponsiveSpacing(12),
  },
  coinIcon: {
    marginRight: getResponsiveSpacing(8),
    justifyContent: 'center',
    alignItems: 'center',
  },
  packageContent: {
    flex: 1,
  },
  packageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: getResponsiveSpacing(5),
  },
  coinAmount: {
    color: '#5D3208',
    fontSize: scaleFontSize(16),
  },
  price: {
    color: '#5D3208',
    fontSize: scaleFontSize(16),
  },
  packageDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: getResponsiveSpacing(4),
  },
  bonusText: {
    color: '#8B4513',
    fontSize: scaleFontSize(14),
    flex: 0,
  },
  pricePerCoin: {
    color: '#5D3208',
    fontSize: scaleFontSize(14),
  },
  securePaymentContainer: {
    overflow: 'hidden',
    marginBottom: getResponsiveSpacing(16),
    position: 'relative',
    minHeight: scaleSize(150),
    borderRadius: scaleSize(10),
  },
  securePaymentBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  securePaymentTextOverlay: {
    justifyContent: 'center',
    paddingHorizontal: getResponsiveSpacing(20),
    paddingVertical: getResponsiveSpacing(16),
  },
  securePaymentTitle: {
    fontSize: scaleFontSize(18),
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: getResponsiveSpacing(8),
  },
  securePaymentDescription: {
    fontSize: scaleFontSize(14),
    fontWeight: '600',
    color: '#B4B4B4',
    lineHeight: scaleFontSize(20),
  },
});

export default CoinPurchaseComponent;
