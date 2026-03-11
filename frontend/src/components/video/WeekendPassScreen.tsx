import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import BackButton from '@components/StyledBackButton';
import { useTheme } from '@/contexts/ThemeContext';
import { ThemeColors } from '@/theme/colors';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';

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

const INITIAL_SECONDS = 23 * 3600 + 59 * 60 + 59;

const pad = (n: number) => String(n).padStart(2, '0');

const WeekendPassScreen: React.FC = () => {
  const navigation = useNavigation();
  const onBack = () => navigation.goBack();
  const onActivate = () => navigation.goBack();
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = Math.floor(secondsLeft / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;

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
        {/* Crown icon */}
        <View style={styles.crownContainer}>
          <CrownIcon width={75} height={75} />
        </View>

        {/* Hero title */}
        <Text style={styles.titleWhite}>{t('weekend_pass.title_line1')}</Text>
        <MaskedView
          maskElement={<Text style={styles.titleGold}>{t('weekend_pass.title_line2')}</Text>}
        >
          <LinearGradient
            colors={['#F9D684', '#F9E6A9']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <Text style={[styles.titleGold, { opacity: 0 }]}>{t('weekend_pass.title_line2')}</Text>
          </LinearGradient>
        </MaskedView>

        {/* Subtitle */}
        <Text style={styles.subtitle}>
          {t('weekend_pass.subtitle_prefix')}
          <Text style={styles.subtitleBold}>{t('weekend_pass.subtitle_bonus')}</Text>
          {t('weekend_pass.subtitle_suffix')}
        </Text>

        {/* Countdown timer card */}
        <View style={styles.timerCard}>
          <View style={styles.timerLabelRow}>
            <ClockIcon width={18} height={18} color={colors.text.primary} />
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
                <Text style={styles.cardTitle}>{t('weekend_pass.card_title')}</Text>
                <GoldenCrown width={32} height={32} />
              </View>

              {/* Price */}
              <Text style={styles.price}>₹199</Text>

              {/* Description */}
              <Text style={styles.cardDesc}>{t('weekend_pass.card_desc')}</Text>

              {/* Validity */}
              <Text style={styles.validity}>
                {t('weekend_pass.validity_label')}{' '}
                <Text style={styles.validityDays}>{t('weekend_pass.validity_days')}</Text>
              </Text>

              {/* Discount row */}
              <View style={styles.discountRow}>
                <Text style={styles.strikePrice}>₹499</Text>
                <View style={styles.discountBadge}>
                  <Text style={styles.discountText}>{t('weekend_pass.discount')}</Text>
                </View>
              </View>

              {/* Feature list */}
              <View style={styles.featureList}>
                <FeatureRow
                  styles={styles}
                  icon={<FilmIcon width={22} height={22} />}
                  label={t('weekend_pass.feature_series')}
                />
                <FeatureRow
                  styles={styles}
                  icon={<CoinIcon width={22} height={22} />}
                  label={
                    <Text style={styles.featureLabel}>
                      {t('weekend_pass.feature_coins_prefix')}
                      <Text style={styles.bonusHighlight}>
                        {t('weekend_pass.feature_coins_bonus')}
                      </Text>
                      {t('weekend_pass.feature_coins_suffix')}
                    </Text>
                  }
                />
                <FeatureRow
                  styles={styles}
                  icon={<AdFreeIcon width={22} height={22} />}
                  label={t('weekend_pass.feature_adfree')}
                />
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
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Sticky CTA */}
      <View style={styles.bottomSection}>
        <TouchableOpacity style={styles.ctaButton} onPress={onActivate} activeOpacity={0.85}>
          <Text style={styles.ctaText}>{t('weekend_pass.cta')}</Text>
        </TouchableOpacity>
        <Text style={styles.disclaimer}>{t('weekend_pass.disclaimer')}</Text>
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

    // Back button
    backButton: {
      paddingHorizontal: 16,
      paddingVertical: 12,
    },

    // Scroll
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 20,
      alignItems: 'center',
      paddingTop: 8,
    },

    // Crown
    crownContainer: {
      marginBottom: 16,
    },

    // Hero text
    titleWhite: {
      color: colors.text.primary,
      fontSize: 24,
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: 24,
      marginBottom: 8,
    },
    titleGold: {
      color: '#F9D684',
      fontSize: 24,
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: 24,
      marginBottom: 12,
    },
    subtitle: {
      color: colors.text.secondary,
      fontSize: 16,
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: 16,
      marginBottom: 20,
    },
    subtitleBold: {
      color: colors.text.primary,
      fontFamily: 'Roboto_400Regular',
    },

    // Timer card
    timerCard: {
      width: '100%',
      backgroundColor: isDark ? '#171111' : colors.background.card,
      borderRadius: 12,
      padding: 24,
      alignItems: 'center',
      marginBottom: 20,
      borderWidth: 0.3,
      borderColor: '#CF2E4E',
      gap: 24,
    },
    timerLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    timerLabelText: {
      color: colors.text.primary,
      fontSize: 16,
      fontFamily: 'Roboto_400Regular',
      lineHeight: 16,
    },
    timerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    timerUnit: {
      alignItems: 'center',
      minWidth: 56,
    },
    timerNumber: {
      color: colors.text.primary,
      fontSize: 36,
      fontFamily: 'Roboto_700Bold',
      lineHeight: 42,
    },
    timerUnitLabel: {
      color: colors.text.muted,
      fontSize: 11,
      fontFamily: 'Roboto_400Regular',
      letterSpacing: 1.2,
      marginTop: 2,
    },
    timerColon: {
      color: colors.text.primary,
      fontSize: 30,
      fontFamily: 'Roboto_700Bold',
      marginBottom: 12,
    },

    // Weekend pass card — always dark red, text stays white
    cardWrapper: {
      width: '100%',
      borderRadius: 8,
      borderWidth: 1,
      borderColor: '#CF2E4E',
      shadowColor: '#FF3B6A',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.4,
      shadowRadius: 20,
      elevation: 12,
      overflow: 'hidden',
      backgroundColor: '#1A0508',
      marginBottom: 50,
    },
    passCardGradient: {},
    passCardContent: {
      padding: 24,
      gap: 16,
    },
    cardTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    cardTitle: {
      color: '#FFFFFF',
      fontSize: 20,
      fontFamily: 'Roboto_600SemiBold',
      lineHeight: 20,
    },

    // Price
    price: {
      color: '#FFFFFF',
      fontSize: 41,
      fontFamily: 'Roboto_700Bold',
      textAlign: 'center',
      lineHeight: 41,
    },

    // Description
    cardDesc: {
      color: '#CCCCCC',
      fontSize: 16,
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: 16,
    },

    // Validity
    validity: {
      color: '#CCCCCC',
      fontSize: 16,
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
      lineHeight: 16,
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
      gap: 10,
    },
    strikePrice: {
      color: '#888888',
      fontSize: 16,
      fontFamily: 'Roboto_400Regular',
      lineHeight: 16,
      textDecorationLine: 'line-through',
    },
    discountBadge: {
      backgroundColor: '#C4163A',
      borderRadius: 9999,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    discountText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontFamily: 'Roboto_700Bold',
      letterSpacing: 0.5,
    },

    // Features
    featureList: {
      gap: 12,
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    featureIconBox: {
      width: 40,
      height: 40,
      borderRadius: 8,
      backgroundColor: '#CF2E4E26',
      alignItems: 'center',
      justifyContent: 'center',
    },
    featureLabel: {
      color: '#CCCCCC',
      fontSize: 14,
      fontFamily: 'Roboto_400Regular',
      flex: 1,
    },
    bonusHighlight: {
      color: '#D4185C',
      fontFamily: 'Roboto_600SemiBold',
    },

    // Popular dramas
    popularDramas: {
      textAlign: 'center',
      marginTop: 4,
    },
    popularHighlight: {
      color: '#D4185C',
      fontSize: 13,
      fontFamily: 'Roboto_600SemiBold',
    },
    popularSuffix: {
      color: '#FFFFFF',
      fontSize: 13,
      fontFamily: 'Roboto_400Regular',
    },

    // Bottom CTA
    bottomSection: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: colors.background.primary,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 28,
      borderTopWidth: 1,
      borderTopColor: colors.border.primary,
    },
    ctaButton: {
      backgroundColor: '#CF2E4E',
      borderRadius: 37,
      height: 59,
      paddingVertical: 8,
      paddingHorizontal: 16,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    ctaText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontFamily: 'Roboto_700Bold',
      letterSpacing: 0.3,
    },
    disclaimer: {
      color: colors.text.muted,
      fontSize: 14,
      fontFamily: 'Roboto_700Bold',
      lineHeight: 14,
      textAlign: 'center',
    },
  });

export default WeekendPassScreen;
