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

interface WatchAgainSectionProps {
  onEpisodePress?: (episodeId: number) => void;
  onSeriesPress: (showId: number, episodeId: number) => void;
  limit?: number;
  genreId?: number | null;
}

export const WatchAgainSection: React.FC<WatchAgainSectionProps> = ({
  onEpisodePress,
  onSeriesPress,
  genreId,
}) => {
  const { colors } = useTheme();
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
      <WatchAgainCarousel series={series} onSeriesPress={handleSeriesPress} isLoading={loading} />

      {error && (
        <View style={styles.errorContainer}>
          <GlobalText style={[styles.errorText, { color: colors.status.error }]}>
            Failed to load watch again data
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
