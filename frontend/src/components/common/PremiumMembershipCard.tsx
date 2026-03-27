import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import GlobalText from './GlobalText';
import { typography } from '../../theme/typography';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { SubscriptionStatus } from '../../types/payment';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
import KSLogo from '../../assets/KS_logo.svg';

interface PremiumMembershipCardProps {
  status: SubscriptionStatus;
  onManagePress: () => void;
}

const formatDate = (dateString: string | null): string => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const PremiumMembershipCard: React.FC<PremiumMembershipCardProps> = ({ status, onManagePress }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const memberSince = formatDate(status.started_at ?? null);
  const validUntil = formatDate(status.expires_at ?? null);
  const planName =
    status.plan_name ??
    t('premium_membership_card.header_sub', { defaultValue: 'Premium Membership' });

  return (
    <View style={styles.card}>
      {/* ── GOLD HEADER SECTION ── */}
      <View style={[styles.header, { backgroundColor: colors.premium.gradientStart }]}>
        <View style={styles.headerLeft}>
          <View style={[styles.logoBox, { backgroundColor: 'rgba(0,0,0,0.15)' }]}>
            <KSLogo width={scaleSize(26)} height={scaleSize(26)} />
          </View>
          <View>
            <GlobalText style={styles.headerTitle}>
              {t('membership.header_title', { defaultValue: 'Kadhai Shorts' })}
            </GlobalText>
            <GlobalText style={styles.headerSub}>
              {t('premium_membership_card.header_sub', { defaultValue: 'Premium Membership' })}
            </GlobalText>
          </View>
        </View>
        <TouchableOpacity
          onPress={onManagePress}
          activeOpacity={0.7}
          style={[styles.premiumChip, { backgroundColor: 'rgba(0,0,0,0.2)' }]}
        >
          <GlobalText style={styles.premiumChipText}>
            {t('premium_membership_card.manage_button', { defaultValue: '✦ MANAGE →' })}
          </GlobalText>
        </TouchableOpacity>
      </View>

      {/* ── GRADIENT BODY SECTION ── */}
      <LinearGradient
        colors={['rgba(251, 215, 133, 0.2)', 'rgba(34, 25, 5, 0.2)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.15 }}
        locations={[0, 1]}
        style={styles.body}
      >
        {/* Plan name */}
        <MaskedView maskElement={<GlobalText style={styles.planNameMask}>{planName}</GlobalText>}>
          <LinearGradient
            colors={[colors.premium.gradientStart, colors.premium.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.planNameFill}
          />
        </MaskedView>

        {/* Divider */}
        <LinearGradient
          colors={['transparent', colors.premium.accent, 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.divider}
        />

        {/* Stats row */}
        <View style={styles.statsRow}>
          <View style={styles.statBlock}>
            <GlobalText style={styles.statLabel}>
              {t('premium_membership_card.member_since', { defaultValue: 'Member Since' })}
            </GlobalText>
            <GlobalText style={styles.statValue}>{memberSince}</GlobalText>
          </View>

          <LinearGradient
            colors={[colors.premium.gradientStart, colors.premium.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.daysPill}
          >
            <GlobalText style={[styles.daysNum, { color: colors.premium.text }]}>
              {status.days_remaining}
            </GlobalText>
            <GlobalText style={[styles.daysLabel, { color: colors.premium.textSecondary }]}>
              {t('premium_membership_card.days_left', { defaultValue: 'days left' })}
            </GlobalText>
          </LinearGradient>

          <View style={[styles.statBlock, styles.statBlockRight]}>
            <GlobalText style={styles.statLabel}>
              {t('premium_membership_card.valid_until', { defaultValue: 'Valid Until' })}
            </GlobalText>
            <GlobalText style={styles.statValue}>{validUntil}</GlobalText>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: scaleSize(14),
    overflow: 'hidden',
    backgroundColor: '#221905',
    borderWidth: 1,
    borderColor: '#BE973A',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(12),
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(10),
  },
  logoBox: {
    width: scaleSize(40),
    height: scaleSize(40),
    borderRadius: scaleSize(10),
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: scaleFontSize(13),
    fontWeight: '700',
    color: '#673B21',
  },
  headerSub: {
    fontSize: scaleFontSize(10),
    color: '#6A3F12',
    fontWeight: '500',
  },
  premiumChip: {
    borderRadius: scaleSize(10),
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(5),
  },
  premiumChipText: {
    fontSize: scaleFontSize(10),
    fontWeight: '700',
    color: '#673B21',
    letterSpacing: 0.4,
  },

  /* Body */
  body: {
    paddingHorizontal: scaleSize(14),
    paddingTop: scaleSize(12),
    paddingBottom: scaleSize(14),
    gap: scaleSize(12),
  },
  planNameMask: {
    ...typography.bodyText,
    fontSize: scaleFontSize(18),
    fontWeight: '800',
    color: '#000',
  },
  planNameFill: {
    height: scaleFontSize(26),
  },
  divider: {
    height: 1,
  },

  /* Stats */
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statBlock: {
    flex: 1,
    gap: scaleSize(4),
  },
  statBlockRight: {
    alignItems: 'flex-end',
  },
  statLabel: {
    fontSize: scaleFontSize(11),
    fontWeight: '500',
    color: 'rgba(255,255,255,0.65)',
  },
  statValue: {
    fontSize: scaleFontSize(13),
    fontWeight: '700',
    color: '#FFFFFF',
  },
  daysPill: {
    borderRadius: scaleSize(20),
    paddingHorizontal: scaleSize(14),
    paddingVertical: scaleSize(8),
    alignItems: 'center',
  },
  daysNum: {
    fontSize: scaleFontSize(18),
    fontWeight: '800',
    lineHeight: scaleFontSize(20),
  },
  daysLabel: {
    fontSize: scaleFontSize(9),
    fontWeight: '600',
  },
});

export default PremiumMembershipCard;
