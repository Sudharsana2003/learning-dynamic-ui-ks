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
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';

interface ContinueWatchingSectionProps {
  onSeriesPress: (showId: number, episodeId: number) => void;
  limit?: number;
  genreId?: number | null;
  isScreenFocused?: boolean;
  isVisible?: boolean;
}

export const ContinueWatchingSection: React.FC<ContinueWatchingSectionProps> = ({
  onSeriesPress,
  limit = 6,
  genreId,
  isScreenFocused = true,
  isVisible = true,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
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
        isVisible={isVisible}
      />

      {error && (
        <View style={styles.errorContainer}>
          <GlobalText style={[styles.errorText, { color: colors.status.error }]}>
            {t('home_screen.continue_watching_error')}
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
    color: '#FF6B6B',
    fontSize: 14,
    textAlign: 'center',
  },
});
