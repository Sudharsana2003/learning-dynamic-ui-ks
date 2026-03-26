import React from 'react';
import { View, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import { useTheme } from '../../contexts/ThemeContext';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';

interface EpisodeUnlockSheetProps {
  visible: boolean;
  onClose: () => void;
  showTitle: string;
  genre: string;
  episodeNumber: number;
  totalEpisodes: number;
  description: string;
  ticketBalance: number;
  freeEpisodeCount: number;
  episodePrice: number;
  seriesPrice: number;
  seriesOriginalPrice: number;
  seriesDiscountPercent: number;
  onUnlockEpisode: () => void;
  onUnlockSeries: () => void;
  onReferFriends: () => void;
  purchaseLoading?: boolean;
}

const EpisodeUnlockSheet: React.FC<EpisodeUnlockSheetProps> = ({
  visible,
  onClose,
  showTitle,
  genre,
  episodeNumber,
  totalEpisodes,
  description,
  ticketBalance,
  freeEpisodeCount,
  episodePrice,
  seriesPrice,
  seriesOriginalPrice,
  seriesDiscountPercent,
  onUnlockEpisode,
  onUnlockSeries,
  onReferFriends,
  purchaseLoading = false,
}) => {
  const { colors } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      maxHeightPercentage={85}
      backgroundColor={colors.background.primary}
      noModal
    >
      <View style={styles.content}>
        {/* Header row: show title + ticket badge */}
        <View style={styles.headerRow}>
          <View style={styles.titleBlock}>
            <GlobalText style={[styles.showTitle, { color: colors.text.primary }]}>
              {showTitle.toUpperCase()}
            </GlobalText>
            <GlobalText style={[styles.episodeMeta, { color: colors.text.secondary }]}>
              {`Ep ${episodeNumber} of ${totalEpisodes} · ${genre}`}
            </GlobalText>
          </View>

          <Pressable
            onPress={onReferFriends}
            style={[
              styles.ticketBadge,
              { backgroundColor: colors.brand.primary + '22', borderColor: colors.brand.primary },
            ]}
          >
            <Ionicons name="ticket-outline" size={scaleSize(14)} color={colors.brand.primary} />
            <GlobalText style={[styles.ticketText, { color: colors.brand.primary }]}>
              {`${ticketBalance} ticket${ticketBalance !== 1 ? 's' : ''}`}
            </GlobalText>
          </Pressable>
        </View>

        {/* Description */}
        <GlobalText style={[styles.description, { color: colors.text.secondary }]}>
          {description}
        </GlobalText>

        {/* Separator */}
        <View style={[styles.separator, { backgroundColor: colors.border.primary }]} />

        {/* Pricing intro */}
        <GlobalText style={[styles.pricingIntro, { color: colors.text.muted }]}>
          {`First ${freeEpisodeCount} episodes free · ₹${episodePrice} per episode after`}
        </GlobalText>

        {/* Unlock this episode card */}
        <Pressable
          onPress={onUnlockEpisode}
          disabled={purchaseLoading}
          style={({ pressed }) => [
            styles.optionCard,
            {
              backgroundColor: colors.background.card,
              opacity: pressed || purchaseLoading ? 0.65 : 1,
            },
          ]}
        >
          <View style={styles.optionLeft}>
            <GlobalText style={[styles.optionTitle, { color: colors.text.primary }]}>
              Unlock this episode
            </GlobalText>
            <GlobalText style={[styles.optionSubtitle, { color: colors.text.muted }]}>
              {`Access Ep ${episodeNumber} instantly`}
            </GlobalText>
          </View>
          <View style={styles.optionRight}>
            {purchaseLoading ? (
              <ActivityIndicator size="small" color={colors.text.primary} />
            ) : (
              <>
                <GlobalText style={[styles.optionPrice, { color: colors.text.primary }]}>
                  {`₹${episodePrice}`}
                </GlobalText>
                <GlobalText style={[styles.optionPriceLabel, { color: colors.text.muted }]}>
                  per episode
                </GlobalText>
              </>
            )}
          </View>
        </Pressable>

        {/* Unlock full series card */}
        <Pressable
          onPress={onUnlockSeries}
          disabled={purchaseLoading}
          style={({ pressed }) => [
            styles.optionCard,
            styles.optionCardHighlighted,
            {
              backgroundColor: colors.background.card,
              borderColor: colors.brand.primary,
              opacity: pressed || purchaseLoading ? 0.65 : 1,
            },
          ]}
        >
          <View style={styles.optionLeft}>
            <View style={styles.seriesTitleRow}>
              <GlobalText style={[styles.optionTitle, { color: colors.text.primary }]}>
                Unlock full series
              </GlobalText>
              <View
                style={[
                  styles.bestValueBadge,
                  {
                    backgroundColor: colors.brand.primary + '33',
                    borderColor: colors.brand.primary + '88',
                  },
                ]}
              >
                <GlobalText style={[styles.bestValueText, { color: colors.brand.primary }]}>
                  Best Value
                </GlobalText>
              </View>
            </View>
            <GlobalText style={[styles.optionSubtitle, { color: colors.text.muted }]}>
              {`All ${totalEpisodes} episodes · ${seriesDiscountPercent}% off`}
            </GlobalText>
          </View>
          <View style={styles.optionRight}>
            {purchaseLoading ? (
              <ActivityIndicator size="small" color={colors.brand.primary} />
            ) : (
              <>
                <GlobalText style={[styles.optionPrice, { color: colors.brand.primary }]}>
                  {`₹${seriesPrice}`}
                </GlobalText>
                <GlobalText style={[styles.strikethrough, { color: colors.text.muted }]}>
                  {`₹${seriesOriginalPrice}`}
                </GlobalText>
              </>
            )}
          </View>
        </Pressable>

        {/* Referral footer */}
        <View style={styles.referralRow}>
          <GlobalText style={[styles.referralText, { color: colors.text.muted }]}>
            Have referral tickets?{' '}
          </GlobalText>
          <Pressable onPress={onReferFriends}>
            <GlobalText style={[styles.referralLink, { color: colors.brand.primary }]}>
              Refer friends to earn free episodes →
            </GlobalText>
          </Pressable>
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: scaleSize(4),
    paddingBottom: scaleSize(8),
    gap: scaleSize(14),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: scaleSize(12),
  },
  titleBlock: {
    flex: 1,
    gap: scaleSize(4),
  },
  showTitle: {
    fontSize: scaleFontSize(17),
    fontFamily: 'Roboto_700Bold',
    fontStyle: 'italic',
    letterSpacing: 0.3,
  },
  episodeMeta: {
    fontSize: scaleFontSize(13),
    fontFamily: 'Roboto_400Regular',
  },
  ticketBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(5),
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(6),
    borderRadius: scaleSize(20),
    borderWidth: 1,
  },
  ticketText: {
    fontSize: scaleFontSize(12),
    fontFamily: 'Roboto_600SemiBold',
  },
  description: {
    fontSize: scaleFontSize(13.5),
    fontFamily: 'Roboto_400Regular',
    lineHeight: scaleFontSize(20),
  },
  separator: {
    height: 1,
    width: '100%',
  },
  pricingIntro: {
    fontSize: scaleFontSize(12.5),
    fontFamily: 'Roboto_400Regular',
    textAlign: 'center',
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(16),
  },
  optionCardHighlighted: {
    borderWidth: 1.5,
  },
  optionLeft: {
    flex: 1,
    gap: scaleSize(4),
  },
  optionRight: {
    alignItems: 'flex-end',
    gap: scaleSize(2),
  },
  seriesTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(8),
    flexWrap: 'wrap',
  },
  optionTitle: {
    fontSize: scaleFontSize(15),
    fontFamily: 'Roboto_700Bold',
  },
  optionSubtitle: {
    fontSize: scaleFontSize(12.5),
    fontFamily: 'Roboto_400Regular',
  },
  optionPrice: {
    fontSize: scaleFontSize(22),
    fontFamily: 'Roboto_700Bold',
  },
  optionPriceLabel: {
    fontSize: scaleFontSize(11),
    fontFamily: 'Roboto_400Regular',
  },
  strikethrough: {
    fontSize: scaleFontSize(12),
    fontFamily: 'Roboto_400Regular',
    textDecorationLine: 'line-through',
  },
  bestValueBadge: {
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(3),
    borderRadius: scaleSize(12),
    borderWidth: 1,
  },
  bestValueText: {
    fontSize: scaleFontSize(11),
    fontFamily: 'Roboto_600SemiBold',
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    paddingTop: scaleSize(2),
    paddingBottom: scaleSize(6),
  },
  referralText: {
    fontSize: scaleFontSize(12.5),
    fontFamily: 'Roboto_400Regular',
  },
  referralLink: {
    fontSize: scaleFontSize(12.5),
    fontFamily: 'Roboto_400Regular',
  },
});

export default EpisodeUnlockSheet;
