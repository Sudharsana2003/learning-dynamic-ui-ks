import React, { useMemo, useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  // TouchableOpacity, // TODO: re-enable when cancel membership is implemented
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import GlobalText from '@/components/common/GlobalText';
import BackButton from '@/components/StyledBackButton';
import CancelMembershipPopup from '@/components/CancelMembershipPopup';
import { useTheme } from '@/contexts/ThemeContext';
import { ThemeColors } from '@/theme/colors';
import { RootStackParamList } from '@/types/navigation';
import { scaleFontSize, scaleSize } from '@/utils/responsiveUtils';
import { SubscriptionService } from '@/services/SubscriptionService';
import { SubscriptionStatus } from '@/types/payment';
import KSLogo from '@/assets/KS_logo.svg';
// TODO: re-enable when benefits section is shown
// import VideoIcon from '@/assets/membership/Video.svg';
// import HDIcon from '@/assets/membership/HD.svg';
// import ADIcon from '@/assets/membership/AD.svg';
// import AudioIcon from '@/assets/membership/Audio.svg';
// import CloudDownloadIcon from '@/assets/membership/CloudDownload.svg';

type ManageMembershipNavigationProp = NativeStackNavigationProp<
  RootStackParamList,
  'ManageMembershipScreen'
>;

const formatDate = (dateString: string | null): string => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const ManageMembershipScreen = () => {
  const navigation = useNavigation<ManageMembershipNavigationProp>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showCancelPopup, setShowCancelPopup] = useState(false);

  useEffect(() => {
    (async () => {
      setIsLoading(true);
      try {
        const data = await SubscriptionService.getStatus();
        setStatus(data);
      } catch {
        // silent
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  // const handleCancel = () => setShowCancelPopup(true); // TODO: re-enable when cancel membership is implemented

  const handleGoToStore = () => {
    setShowCancelPopup(false);
    const url =
      Platform.OS === 'ios'
        ? 'itms-apps://apps.apple.com/account/subscriptions'
        : 'https://play.google.com/store/account/subscriptions';
    Linking.openURL(url);
  };

  // const BENEFITS = [ // TODO: re-enable when benefits section is shown
  //   { icon: VideoIcon, label: t('coins.benefits.unlimited_viewing') },
  //   { icon: HDIcon, label: t('coins.benefits.hd_quality') },
  //   { icon: ADIcon, label: t('coins.benefits.ad_free') },
  //   { icon: AudioIcon, label: t('coins.benefits.priority_support') },
  //   { icon: CloudDownloadIcon, label: t('coins.benefits.download') },
  // ];

  const memberSince = formatDate(status?.started_at ?? null);
  const nextPaymentDate = formatDate(status?.expires_at ?? null);
  const planName =
    status?.plan_name ?? t('manage_membership.membership', { defaultValue: 'Membership' });
  const isAutoRenew = status?.auto_renew ?? false;

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerSlot}>
          <BackButton onPress={() => navigation.goBack()} color={colors.text.primary} />
        </View>
        <MaskedView
          style={styles.maskedTitle}
          maskElement={
            <GlobalText style={styles.headerTitleText}>
              {t('manage_membership.title', { defaultValue: 'Manage Membership' })}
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
        <View style={styles.headerSlot} />
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      ) : (
        <>
          {/* SCROLLABLE CONTENT */}
          <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {/* PLAN CARD — bordered box with icon + name + member since */}
            <View style={styles.planCard}>
              <View style={styles.planCardRow}>
                {/* Brand icon in gradient square */}
                <LinearGradient
                  colors={['#BE973A', colors.premium.gradientStart]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.planIconGradient}
                >
                  <KSLogo width={scaleSize(48)} height={scaleSize(48)} />
                </LinearGradient>

                {/* Plan name + member since */}
                <View style={styles.planInfo}>
                  <GlobalText style={styles.planName}>{planName}</GlobalText>
                  <GlobalText style={styles.memberSince}>
                    {t('manage_membership.member_since', { defaultValue: 'Member since' })}{' '}
                    {memberSince}
                  </GlobalText>
                </View>
              </View>
            </View>

            {/* INFO PARAGRAPH */}
            {isAutoRenew && status?.expires_at && (
              <GlobalText style={[styles.infoText, { color: colors.text.primary }]}>
                {t('manage_membership.effect_notice', {
                  defaultValue: `Whichever option you choose, it will take effect on ${nextPaymentDate}. You'll still be able to continue watching dramas before then.`,
                  date: nextPaymentDate,
                })}
              </GlobalText>
            )}

            {/* NEXT PAYMENT — row inside its own box */}
            {status?.expires_at && (
              <View style={styles.nextPaymentBox}>
                <GlobalText style={[styles.nextPaymentLabel, { color: colors.text.primary }]}>
                  {isAutoRenew
                    ? t('manage_membership.next_payment', { defaultValue: 'Next payment' })
                    : t('manage_membership.expires_on', { defaultValue: 'Expires on' })}
                </GlobalText>
                <LinearGradient
                  colors={['#ECBD52', '#FCF3C4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.nextPaymentBadge}
                >
                  <GlobalText style={styles.nextPaymentDate}>
                    {t('manage_membership.on_date', {
                      defaultValue: `On ${nextPaymentDate}`,
                      date: nextPaymentDate,
                    })}
                  </GlobalText>
                </LinearGradient>
              </View>
            )}
            {/* BENEFITS SECTION — temporarily hidden */}
            {/* <View style={styles.benefitsSection}>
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
                      <GlobalText style={styles.benefitsTitle}>
                        {t('coins.benefits.title')}
                      </GlobalText>
                    }
                  >
                    <LinearGradient
                      colors={['#EBBD53', '#FBF2C0']}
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
            </View> */}
          </ScrollView>

          {/* FIXED BOTTOM — Cancel button + warning — temporarily hidden */}
          {/* <View style={styles.bottomSection}>
            <TouchableOpacity
              style={styles.cancelButton}
              activeOpacity={0.7}
              onPress={handleCancel}
            >
              <GlobalText style={styles.cancelButtonText}>
                {t('manage_membership.cancel_membership', { defaultValue: 'Cancel Membership' })}
              </GlobalText>
            </TouchableOpacity>

            <GlobalText style={[styles.cancelWarning, { color: colors.text.muted }]}>
              {t('manage_membership.cancel_warning', {
                defaultValue: `Cancelling your membership means losing membership authority for unlimited access to all series after ${nextPaymentDate}.`,
                date: nextPaymentDate,
              })}
            </GlobalText>
          </View> */}
        </>
      )}
      <CancelMembershipPopup
        isVisible={showCancelPopup}
        onBack={() => setShowCancelPopup(false)}
        onConfirm={handleGoToStore}
      />
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    /* HEADER */
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      height: 60,
    },
    headerSlot: {
      width: 80,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    maskedTitle: {
      height: 30,
      width: 220,
    },
    headerTitleText: {
      fontSize: scaleFontSize(20),
      fontWeight: '700',
      textAlign: 'center',
    },

    /* SCROLL */
    scroll: {
      paddingHorizontal: scaleSize(20),
      paddingTop: scaleSize(8),
      paddingBottom: scaleSize(20),
    },

    /* PLAN CARD */
    planCard: {
      borderRadius: scaleSize(12),
      borderWidth: 1,
      borderColor: '#BE973A',
      backgroundColor: 'rgba(251, 215, 133, 0.08)',
      padding: scaleSize(16),
      marginBottom: scaleSize(20),
    },
    planCardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(14),
    },
    planIconGradient: {
      width: scaleSize(64),
      height: scaleSize(64),
      borderRadius: scaleSize(12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    planInfo: {
      flex: 1,
    },
    planName: {
      fontSize: scaleFontSize(17),
      fontWeight: '700',
      color: '#FBD785',
      marginBottom: scaleSize(4),
    },
    memberSince: {
      fontSize: scaleFontSize(13),
      color: '#AAAAAA',
      fontWeight: '400',
    },

    /* INFO TEXT */
    infoText: {
      fontSize: scaleFontSize(14),
      lineHeight: scaleFontSize(22),
      fontWeight: '400',
      marginBottom: scaleSize(20),
    },

    /* NEXT PAYMENT BOX */
    nextPaymentBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderRadius: scaleSize(10),
      borderWidth: 1,
      borderColor: 'rgba(190, 151, 58, 0.3)',
      backgroundColor: 'rgba(251, 215, 133, 0.06)',
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(14),
    },
    nextPaymentLabel: {
      fontSize: scaleFontSize(14),
      fontWeight: '400',
    },
    nextPaymentBadge: {
      borderRadius: scaleSize(10),
      paddingHorizontal: scaleSize(14),
      paddingVertical: scaleSize(5),
    },
    nextPaymentDate: {
      fontSize: scaleFontSize(13),
      fontWeight: '600',
      color: '#1A1200',
    },

    /* BENEFITS SECTION */
    benefitsSection: {
      marginTop: scaleSize(24),
      marginBottom: scaleSize(24),
    },
    benefitsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: scaleSize(20),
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

    /* FIXED BOTTOM */
    bottomSection: {
      paddingHorizontal: scaleSize(20),
      paddingTop: scaleSize(16),
      paddingBottom: scaleSize(24),
      borderTopWidth: 1,
      borderTopColor: 'rgba(255,255,255,0.08)',
    },
    cancelButton: {
      borderWidth: 1.5,
      borderColor: colors.brand.primary,
      borderRadius: scaleSize(8),
      paddingVertical: scaleSize(14),
      alignItems: 'center',
      marginBottom: scaleSize(12),
    },
    cancelButtonText: {
      fontSize: scaleFontSize(16),
      fontWeight: '600',
      color: colors.brand.primary,
    },
    cancelWarning: {
      fontSize: scaleFontSize(12),
      lineHeight: scaleFontSize(18),
      textAlign: 'center',
      fontWeight: '400',
    },
  });

export default ManageMembershipScreen;
