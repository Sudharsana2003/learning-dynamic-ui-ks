/**
 * Continue Watching Section Component
 * 
 * Main section component that combines carousel and list views.
 * Handles data fetching and provides consistent interface for home screen.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ContinueWatchingCarousel } from './ContinueWatchingCarousel';
import { useContinueWatching } from '../hooks/useContinueWatching';

interface ContinueWatchingSectionProps {
  onEpisodePress?: (episodeId: number) => void;
  onSeriesPress: (showId: number, episodeId: number) => void;
  displayMode?: 'carousel' | 'list';
  limit?: number;
  genreFilter?: string;
}

export const ContinueWatchingSection: React.FC<ContinueWatchingSectionProps> = ({
  onEpisodePress,
  onSeriesPress,
  displayMode = 'carousel',
  limit = 6,
  genreFilter
}) => {
  const { 
    episodes, 
    series, 
    isLoading, 
    error, 
    refreshContinueWatching 
  } = useContinueWatching(limit, limit, true, genreFilter);

  // Don't render if no content and not loading
  if (!isLoading && !series.length && !episodes.length) {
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
      <ContinueWatchingCarousel
        series={series}
        onSeriesPress={handleSeriesPress}
        isLoading={isLoading}
      />
      
      {error && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Failed to load continue watching data</Text>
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