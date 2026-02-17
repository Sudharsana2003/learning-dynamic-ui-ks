/**
 * Continue Watching Carousel Component
 *
 * Displays a horizontal scrolling carousel of series with resume progress.
 * Shows thumbnail, progress bar, and series title for quick resume access.
 */

import React from 'react';
import { View, ScrollView, TouchableOpacity, Image, StyleSheet, Dimensions } from 'react-native';
import GlobalText from './common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { ContinueWatchingSeries } from '../api/continueWatching';
import { cardTypography } from '../theme/typography';
import { scaleSize } from '@/utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';

interface ContinueWatchingCarouselProps {
  series: ContinueWatchingSeries[];
  onSeriesPress: (seriesId: number, episodeId: number) => void;
  isLoading?: boolean;
}

const { width: screenWidth } = Dimensions.get('window');
const ITEM_WIDTH = screenWidth * 0.4;
const ITEM_HEIGHT = ITEM_WIDTH * 1.415;

export const ContinueWatchingCarousel: React.FC<ContinueWatchingCarouselProps> = ({
  series,
  onSeriesPress,
  isLoading = false,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  if (isLoading) {
    return (
      <View style={styles.container}>
        <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
          {t('home_screen.continue_watching')}
        </GlobalText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContainer}
        >
          {[1, 2, 3].map((index) => (
            <View
              key={index}
              style={[
                styles.seriesCard,
                styles.loadingCard,
                { backgroundColor: colors.background.card },
              ]}
            />
          ))}
        </ScrollView>
      </View>
    );
  }

  if (!series.length) return null;

  return (
    <View style={styles.container}>
      <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
        {t('home_screen.continue_watching')}
      </GlobalText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContainer}
      >
        {series.map((item, index) => (
          <TouchableOpacity
            key={`continue-watching-${item.show_id}-${index}`}
            style={styles.seriesCard}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onSeriesPress(item.show_id, item.next_episode.episode_id);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.thumbnailContainer}>
              <Image
                source={{
                  uri: item.show_thumbnail || 'https://via.placeholder.com/300x400?text=No+Image',
                }}
                style={styles.thumbnail}
                resizeMode="cover"
              />

              {/* Gradient Overlay */}
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.8)']}
                style={styles.gradientOverlay}
              />

              {/* Episode Info */}
              <View
                style={[styles.episodeOverlay, { backgroundColor: colors.background.secondary }]}
              >
                <GlobalText style={[styles.nextEpisodeText, { color: colors.text.primary }]}>
                  {t('home_screen.next_episode', { episode: item.next_episode.episode_number })}
                </GlobalText>
              </View>
            </View>

            <View style={styles.seriesInfo}>
              <GlobalText
                style={[styles.seriesTitle, { color: colors.text.primary }]}
                numberOfLines={2}
              >
                {item.show_title}
              </GlobalText>
              <GlobalText
                style={[styles.episodeInfo, { color: colors.text.secondary }]}
                numberOfLines={1}
              >
                {item.next_episode.episode_title}
              </GlobalText>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {},
  sectionTitle: {
    ...cardTypography.sectionTitle,
    marginBottom: scaleSize(24),
    paddingHorizontal: scaleSize(12),
  },
  scrollContainer: {
    paddingHorizontal: scaleSize(10),
  },
  seriesCard: {
    width: ITEM_WIDTH,
    marginHorizontal: 4,
  },
  loadingCard: {
    height: ITEM_HEIGHT + 60,
    borderRadius: 8,
  },
  thumbnailContainer: {
    position: 'relative',
    height: ITEM_HEIGHT,
    borderRadius: 8,
    overflow: 'hidden',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  gradientOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '50%',
  },
  episodeOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(4),
    borderRadius: 5,
  },
  nextEpisodeText: {
    ...cardTypography.episodeTitle,
  },
  seriesInfo: {
    paddingTop: scaleSize(12),
    gap: scaleSize(8),
  },
  seriesTitle: {
    ...cardTypography.showTitle,
  },
  episodeInfo: {
    ...cardTypography.episodeTitle,
  },
});
