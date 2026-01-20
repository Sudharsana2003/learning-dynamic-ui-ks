import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, StyleSheet, FlatList, Dimensions, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Show } from '../types/types';
import { getExploreShows } from '../api/home';
import { getEpisodesForShow } from '../api/video';
import { getTrailersForShow } from '../api/trailer';
import ExploreVideoItem from '../components/ExploreVideoItem';
import { useScreenAnalytics } from '../hooks/useAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { trackScreenView } from '../services/posthog';
import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';

const { height } = Dimensions.get('window');

const ExploreScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const tabBarHeight = scaleSize(70);
  const safeHeight = height - insets.top - tabBarHeight;
  const isFocused = useIsFocused();

  const [shows, setShows] = useState<Show[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);

  // Analytics
  useScreenAnalytics('ExploreScreen');

  // Error handling
  const { error, hasError, setError, clearError } = useErrorHandling('ExploreScreen');

  // Track screen view
  useEffect(() => {
    if (isFocused) {
      (async () => {
        await trackScreenView('Explore Screen');
      })();
    }
  }, [isFocused]);

  // Fetch shows on mount
  useEffect(() => {
    loadShows();
  }, []);

  const loadShows = async () => {
    setIsLoading(true);
    clearError();

    try {
      // Fetch all sections at once (no section parameter = returns all sections)
      const response = await getExploreShows(1, 100);

      // Extract shows from all sections
      const latestReleases = response.data?.latest_releases?.items || [];
      const comingSoon = response.data?.coming_soon?.items || [];
      const youMightLike = response.data?.you_might_like?.items || [];

      // Combine all shows from different sections
      const allShows = [...latestReleases, ...comingSoon, ...youMightLike];

      // Remove duplicates based on show ID
      const uniqueShows = allShows.filter(
        (show, index, self) => index === self.findIndex((s) => s.id === show.id)
      );

      // ShowListSerializer doesn't include episodes/trailers, so fetch them for first 50 shows
      const showsToDisplay = uniqueShows.slice(0, 50);
      const showsWithContent = await Promise.all(
        showsToDisplay.map(async (show) => {
          try {
            // Fetch both trailers and episodes in parallel
            const [trailersResponse, episodesResponse] = await Promise.all([
              getTrailersForShow(show.id),
              getEpisodesForShow(show.id),
            ]);

            return {
              ...show,
              trailers: trailersResponse.data || [],
              episodes: episodesResponse.data || [],
            };
          } catch (error) {
            console.error(`Failed to fetch content for show ${show.id}:`, error);
            return { ...show, trailers: [], episodes: [] };
          }
        })
      );

      // Filter to ONLY shows with trailers (in user's preferred language)
      // No fallback to episodes - ExploreScreen is strictly for trailer content
      const validShows = showsWithContent.filter(
        (show) => show.trailers && show.trailers.length > 0
      );

      console.log('Loaded shows for Explore:', validShows.length);
      setShows(validShows);
    } catch (err: any) {
      console.error('Failed to load explore shows:', err);
      setError(err.message || 'Failed to load shows');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle viewable items changed
  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0) {
      const newIndex = viewableItems[0].index;
      if (newIndex !== null && newIndex !== activeIndex) {
        setActiveIndex(newIndex);
      }
    }
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50,
  }).current;

  // Render item
  const renderItem = useCallback(
    ({ item, index }: { item: Show; index: number }) => {
      const isActive = index === activeIndex;

      return (
        <ExploreVideoItem show={item} index={index} activeIndex={activeIndex} isActive={isActive} />
      );
    },
    [activeIndex]
  );

  // Loading state
  if (isLoading && shows.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#E50914" />
        <GlobalText style={styles.loadingText}>Loading shows...</GlobalText>
      </View>
    );
  }

  // Error state
  if (hasError && shows.length === 0) {
    return <NetworkErrorFallback onRetry={loadShows} />;
  }

  // Empty state
  if (!isLoading && shows.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <GlobalText style={styles.emptyText}>No shows available</GlobalText>
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <FlatList
          ref={flatListRef}
          data={shows}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          pagingEnabled
          snapToInterval={safeHeight}
          snapToAlignment="start"
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          getItemLayout={(_, index) => ({
            length: safeHeight,
            offset: safeHeight * index,
            index,
          })}
          initialNumToRender={3}
          maxToRenderPerBatch={2}
          windowSize={5}
          removeClippedSubviews={false}
          scrollEventThrottle={16}
        />
      </View>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
    gap: scaleSize(16),
  },
  loadingText: {
    ...typography.bodyText,
    color: '#fff',
    fontSize: scaleSize(14),
  },
  emptyText: {
    ...typography.bodyText,
    color: '#999',
    fontSize: scaleSize(16),
  },
});

export default ExploreScreen;
