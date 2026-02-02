import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  Dimensions,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { Show, ExploreRouteParams } from '../types/types';
import { getExploreShows } from '../api/home';
import { getTrailersForShow } from '../api/trailer';
import { getShowEpisodes } from '../api/video';
import ExploreVideoItem from '../components/ExploreVideoItem';
import { useScreenAnalytics } from '../hooks/useAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { trackScreenView, trackEvent } from '../services/posthog';
import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';

const { height } = Dimensions.get('window');

const ExploreScreen: React.FC = () => {
  const route = useRoute();
  const { showId } = (route.params as ExploreRouteParams) || {};
  const insets = useSafeAreaInsets();
  const tabBarHeight = scaleSize(70);
  const safeHeight = height - insets.top - tabBarHeight;
  const isFocused = useIsFocused();
  const navigation = useNavigation();

  const [shows, setShows] = useState<Show[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const lastProcessedShowId = useRef<number | null>(null);
  const isReordering = useRef(false);
  const targetActiveIndex = useRef<number | null>(null);

  const VIRTUAL_LIST_SIZE = 1000;
  const virtualData = shows.length > 0 ? Array(VIRTUAL_LIST_SIZE).fill(null) : [];

  // Analytics
  useScreenAnalytics('ExploreScreen');

  const handleLikeUpdate = useCallback((trailerId: number, isLiked: boolean) => {
    setShows((prevShows) =>
      prevShows.map((show) => {
        if (show.trailers && show.trailers.length > 0 && show.trailers[0].id === trailerId) {
          return {
            ...show,
            trailers: [
              {
                ...show.trailers[0],
                is_liked: isLiked,
              },
            ],
          };
        }
        return show;
      })
    );
  }, []);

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

  useEffect(() => {
    if (showId && shows.length > 0 && lastProcessedShowId.current !== showId) {
      const selectedShowTrailers = shows.filter((item) => item.id === showId);
      const otherShowTrailers = shows.filter((item) => item.id !== showId);

      if (selectedShowTrailers.length > 0) {
        const reorderedShows = [...selectedShowTrailers, ...otherShowTrailers];
        setShows(reorderedShows);
        setActiveIndex(0);
        lastProcessedShowId.current = showId;

        const handleScrollAndCleanup = async () => {
          await new Promise((resolve) => setTimeout(resolve, 50));

          flatListRef.current?.scrollToOffset({
            offset: 0,
            animated: false,
          });

          await new Promise((resolve) => setTimeout(resolve, 50));
          targetActiveIndex.current = 0;
          isReordering.current = true;

          await new Promise((resolve) => setTimeout(resolve, 1000));
          if (targetActiveIndex.current === 0) {
            targetActiveIndex.current = null;
            isReordering.current = false;
          }
        };

        const clearParams = async () => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          navigation.setParams({ showId: undefined } as any);

          await new Promise((resolve) => setTimeout(resolve, 50));
          lastProcessedShowId.current = null;
        };

        handleScrollAndCleanup();
        clearParams();
      } else {
        console.log('⚠️ No trailers found for showId:', showId);
      }
    }
  }, [showId, shows, navigation]);

  const loadShows = async () => {
    setIsLoading(true);
    clearError();

    try {
      // ExploreScreen is TRAILER-ONLY content - no episodes
      // Fetch shows from all sections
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

      const showsToDisplay = uniqueShows.slice(0, 50);
      const showsWithTrailers = await Promise.all(
        showsToDisplay.map(async (show) => {
          try {
            const [trailersResponse, episodesResponse] = await Promise.all([
              getTrailersForShow(show.id),
              getShowEpisodes(show.id).catch(() => ({ data: null })),
            ]);

            const seasons = episodesResponse?.data?.seasons || [];
            const episodes =
              seasons.length > 0
                ? seasons[0]?.episodes || []
                : episodesResponse?.data?.episodes || [];

            return {
              ...show,
              trailers: trailersResponse.data || [],
              seasons: seasons,
              episodes: episodes,
            };
          } catch (error) {
            console.error(`Failed to fetch trailers for show ${show.id}:`, error);
            return { ...show, trailers: [], seasons: [], episodes: [] };
          }
        })
      );

      const showsWithValidTrailers = showsWithTrailers.filter(
        (show) => show.trailers && show.trailers.length > 0
      );

      const expandedTrailers = showsWithValidTrailers.flatMap((show) =>
        show.trailers.map((trailer: any, index: number) => ({
          ...show,
          trailers: [trailer],
          _originalShow: show,
          _trailerIndex: index,
        }))
      );

      setShows(expandedTrailers);

      await trackEvent('explore_trailers_loaded', {
        total_shows: showsWithValidTrailers.length,
        total_trailers: expandedTrailers.length,
        shows_with_episodes: showsWithValidTrailers.filter(
          (s) => (s.seasons && s.seasons.length > 0) || (s.episodes && s.episodes.length > 0)
        ).length,
      });
    } catch (err: any) {
      console.error('Failed to load explore trailers:', err);
      setError(err.message || 'Failed to load trailers');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle pull-to-refresh
  const onRefresh = useCallback(
    async (source: 'pull' | 'tab_press' = 'pull') => {
      setRefreshing(true);
      clearError();

      try {
        await trackEvent('explore_refresh', {
          source,
          previous_shows_count: shows.length,
        });

        await loadShows();
      } catch (error) {
        console.error('Refresh failed:', error);
      } finally {
        setRefreshing(false);
      }
    },
    [shows.length]
  );

  // Handle tab press - scroll to top and refresh (Instagram-like behavior)
  useEffect(() => {
    const handleTabPress = () => {
      if (isFocused && shows.length > 0) {
        flatListRef.current?.scrollToOffset({
          offset: 0,
          animated: true,
        });

        // Reset active index
        setActiveIndex(0);

        // Trigger refresh after scroll animation
        setTimeout(() => {
          onRefresh('tab_press');
        }, 100);
      }
    };

    const unsubscribe = navigation.addListener('tabPress' as any, handleTabPress);

    return unsubscribe;
  }, [isFocused, shows.length, navigation, onRefresh]);

  // Handle viewable items changed
  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0) {
      const newIndex = viewableItems[0].index;

      if (targetActiveIndex.current !== null) {
        if (newIndex === targetActiveIndex.current) {
          setActiveIndex(newIndex);
          targetActiveIndex.current = null;
          isReordering.current = false;
        } else {
        }
        return;
      }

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
    ({ item, index }: { item: any; index: number }) => {
      if (shows.length === 0) return null;

      const actualIndex = index % shows.length;
      const actualShow = shows[actualIndex];
      const isActive = index === activeIndex;

      return (
        <ExploreVideoItem
          show={actualShow}
          index={index}
          activeIndex={activeIndex}
          isActive={isActive}
          onLikeUpdate={handleLikeUpdate}
        />
      );
    },
    [shows, activeIndex, handleLikeUpdate]
  );

  // Loading state
  if (isLoading && shows.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#E50914" />
        <GlobalText style={styles.loadingText}>Loading trailers...</GlobalText>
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
        <GlobalText style={styles.emptyText}>No trailers available</GlobalText>
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <FlatList
          ref={flatListRef}
          data={virtualData}
          keyExtractor={(item, index) => {
            if (shows.length === 0) return String(index);
            const actualIndex = index % shows.length;
            const actualShow = shows[actualIndex];
            return `${actualShow.id}-${(actualShow as any)._trailerIndex ?? 0}-${index}`;
          }}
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
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#E50914"
              colors={['#E50914']}
              progressBackgroundColor="#000"
            />
          }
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
