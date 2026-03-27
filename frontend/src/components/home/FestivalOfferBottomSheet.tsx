import React, { useCallback, useState } from 'react';
import { View, StyleSheet, Pressable, ScrollView, Text, ImageBackground } from 'react-native';
import Modal from 'react-native-modal';
import { LinearGradient } from 'expo-linear-gradient';
import GlobalText from '../common/GlobalText';
import CoinsIcon from '../../assets/festivalOffer/Coins.svg';
import UnlimitedViewingIcon from '../../assets/festivalOffer/Unmilited Viewing Icon.svg';
import DownloadIcon from '../../assets/festivalOffer/Download Icon.svg';
import HDIcon from '../../assets/festivalOffer/HD Icon.svg';
import StarIcon from '../../assets/festivalOffer/Star Icon.svg';
import InfoIcon from '../../assets/festivalOffer/Info Icon.svg';
import BackIcon from '../common/BackIcon';
import { PurchaseService, CoinPackage } from '../../services/PurchaseService';
import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

// Extended type: backend may include festival-specific pricing fields
interface FestivalPackage extends CoinPackage {
  original_price?: string;
  discount_percentage?: number;
}

interface FestivalOfferBottomSheetProps {
  isVisible: boolean;
  onClose: () => void;
  onPurchaseSuccess?: (coinAmount: number, price: string, currency: string) => void;
}

type FeatureKey = 'unlimited' | 'download' | 'hd' | 'star';

const FEATURES: { icon: FeatureKey; label: string }[] = [
  { icon: 'unlimited', label: 'Unlimited viewing' },
  { icon: 'download', label: 'Offline download' },
  { icon: 'hd', label: '1080p quality' },
  { icon: 'star', label: 'Daily points reward' },
];

const TERMS = [
  'Subscription auto-renews unless cancelled 24 hours before the end of the period.',
  'Payment will be charged to your account at confirmation of purchase.',
  'Subscriptions can be managed and auto-renewal can be turned off in Account Settings.',
  'No refunds will be provided for unused portions of subscriptions.',
  'Content availability may vary by region and is subject to change.',
  'Kadhai Shorts reserves the right to modify pricing and plans at any time.',
];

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

const FestivalOfferBottomSheet: React.FC<FestivalOfferBottomSheetProps> = ({
  isVisible,
  onClose,
  onPurchaseSuccess,
}) => {
  const { colors } = useTheme();
  const [purchasing, setPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);

  // TODO: Replace with API fetch once backend fields are live
  const packages: FestivalPackage[] = [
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
      bonus_coins: 2000,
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

  const handlePurchase = useCallback(
    async (pkg: FestivalPackage) => {
      setPurchaseError(null);
      await PurchaseService.purchaseCoinPackage(pkg, {
        onLoading: setPurchasing,
        onError: setPurchaseError,
        onSuccess: (totalCoins, price, currency) => {
          setPurchaseError(null);
          onPurchaseSuccess?.(totalCoins, price, currency);
          onClose();
        },
      });
    },
    [onClose, onPurchaseSuccess]
  );

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.75}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      animationInTiming={300}
      animationOutTiming={300}
      swipeDirection="down"
      propagateSwipe
      style={styles.modal}
      useNativeDriver
      useNativeDriverForBackdrop
      hideModalContentWhileAnimating
      coverScreen
      statusBarTranslucent
    >
      <View style={styles.container}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Hero section with Christmas background */}
          <ImageBackground
            source={require('../../assets/festivalOffer/christmasImage.png')}
            style={styles.heroBg}
            resizeMode="cover"
          >
            {/* Bottom gradient overlay for text legibility */}
            <LinearGradient
              colors={['transparent', 'rgba(14,14,14,0.9)']}
              style={StyleSheet.absoluteFillObject}
              pointerEvents="none"
            />
            {/* Back button — top left */}
            <Pressable style={styles.backBtn} onPress={onClose}>
              <BackIcon size={scaleSize(18)} color="#FFFFFF" />
              <GlobalText style={styles.backBtnText}>Back</GlobalText>
            </Pressable>
            {/* Drag handle — top center */}
            <View style={styles.dragHandleArea}>
              <View style={styles.dragHandle} />
            </View>
            {/* Spacer pushes hero content to bottom */}
            <View style={{ flex: 1 }} />
            {/* Hero text + badge */}
            <View style={styles.heroContent}>
              <GlobalText style={styles.heroTitle}>Christmas Special</GlobalText>
              <GlobalText style={styles.heroSubtitle}>Get Coins at the Best Price!</GlobalText>
              <View style={styles.pillContainer}>
                <View style={styles.pillItem}>
                  <View style={[styles.dot, { backgroundColor: '#34C759' }]} />
                  <GlobalText style={styles.pillText}>Auto refill available</GlobalText>
                </View>
                <View style={styles.pillItem}>
                  <View style={[styles.dot, { backgroundColor: '#8E8E93' }]} />
                  <GlobalText style={styles.pillText}>Cancel anytime</GlobalText>
                </View>
              </View>
            </View>
          </ImageBackground>

          {/* Padded body below hero */}
          <View style={styles.body}>
            {/* Header */}
            <View style={styles.header}>
              <GlobalText style={styles.title}>Choose Your Plan</GlobalText>
              <GlobalText style={styles.subtitle}>
                Gift yourself unlimited entertainment this Christmas
              </GlobalText>
            </View>

            {packages.map((pkg) => (
              <PackageCard
                key={pkg.id}
                pkg={pkg}
                purchasing={purchasing}
                onPurchase={handlePurchase}
              />
            ))}

            {purchaseError ? (
              <GlobalText style={styles.errorText}>{purchaseError}</GlobalText>
            ) : null}

            {/* Terms & Conditions */}
            <View style={styles.termsSection}>
              <View style={styles.termsHeader}>
                <InfoIcon width={scaleSize(20)} height={scaleSize(20)} />
                <GlobalText style={styles.termsTitle}> Terms & Conditions</GlobalText>
              </View>
              {TERMS.map((term, i) => (
                <View key={i} style={styles.termRow}>
                  <GlobalText style={[styles.termBullet, { color: colors.brand.primary }]}>
                    •
                  </GlobalText>
                  <GlobalText style={styles.termText}>{term}</GlobalText>
                </View>
              ))}
              <GlobalText style={[styles.supportEmail, { color: colors.brand.primary }]}>
                support@kadhaishorts.com
              </GlobalText>
            </View>
          </View>
          {/* end body */}
        </ScrollView>
      </View>
    </Modal>
  );
};

// ─── Package Card ─────────────────────────────────────────────────────────────

interface PackageCardProps {
  pkg: FestivalPackage;
  purchasing: boolean;
  onPurchase: (pkg: FestivalPackage) => void;
}

const PackageCard: React.FC<PackageCardProps> = ({ pkg, purchasing, onPurchase }) => {
  const { colors } = useTheme();
  const sym = currencySymbol(pkg.currency);
  const hasDiscount = !!pkg.original_price && !!pkg.discount_percentage;

  return (
    // Outer wrapper carries the pink glow shadow + solid dark base
    // (needed so the semi-transparent gradient doesn't bleed white)
    <View style={cardStyles.shadow}>
      <LinearGradient
        // Solid equivalents of rgba(0,0,0,0.5)→rgba(201,26,61,0.5) on dark base
        // Visual match: very dark left → dark crimson right
        colors={['#1A0A0F', '#5A1525']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[cardStyles.card, { borderColor: colors.brand.primary }]}
      >
        {/* 70% OFF badge — absolute top-right */}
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
            <GlobalText style={cardStyles.discountText}>{pkg.discount_percentage}% OFF</GlobalText>
          </LinearGradient>
        )}

        {/* Price row */}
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

        {/* Coin row */}
        <View style={cardStyles.coinRow}>
          <CoinsIcon width={scaleSize(40)} height={scaleSize(40)} />
          <GlobalText style={cardStyles.coinAmount}>{pkg.coins.toLocaleString()} Coins</GlobalText>
          {pkg.bonus_coins && pkg.bonus_coins > 0 ? (
            <View style={[cardStyles.bonusBadge, { backgroundColor: colors.brand.gradientMid }]}>
              <GlobalText style={cardStyles.bonusText}>
                +{pkg.bonus_coins.toLocaleString()} bonus
              </GlobalText>
            </View>
          ) : null}
        </View>

        {/* Features 2×2 grid */}
        <View style={cardStyles.featuresGrid}>
          {FEATURES.map((feature) => (
            <View key={feature.icon} style={cardStyles.featureItem}>
              <FeatureIcon icon={feature.icon} />
              <GlobalText style={cardStyles.featureLabel}>{feature.label}</GlobalText>
            </View>
          ))}
        </View>

        {/* Select Package button */}
        <Pressable
          onPress={() => onPurchase(pkg)}
          disabled={purchasing}
          style={({ pressed }) => [cardStyles.btnWrapper, pressed && { opacity: 0.85 }]}
        >
          <LinearGradient
            colors={[
              colors.brand.gradientStart,
              colors.brand.gradientMid,
              colors.brand.gradientEnd,
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            locations={[0, 0.3, 1]}
            style={cardStyles.btn}
          >
            <GlobalText style={cardStyles.btnText}>
              {purchasing ? 'Processing…' : 'Select Package'}
            </GlobalText>
          </LinearGradient>
        </Pressable>
      </LinearGradient>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const cardStyles = StyleSheet.create({
  shadow: {
    borderRadius: scaleSize(8),
    marginBottom: getResponsiveSpacing(16),
    // Solid dark base so gradient never bleeds to white
    backgroundColor: '#1A0A0F',
    // Pink glow — iOS
    shadowColor: '#FF3B6A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: scaleSize(20),
    // Android elevation
    elevation: 12,
  },
  card: {
    borderRadius: scaleSize(8),
    borderWidth: 0.5,
    padding: getResponsiveSpacing(24),
    // Inner content gap: 24px as per spec
    gap: getResponsiveSpacing(24),
  },

  // 70% OFF badge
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
    // shadow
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

  // Pricing
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: getResponsiveSpacing(8),
  },
  originalPrice: {
    fontSize: scaleFontSize(16),
    lineHeight: scaleFontSize(16),
    color: '#99A1AF',
    textDecorationLine: 'line-through',
    textDecorationColor: '#99A1AF',
  },
  discountedPrice: {
    fontSize: scaleFontSize(24),
    lineHeight: scaleFontSize(24),
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Coin row — frame: w:313, h:34, gap:16px
  // paddingRight reserves 71px from inner content boundary for badge clearance
  coinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: getResponsiveSpacing(16),
    paddingRight: scaleSize(71),
  },
  // Coin amount text — w:143, h:28, fontSize:24, lineHeight:100%
  coinAmount: {
    fontSize: scaleFontSize(24),
    lineHeight: scaleFontSize(24),
    fontWeight: '700',
    color: '#FFFFFF',
    flexGrow: 1,
  },
  // Bonus badge — w:120, h:34, padding:8/16, radius:16
  bonusBadge: {
    backgroundColor: '#E71F2C40',
    borderRadius: scaleSize(16),
    paddingHorizontal: getResponsiveSpacing(16),
    paddingVertical: getResponsiveSpacing(8),
  },
  bonusText: {
    fontSize: scaleFontSize(13),
    color: '#FFFFFF',
    fontWeight: '600',
  },

  // Features grid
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

  // Button — w:384, h:37, radius:37px (pill), padding:8/16
  btnWrapper: {
    borderRadius: scaleSize(10),
  },
  btn: {
    borderRadius: scaleSize(10),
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

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  container: {
    backgroundColor: '#0E0E0E',
    borderTopLeftRadius: scaleSize(20),
    borderTopRightRadius: scaleSize(20),
    maxHeight: '88%',
  },
  dragHandleArea: {
    alignItems: 'center',
    paddingVertical: getResponsiveSpacing(10),
  },
  dragHandle: {
    width: scaleSize(40),
    height: scaleSize(4),
    borderRadius: scaleSize(2),
    backgroundColor: '#3A3A3A',
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: getResponsiveSpacing(20),
    paddingBottom: getResponsiveSpacing(16),
    gap: getResponsiveSpacing(12),
  },
  headerTextBlock: {
    flex: 1,
  },
  title: {
    fontSize: scaleFontSize(24),
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: getResponsiveSpacing(16),
    textAlign: 'center',
  },
  subtitle: {
    fontSize: scaleFontSize(16),
    color: '#FFFFFF',
    lineHeight: scaleFontSize(16),
    textAlign: 'center',
  },
  scrollView: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingBottom: getResponsiveSpacing(32),
  },

  body: {
    paddingHorizontal: getResponsiveSpacing(16),
  },

  // Hero image section
  heroBg: {
    width: '100%',
    minHeight: scaleSize(240),
    overflow: 'hidden',
    borderTopLeftRadius: scaleSize(20),
    borderTopRightRadius: scaleSize(20),
  },
  backBtn: {
    position: 'absolute',
    top: getResponsiveSpacing(14),
    left: getResponsiveSpacing(16),
    flexDirection: 'row',
    alignItems: 'center',
    gap: getResponsiveSpacing(4),
    zIndex: 2,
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
    zIndex: 1,
  },
  heroTitle: {
    fontSize: scaleFontSize(35),
    fontWeight: '500',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  heroSubtitle: {
    fontSize: scaleFontSize(20),
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    zIndex: 10,
    elevation: 5,
    borderRadius: scaleSize(24),
    height: scaleSize(42),
    paddingHorizontal: getResponsiveSpacing(16),
    gap: getResponsiveSpacing(14),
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
  loader: {
    marginVertical: getResponsiveSpacing(40),
  },
  errorText: {
    color: '#FF6B6B',
    fontSize: scaleFontSize(13),
    textAlign: 'center',
    marginBottom: getResponsiveSpacing(12),
  },

  // Terms
  termsSection: {
    backgroundColor: '#212121',
    borderRadius: scaleSize(16),
    padding: getResponsiveSpacing(24),
    gap: getResponsiveSpacing(24),
    // iOS shadow
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 15,
    // Android shadow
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
    color: '#FFFFFF',
  },
  termRow: {
    flexDirection: 'row',
    gap: getResponsiveSpacing(8),
  },
  termBullet: {
    fontSize: scaleFontSize(13),
    marginTop: scaleSize(1),
  },
  termText: {
    flex: 1,
    fontSize: scaleFontSize(13),
    color: '#FFFFFF',
    lineHeight: scaleFontSize(18),
  },
  supportEmail: {
    fontSize: scaleFontSize(13),
    textAlign: 'center',
    borderTopWidth: 1,
    borderTopColor: '#333333',
    paddingTop: getResponsiveSpacing(16),
  },
});

export default FestivalOfferBottomSheet;
