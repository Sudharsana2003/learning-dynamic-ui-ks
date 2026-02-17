import GlobalText from './common/GlobalText';
import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { WatchAgainSeries } from '../api/continueWatching';
import { cardTypography } from '../theme/typography';
import { scaleSize } from '@/utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

interface WatchAgainCarouselProps {
  series: WatchAgainSeries[];
  onSeriesPress: (showId: number, episodeId: number) => void;
  isLoading?: boolean;
}

const { width: screenWidth } = Dimensions.get('window');
const ITEM_WIDTH = screenWidth * 0.4;
const ITEM_HEIGHT = ITEM_WIDTH * 1.2;

export const WatchAgainCarousel: React.FC<WatchAgainCarouselProps> = ({
  series,
  onSeriesPress,
  isLoading = false,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <View style={styles.container}>
        <GlobalText style={[styles.sectionTitle, { color: colors.text.primary }]}>
          {t('home_screen.watch_again')}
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
        {t('home_screen.watch_again')}
      </GlobalText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContainer}
      >
        {series.map((item, index) => (
          <TouchableOpacity
            key={`watch-again-${item.show_id}-${index}`}
            style={styles.seriesCard}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onSeriesPress(item.show_id, item.first_episode.episode_id);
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

              {/* Watch Again Badge */}
              <View style={styles.watchAgainBadge}>
                <GlobalText style={styles.watchAgainText}>{t('home_screen.completed')}</GlobalText>
              </View>

              {/* Episode Info */}
              <View
                style={[styles.episodeOverlay, { backgroundColor: colors.background.secondary }]}
              >
                <GlobalText style={[styles.restartEpisodeText, { color: colors.text.primary }]}>
                  {t('home_screen.restart_episode', { episode: item.first_episode.episode_number })}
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
                {item.first_episode.episode_title}
              </GlobalText>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 16,
  },
  sectionTitle: {
    ...cardTypography.sectionTitle,
    marginBottom: 12,
    marginHorizontal: 16,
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
  watchAgainBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.9)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  watchAgainText: {
    color: '#FFFFFF', // Always white on green badge
    fontSize: 10,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  episodeOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(4),
    borderRadius: 5,
  },
  restartEpisodeText: {
    ...cardTypography.episodeTitle,
  },
  seriesInfo: {
    marginTop: 8,
  },
  seriesTitle: {
    ...cardTypography.showTitle,
    marginBottom: 2,
  },
  episodeInfo: {
    ...cardTypography.episodeTitle,
  },
});
