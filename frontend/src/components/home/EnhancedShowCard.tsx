/**
 * Enhanced Show Card Component
 *
 *
 * Inspired by Continue Watching card design with gradient overlay,
 * play icon, and polished visual treatment for Latest Releases section.
 */

import React from 'react';
import { View, StyleSheet, Image, Pressable, Dimensions } from 'react-native';
import GlobalText from '../common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Show } from '../../types/types';
import { scaleSize } from '../../utils/responsiveUtils';
import ReserveIcon from '@assets/homeScreen/ReserveButton.svg';
import { cardTypography } from '../../theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

type Variant = 'default' | 'comingSoon' | 'wide' | 'enhanced';

type Props = {
  show: Show | null | undefined;
  onPress?: () => void;
  variant?: Variant;
  onReservePress?: () => void;
};

// Match Continue Watching section dimensions exactly
const { width: screenWidth } = Dimensions.get('window');
const ITEM_WIDTH = screenWidth * 0.4;
const ITEM_HEIGHT = ITEM_WIDTH * 1.415;

export const enhancedCardMetrics = () => {
  return {
    W: ITEM_WIDTH,
    H: ITEM_HEIGHT + scaleSize(60), // Extra height for title + genre text
    IMAGE_H: ITEM_HEIGHT,
  };
};

const EnhancedShowCard = React.memo(function EnhancedShowCard({
  show,
  onPress,
  variant = 'enhanced',
  onReservePress,
}: Props) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { W, H, IMAGE_H } = enhancedCardMetrics();

  // Safety check: return null if show data is invalid
  if (!show) {
    return null;
  }

  return (
    <Pressable
      style={[styles.card, { width: W, height: H }]}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const handler = variant === 'comingSoon' ? onReservePress : onPress;
        handler?.();
      }}
    >
      <View style={[styles.imageWrap, { height: IMAGE_H }]}>
        <Image source={{ uri: show?.thumbnail || '' }} style={styles.image} resizeMode="cover" />

        {/* Gradient Overlay - Creates depth and ensures text visibility */}
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.7)']}
          style={styles.gradientOverlay}
        />

        {/* Top-left genre tag */}
        {show.genre?.tag_image && (
          <View style={styles.genreTag}>
            <Image
              source={{ uri: show.genre.tag_image }}
              width={scaleSize(40)}
              height={scaleSize(40)}
              resizeMode="cover"
            />
          </View>
        )}

        {/* Coming Soon Reserve Button */}
        {variant === 'comingSoon' && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onReservePress?.();
            }}
            style={styles.reservePillContainer}
          >
            <LinearGradient colors={['#C2C2C2', '#8C8C8CE5']} style={styles.reservePill}>
              <ReserveIcon width={scaleSize(14)} height={scaleSize(14)} />
              <GlobalText
                style={{
                  fontSize: 12,
                  color: colors.text.primary,
                  marginLeft: scaleSize(6),
                }}
              >
                {show?.is_reserved
                  ? t('home_screen.reserved_alert_title')
                  : t('reserve_drawer.reserve_button')}
              </GlobalText>
            </LinearGradient>
          </Pressable>
        )}

        {/* Episode/season count badge on image (subtle) */}
        {show.episode_count > 0 ? (
          <View style={[styles.episodeBadge, { backgroundColor: colors.background.secondary }]}>
            <GlobalText style={[styles.episodeBadgeText, { color: colors.text.primary }]}>
              {(show.season_count ?? 0) > 1
                ? t('home_screen.season_count', {
                    count: show.season_count,
                    defaultValue: `${show.season_count} Seasons`,
                  })
                : show.episode_count === 1
                  ? t('home_screen.episode_count', { count: show.episode_count })
                  : t('home_screen.episode_count_plural', { count: show.episode_count })}
            </GlobalText>
          </View>
        ) : null}
      </View>

      {/* Title and Genre Info */}
      <View style={styles.infoContainer}>
        <GlobalText style={[styles.title, { color: colors.text.primary }]} numberOfLines={2}>
          {show?.title}
        </GlobalText>
        <GlobalText style={[styles.genre, { color: colors.text.secondary }]} numberOfLines={1}>
          {show?.genre?.name}
        </GlobalText>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    marginRight: scaleSize(12),
  },
  imageWrap: {
    borderRadius: scaleSize(12),
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  gradientOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '40%',
  },

  // Genre Tag
  genreTag: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10,
    overflow: 'hidden',
  },

  // Episode Count Badge
  episodeBadge: {
    position: 'absolute',
    top: scaleSize(12),
    right: scaleSize(12),
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(4),
    borderRadius: 5,
    zIndex: 8,
  },
  episodeBadgeText: {
    ...cardTypography.badgeText,
  },

  // Coming Soon Reserve Button
  reservePillContainer: {
    position: 'absolute',
    bottom: scaleSize(8),
    left: '50%',
    transform: [{ translateX: -50 }],
    zIndex: 10,
  },
  reservePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(4),
    borderRadius: scaleSize(12),
  },

  // Info Section - Match Continue Watching font styles
  infoContainer: {
    paddingTop: scaleSize(12),
    gap: scaleSize(8),
  },
  title: {
    ...cardTypography.showTitle,
  },
  genre: {
    ...cardTypography.genreText,
  },
});

export default EnhancedShowCard;
