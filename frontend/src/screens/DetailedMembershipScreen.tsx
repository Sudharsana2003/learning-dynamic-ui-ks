import React, { useMemo, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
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

type DetailedMembershipScreenNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'DetailedMembershipScreen'
>;
type DetailedMembershipScreenRouteProp = RouteProp<RootStackParamList, 'DetailedMembershipScreen'>;

const DetailedMembershipScreen = () => {
  const navigation = useNavigation<DetailedMembershipScreenNavigationProp>();
  const route = useRoute<DetailedMembershipScreenRouteProp>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isLoading, setIsLoading] = useState(false);

  const BENEFITS = [
    { icon: VideoIcon, label: t('coins.benefits.unlimited_viewing') },
    { icon: HDIcon, label: t('coins.benefits.hd_quality') },
    { icon: ADIcon, label: t('coins.benefits.ad_free') },
    { icon: AudioIcon, label: t('coins.benefits.priority_support') },
    { icon: CloudDownloadIcon, label: t('coins.benefits.download') },
  ];

  const tips = (t('coins.tips.items', { returnObjects: true }) || []) as string[];

  const plan = route.params.plan;
  const subscriptionPlan = plan.subscriptionPlan; // Original API plan for purchase

  // Handle subscription purchase
  const handlePurchase = useCallback(async () => {
    if (!subscriptionPlan) {
      Alert.alert(
        t('common.error'),
        t('coins.plan_not_available', { defaultValue: 'Subscription plan not available' })
      );
      return;
    }

    setIsLoading(true);
    try {
      await SubscriptionService.purchaseSubscription(subscriptionPlan, {
        onSuccess: (subscription) => {
          Alert.alert(
            t('common.success'),
            t('coins.subscription_success', {
              defaultValue: `You're now subscribed to ${subscription.plan_name}!`,
              plan: subscription.plan_name,
            }),
            [
              {
                text: t('common.ok'),
                onPress: () => navigation.goBack(),
              },
            ]
          );
        },
        onError: (error) => {
          if (!error.includes('cancelled')) {
            Alert.alert(t('common.error'), error);
          }
        },
        onLoading: setIsLoading,
      });
    } catch (error) {
      console.error('Purchase error:', error);
      Alert.alert(
        t('common.error'),
        t('coins.purchase_failed', { defaultValue: 'Purchase failed. Please try again.' })
      );
    } finally {
      setIsLoading(false);
    }
  }, [subscriptionPlan, navigation, t]);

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
        {/* MEMBERSHIP CARD */}
        <LinearGradient
          colors={['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.15 }}
          locations={[0, 1]}
          style={styles.membershipCard}
        >
          <View style={styles.cardContent}>
            <View style={styles.cardLeft}>
              <GlobalText style={styles.cardTitle}>{plan.title}</GlobalText>
              <GlobalText style={[styles.cardDesc, { color: colors.text.primary }]}>
                {plan.desc}
              </GlobalText>
              <GlobalText style={[styles.cardAutoRenew, { color: colors.text.primary }]}>
                {plan.autoRenew}
              </GlobalText>
            </View>
            <View style={styles.cardRight}>
              <GlobalText style={[styles.cardPrice, { color: colors.text.primary }]}>
                {plan.price}
              </GlobalText>
            </View>
          </View>
        </LinearGradient>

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
            {tips.map((tip, index) => (
              <GlobalText key={index} style={[styles.tipText, { color: colors.text.muted }]}>
                {index + 1}. {tip}
              </GlobalText>
            ))}
          </View>
        </View>

        {/* JOIN NOW BUTTON */}
        <TouchableOpacity
          style={styles.joinButton}
          activeOpacity={0.8}
          onPress={handlePurchase}
          disabled={isLoading}
        >
          <LinearGradient
            colors={isLoading ? ['#B0B0B0', '#909090'] : ['#F9D684', '#FBF1BF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            locations={[0.5395, 1]}
            style={styles.joinButtonGradient}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color="#000000" />
            ) : (
              <GlobalText style={styles.joinButtonText}>
                {t('coins.membership.join_now')}
              </GlobalText>
            )}
          </LinearGradient>
        </TouchableOpacity>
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
    membershipCard: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: '#BE973A',
      padding: 16,
      marginBottom: 24,
    },
    cardContent: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    cardLeft: {
      flex: 1,
    },
    cardRight: {
      alignItems: 'flex-end',
      alignSelf: 'center',
    },
    cardTitle: {
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      color: '#FBD785',
      marginBottom: 4,
    },
    cardDesc: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
      marginBottom: 4,
    },
    cardAutoRenew: {
      fontSize: scaleFontSize(12),
      fontWeight: '400',
    },
    cardPrice: {
      fontSize: scaleFontSize(16),
      fontWeight: '400',
    },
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
    joinButton: {
      marginTop: 8,
      marginBottom: 20,
    },
    joinButtonGradient: {
      paddingVertical: 16,
      borderRadius: 25,
      alignItems: 'center',
      justifyContent: 'center',
    },
    joinButtonText: {
      fontSize: scaleFontSize(20),
      fontWeight: '600',
      color: '#000000',
    },
  });

export default DetailedMembershipScreen;
