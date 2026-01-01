/**
 * Continue Watching Section Component
 *
 * Main section component that combines carousel and list views.
 * Handles data fetching and provides consistent interface for home screen.
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { ContinueWatchingCarousel } from './ContinueWatchingCarousel';
import { useContinueWatching } from '../hooks/useContinueWatching';

interface ContinueWatchingSectionProps {
  onSeriesPress: (showId: number, episodeId: number) => void;
  limit?: number;
  genreId?: number | null;
  isScreenFocused?: boolean;
}

export const ContinueWatchingSection: React.FC<ContinueWatchingSectionProps> = ({
  onSeriesPress,
  limit = 6,
  genreId,
  isScreenFocused = true,
}) => {
  const { series, isLoading, error } = useContinueWatching(
    limit,
    limit,
    true,
    genreId,
    isScreenFocused
  );

  // Don't render if no content and not loading
  if (!isLoading && !series.length) {
    return null;
  }

  const handleSeriesPress = (seriesId: number, episodeId: number) => {
    onSeriesPress(seriesId, episodeId);
  };

  return (
    <View style={styles.container}>
      <ContinueWatchingCarousel
        series={series}
        onSeriesPress={handleSeriesPress}
        isLoading={isLoading}
      />

      {error && (
        <View style={styles.errorContainer}>
          <GlobalText style={styles.errorText}>Failed to load continue watching data</GlobalText>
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
    color: '#FF6B6B',
    fontSize: 14,
    textAlign: 'center',
  },
});
