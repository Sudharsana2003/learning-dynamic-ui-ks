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

interface WatchAgainSectionProps {
  onEpisodePress?: (episodeId: number) => void;
  onSeriesPress: (showId: number, episodeId: number) => void;
  displayMode?: 'carousel' | 'list';
  limit?: number;
  genreFilter?: string;
}

export const WatchAgainSection: React.FC<WatchAgainSectionProps> = ({
  onEpisodePress,
  onSeriesPress,
  displayMode = 'carousel',
  limit = 6,
  genreFilter
}) => {
  const { 
    episodes, 
    series, 
    loading, 
    error, 
    refetch 
  } = useWatchAgain(genreFilter);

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
      />
      
      {error && (
        <View style={styles.errorContainer}>
          <GlobalText style={styles.errorText}>Failed to load watch again data</GlobalText>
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