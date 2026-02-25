/**
 * Watch Again Section Component
 *
 * Main section component that combines carousel and list views.
 * Handles data fetching and provides consistent interface for home screen.
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { WatchAgainCarousel } from './WatchAgainCarousel';
import { useWatchAgain } from '../hooks/useWatchAgain';
import { useTheme } from '@/contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

interface WatchAgainSectionProps {
  onEpisodePress?: (episodeId: number) => void;
  onSeriesPress: (showId: number, episodeId: number) => void;
  limit?: number;
  genreId?: number | null;
  isVisible?: boolean;
}

export const WatchAgainSection: React.FC<WatchAgainSectionProps> = ({
  onEpisodePress,
  onSeriesPress,
  genreId,
  isVisible = true,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { episodes, series, loading, error, refetch } = useWatchAgain(genreId);

  // Don't render if no content and not loading
  if (!loading && !series.length && !episodes.length) {
    return null;
  }

  const handleSeriesPress = (seriesId: number, episodeId: number) => {
    onSeriesPress(seriesId, episodeId);
  };

  const handleEpisodePress = (episodeId: number) => {
    onEpisodePress?.(episodeId);
  };

  return (
    <View style={styles.container}>
      <WatchAgainCarousel
        series={series}
        onSeriesPress={handleSeriesPress}
        isLoading={loading}
        isVisible={isVisible}
      />

      {error && (
        <View style={styles.errorContainer}>
          <GlobalText style={[styles.errorText, { color: colors.status.error }]}>
            {t('home_screen.watch_again_error')}
          </GlobalText>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    // Container styles will depend on parent layout
  },
  errorContainer: {
    padding: 16,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
