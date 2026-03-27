import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Text,
  ImageBackground,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import GlobalText from '../components/common/GlobalText';
import BackIcon from '../components/common/BackIcon';
import CoinsIcon from '../assets/festivalOffer/Coins.svg';
import UnlimitedViewingIcon from '../assets/festivalOffer/Unmilited Viewing Icon.svg';
import DownloadIcon from '../assets/festivalOffer/Download Icon.svg';
import HDIcon from '../assets/festivalOffer/HD Icon.svg';
import StarIcon from '../assets/festivalOffer/Star Icon.svg';
import InfoIcon from '../assets/festivalOffer/Info Icon.svg';
import { PurchaseService, CoinPackage } from '../services/PurchaseService';
import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

interface FestivalPackage extends CoinPackage {
  original_price?: string;
  discount_percentage?: number;
}

type FeatureKey = 'unlimited' | 'download' | 'hd' | 'star';

const FeatureIcon = ({ icon }: { icon: FeatureKey }) => {
  const size = scaleSize(16);
  switch (icon) {
    case 'unlimited':
      return <UnlimitedViewingIcon width={size} height={size} />;
    case 'download':
      return <DownloadIcon width={size} height={size} />;
    case 'hd':
      return <HDIcon width={size} height={size} />;
    case 'star':
      return <StarIcon width={size} height={size} />;
  }
};

const currencySymbol = (currency: string) => (currency === 'INR' ? '₹' : '$');

// TODO: Replace with API fetch once backend fields are live
const PACKAGES: FestivalPackage[] = [
  {
    id: 1,
    coins: 1000,
    bonus_coins: 300,
    price: '1499',
    original_price: '4999',
    discount_percentage: 70,
    currency: 'INR',
    platform_store_id: 'com.kadhaishorts.coins.10000',
  },
  {
    id: 2,
    coins: 800,
    bonus_coins: 200,
    price: '1199',
    original_price: '2999',
    discount_percentage: 60,
    currency: 'INR',
    platform_store_id: 'com.kadhaishorts.coins.8000',
  },
  {
    id: 3,
    coins: 500,
    bonus_coins: 100,
    price: '799',
    original_price: '1999',
    discount_percentage: 60,
    currency: 'INR',
    platform_store_id: 'com.kadhaishorts.coins.5000',
  },
];

const FestivalOfferScreen: React.FC = () => {
  const navigation = useNavigation();
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const cStyles = useMemo(() => createCardStyles(colors), [colors]);

  const terms = useMemo(
    () => [
      t('festival_offer_screen.term_1'),
      t('festival_offer_screen.term_2'),
      t('festival_offer_screen.term_3'),
      t('festival_offer_screen.term_4'),
      t('festival_offer_screen.term_5'),
      t('festival_offer_screen.term_6'),
    ],
    [t]
  );

  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  const handlePurchase = useCallback(
    async (pkg: FestivalPackage) => {
      setPurchaseError(null);
      await PurchaseService.purchaseCoinPackage(pkg, {
        onLoading: setPurchasing,
        onError: setPurchaseError,
        onSuccess: () => {
          setPurchaseError(null);
          navigation.goBack();
        },
      });
    },
    [navigation]
  );

  return (
    <View style={styles.root}>
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />

      {/* Hero image — full width, fixed at top */}
      <ImageBackground
        source={require('../assets/festivalOffer/christmasImage.png')}
        style={styles.heroBg}
        resizeMode="cover"
      >
        {/* Hero always uses a dark gradient for text readability regardless of theme */}
        <LinearGradient
          colors={['rgba(0,0,0,0.15)', 'rgba(0,0,0,0.72)']}
          style={StyleSheet.absoluteFillObject}
          pointerEvents="none"
        />
        {/* Safe area for back button */}
        <SafeAreaView>
          <Pressable style={styles.backBtn} onPress={() => navigation.goBack()}>
            <BackIcon size={scaleSize(18)} color="#FFFFFF" />
            <GlobalText style={styles.backBtnText}>{t('festival_offer_screen.back')}</GlobalText>
          </Pressable>
        </SafeAreaView>
        {/* Push content to bottom */}
        <View style={{ flex: 1 }} />
        <View style={styles.heroContent}>
          <GlobalText style={styles.heroTitle}>{t('festival_offer_screen.hero_title')}</GlobalText>
          <GlobalText style={styles.heroSubtitle}>
            {t('festival_offer_screen.hero_subtitle')}
          </GlobalText>
          <View style={styles.pillContainer}>
            <View style={styles.pillItem}>
              <View style={[styles.dot, { backgroundColor: '#34C759' }]} />
              <GlobalText style={styles.pillText}>
                {t('festival_offer_screen.auto_refill')}
              </GlobalText>
            </View>
            <View style={styles.pillItem}>
              <View style={[styles.dot, { backgroundColor: '#8E8E93' }]} />
              <GlobalText style={styles.pillText}>
                {t('festival_offer_screen.cancel_anytime')}
              </GlobalText>
            </View>
          </View>
        </View>
      </ImageBackground>

      {/* Scrollable coin packages */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Section header */}
        <View style={styles.header}>
          <GlobalText style={styles.title}>{t('festival_offer_screen.choose_plan')}</GlobalText>
          <GlobalText style={styles.subtitle}>
            {t('festival_offer_screen.plan_subtitle')}
          </GlobalText>
        </View>

        {PACKAGES.map((pkg) => (
          <PackageCard
            key={pkg.id}
            pkg={pkg}
            purchasing={purchasing}
            onPurchase={handlePurchase}
            cardStyles={cStyles}
          />
        ))}

        {purchaseError ? <GlobalText style={styles.errorText}>{purchaseError}</GlobalText> : null}

        {/* Terms & Conditions */}
        <View style={styles.termsSection}>
          <View style={styles.termsHeader}>
            <InfoIcon width={scaleSize(20)} height={scaleSize(20)} />
            <GlobalText style={styles.termsTitle}>
              {' '}
              {t('festival_offer_screen.terms_title')}
            </GlobalText>
          </View>
          {terms.map((term, i) => (
            <View key={i} style={styles.termRow}>
              <GlobalText style={styles.termBullet}>•</GlobalText>
              <GlobalText style={styles.termText}>{term}</GlobalText>
            </View>
          ))}
          <GlobalText style={styles.supportEmail}>support@kadhaishorts.com</GlobalText>
        </View>
      </ScrollView>
    </View>
  );
};

// ─── Package Card ─────────────────────────────────────────────────────────────

interface PackageCardProps {
  pkg: FestivalPackage;
  purchasing: boolean;
  onPurchase: (pkg: FestivalPackage) => void;
  cardStyles: ReturnType<typeof createCardStyles>;
}

const PackageCard: React.FC<PackageCardProps> = ({ pkg, purchasing, onPurchase, cardStyles }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const sym = currencySymbol(pkg.currency);
  const hasDiscount = !!pkg.original_price && !!pkg.discount_percentage;

  const features: { icon: FeatureKey; label: string }[] = [
    { icon: 'unlimited', label: t('festival_offer_screen.feature_unlimited') },
    { icon: 'download', label: t('festival_offer_screen.feature_download') },
    { icon: 'hd', label: t('festival_offer_screen.feature_hd') },
    { icon: 'star', label: t('festival_offer_screen.feature_daily_points') },
  ];

  return (
    <View style={cardStyles.shadow}>
      <LinearGradient
        colors={['#1A0A0F', '#5A1525']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={cardStyles.card}
      >
        {hasDiscount && (
          <LinearGradient
            colors={[
              colors.brand.gradientStart,
              colors.brand.gradientMid,
              colors.brand.gradientEnd,
            ]}
            locations={[0, 0.3, 1]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={cardStyles.discountBadge}
          >
            <GlobalText style={cardStyles.discountText}>
              {t('festival_offer_screen.percent_off', { percentage: pkg.discount_percentage })}
            </GlobalText>
          </LinearGradient>
        )}

        <View style={cardStyles.priceRow}>
          {pkg.original_price ? (
            <Text style={cardStyles.originalPrice}>
              {sym}
              {pkg.original_price}
            </Text>
          ) : null}
          <GlobalText style={cardStyles.discountedPrice}>
            {sym}
            {pkg.price}
          </GlobalText>
        </View>

        <View style={cardStyles.coinRow}>
          <CoinsIcon width={scaleSize(40)} height={scaleSize(40)} />
          <GlobalText style={cardStyles.coinAmount}>
            {t('festival_offer_screen.coins', { count: pkg.coins })}
          </GlobalText>
          {pkg.bonus_coins && pkg.bonus_coins > 0 ? (
            <View style={cardStyles.bonusBadge}>
              <GlobalText style={cardStyles.bonusText}>
                {t('festival_offer_screen.bonus', { count: pkg.bonus_coins })}
              </GlobalText>
            </View>
          ) : null}
        </View>

        <View style={cardStyles.featuresGrid}>
          {features.map((feature) => (
            <View key={feature.icon} style={cardStyles.featureItem}>
              <FeatureIcon icon={feature.icon} />
              <GlobalText style={cardStyles.featureLabel}>{feature.label}</GlobalText>
            </View>
          ))}
        </View>

        <Pressable
          onPress={() => onPurchase(pkg)}
          disabled={purchasing}
          style={({ pressed }) => [cardStyles.btnWrapper, pressed && { opacity: 0.85 }]}
        >
          <View style={cardStyles.btn}>
            <GlobalText style={cardStyles.btnText}>
              {purchasing
                ? t('festival_offer_screen.processing')
                : t('festival_offer_screen.select_package')}
            </GlobalText>
          </View>
        </Pressable>
      </LinearGradient>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

// Card design is intentionally dark/crimson regardless of theme (festival branding).
// Only originalPrice text gets a theme-aware muted color.
const createCardStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    shadow: {
      borderRadius: scaleSize(8),
      marginBottom: getResponsiveSpacing(16),
      backgroundColor: '#1A0A0F',
      shadowColor: '#FF3B6A',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.4,
      shadowRadius: scaleSize(20),
      elevation: 12,
    },
    card: {
      borderRadius: scaleSize(8),
      borderWidth: 0.5,
      borderColor: colors.brand.primary,
      padding: getResponsiveSpacing(24),
      gap: getResponsiveSpacing(24),
    },
    discountBadge: {
      position: 'absolute',
      top: 0,
      right: 0,
      height: scaleSize(28),
      paddingHorizontal: getResponsiveSpacing(16),
      borderBottomLeftRadius: scaleSize(16),
      borderTopRightRadius: scaleSize(8),
      justifyContent: 'center',
      alignItems: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 6,
      elevation: 4,
    },
    discountText: {
      fontSize: scaleFontSize(13),
      fontWeight: '700',
      color: '#FFFFFF',
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: getResponsiveSpacing(8),
    },
    originalPrice: {
      fontSize: scaleFontSize(16),
      lineHeight: scaleFontSize(16),
      color: colors.text.muted,
      textDecorationLine: 'line-through',
      textDecorationColor: colors.text.muted,
    },
    discountedPrice: {
      fontSize: scaleFontSize(24),
      lineHeight: scaleFontSize(24),
      fontWeight: '700',
      color: '#FFFFFF',
    },
    coinRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: getResponsiveSpacing(16),
      paddingRight: scaleSize(71),
    },
    coinAmount: {
      fontSize: scaleFontSize(24),
      lineHeight: scaleFontSize(24),
      fontWeight: '700',
      color: '#FFFFFF',
      flexGrow: 1,
    },
    bonusBadge: {
      backgroundColor: colors.brand.gradientMid,
      borderRadius: scaleSize(16),
      paddingHorizontal: getResponsiveSpacing(16),
      paddingVertical: getResponsiveSpacing(8),
    },
    bonusText: {
      fontSize: scaleFontSize(13),
      color: '#FFFFFF',
      fontWeight: '600',
    },
    featuresGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      rowGap: getResponsiveSpacing(16),
    },
    featureItem: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '47%',
      gap: getResponsiveSpacing(8),
    },
    featureLabel: {
      fontSize: scaleFontSize(14),
      lineHeight: scaleFontSize(14),
      color: '#FFFFFF',
      flexShrink: 1,
    },
    btnWrapper: {
      borderRadius: scaleSize(37),
    },
    btn: {
      backgroundColor: colors.brand.primary,
      borderRadius: scaleSize(37),
      paddingVertical: getResponsiveSpacing(8),
      paddingHorizontal: getResponsiveSpacing(16),
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnText: {
      fontSize: scaleFontSize(15),
      fontWeight: '700',
      color: '#FFFFFF',
    },
  });

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    heroBg: {
      width: '100%',
      height: scaleSize(280),
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: getResponsiveSpacing(4),
      paddingHorizontal: getResponsiveSpacing(16),
      paddingVertical: getResponsiveSpacing(12),
    },
    backBtnText: {
      fontSize: scaleFontSize(14),
      fontWeight: '500',
      color: '#FFFFFF',
    },
    heroContent: {
      alignItems: 'center',
      paddingHorizontal: getResponsiveSpacing(20),
      paddingBottom: getResponsiveSpacing(24),
      gap: getResponsiveSpacing(12),
    },
    heroTitle: {
      fontSize: scaleFontSize(35),
      fontWeight: '700',
      color: '#FFFFFF',
      textAlign: 'center',
      textShadowColor: 'rgba(0,0,0,0.6)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 6,
    },
    heroSubtitle: {
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      color: '#FFFFFF',
      textAlign: 'center',
      textShadowColor: 'rgba(0,0,0,0.5)',
      textShadowOffset: { width: 0, height: 1 },
      textShadowRadius: 4,
    },
    pillContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: isDark ? '#FFFFFF26' : 'rgba(0,0,0,0.35)',
      borderRadius: scaleSize(100),
      height: scaleSize(42),
      paddingHorizontal: getResponsiveSpacing(16),
      gap: getResponsiveSpacing(8),
      borderWidth: 1,
      borderColor: isDark ? '#FFFFFF40' : 'rgba(255,255,255,0.4)',
    },
    pillItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: getResponsiveSpacing(8),
    },
    dot: {
      width: scaleSize(8),
      height: scaleSize(8),
      borderRadius: scaleSize(4),
    },
    pillText: {
      fontSize: scaleFontSize(13),
      fontWeight: '500',
      color: '#FFFFFF',
    },
    scroll: {
      flex: 1,
      backgroundColor: colors.background.primary,
      borderTopLeftRadius: scaleSize(20),
      borderTopRightRadius: scaleSize(20),
      marginTop: -scaleSize(20),
    },
    scrollContent: {
      paddingHorizontal: getResponsiveSpacing(16),
      paddingBottom: getResponsiveSpacing(32),
    },
    header: {
      alignItems: 'center',
      paddingTop: getResponsiveSpacing(41),
      paddingBottom: getResponsiveSpacing(20),
      gap: getResponsiveSpacing(8),
    },
    title: {
      fontSize: scaleFontSize(24),
      fontWeight: '700',
      color: colors.text.primary,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: scaleFontSize(16),
      color: colors.text.secondary,
      textAlign: 'center',
    },
    errorText: {
      color: colors.status.error,
      fontSize: scaleFontSize(13),
      textAlign: 'center',
      marginBottom: getResponsiveSpacing(12),
    },
    termsSection: {
      backgroundColor: colors.background.card,
      borderRadius: scaleSize(16),
      padding: getResponsiveSpacing(24),
      gap: getResponsiveSpacing(24),
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 15,
      elevation: 4,
    },
    termsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: getResponsiveSpacing(8),
    },
    termsTitle: {
      fontSize: scaleFontSize(18),
      fontWeight: '700',
      color: colors.text.primary,
    },
    termRow: {
      flexDirection: 'row',
      gap: getResponsiveSpacing(8),
    },
    termBullet: {
      fontSize: scaleFontSize(13),
      color: colors.brand.primary,
      marginTop: scaleSize(1),
    },
    termText: {
      flex: 1,
      fontSize: scaleFontSize(13),
      color: colors.text.secondary,
      lineHeight: scaleFontSize(18),
    },
    supportEmail: {
      fontSize: scaleFontSize(13),
      color: colors.brand.primary,
      textAlign: 'center',
      borderTopWidth: 1,
      borderTopColor: colors.border.primary,
      paddingTop: getResponsiveSpacing(16),
    },
  });

export default FestivalOfferScreen;
