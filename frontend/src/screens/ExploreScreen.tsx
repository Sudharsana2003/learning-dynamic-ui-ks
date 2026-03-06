import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  Dimensions,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import ExploreSearchIcon from '../assets/topBar/ExploreSearchIcon.svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Show } from '../types/types';
import { getExploreShows } from '../api/home';
import { getTrailerStream } from '../api/trailer';
import { getShowEpisodes } from '../api/video';
import { showCacheService } from '../services/cache';
import { useCacheScope } from '../hooks/useCacheScope';
import ExploreVideoItem from '../components/ExploreVideoItem';
import { useScreenAnalytics } from '../hooks/useAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { useScrollRestriction } from '../hooks/useScrollRestriction';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { trackScreenView, trackEvent } from '../services/posthog';
import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { useExploreNavigation } from '../contexts/ExploreNavigationContext';

const { height } = Dimensions.get('window');

// Module-level singleton: survives ExploreScreen unmount/remount (tab switches, back-nav).
// Keyed by trailer ID, so entries are shared across all series.
const PREFETCH_TTL_MS = 25 * 60 * 1000; // 25 min (signed URLs last 30 min)
const prefetchedStreams = new Map<number, { promise: Promise<string | null>; fetchedAt: number }>();

const ExploreScreen: React.FC = () => {
  const { t } = useTranslation();
  const cacheScope = useCacheScope();
  const { navigationState, clearExploreNavigation } = useExploreNavigation();
  const { showId, trailerId } = navigationState;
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
  const lastProcessedTrailerId = useRef<number | null>(null);
  const isReordering = useRef(false);
  const targetActiveIndex = useRef<number | null>(null);
  const isInitialMount = useRef(true);
  const hasDeepLinkPending = useRef(false);
  const wasFocused = useRef(isFocused);
  // Always-current ref so useFocusEffect can check deep link state without stale closures
  const deepLinkRef = useRef({ trailerId, showId });
  deepLinkRef.current = { trailerId, showId };
  // Always-current activeIndex ref — needed because onViewableItemsChanged is a stable
  // useRef().current closure that captures the initial activeIndex = 0 forever
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;

  const VIRTUAL_LIST_SIZE = 1000;
  const virtualData = shows.length > 0 ? Array(VIRTUAL_LIST_SIZE).fill(null) : [];

  const prefetchTimerRef = useRef<NodeJS.Timeout | null>(null);

  const prefetchAdjacentTrailers = useCallback(
    (currentIndex: number) => {
      if (shows.length === 0) return;

      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }

      // Small delay to avoid prefetching during fast scrolling
      prefetchTimerRef.current = setTimeout(() => {
        const now = Date.now();
        const indicesToPrefetch = [
          currentIndex - 1,
          currentIndex + 1,
          currentIndex + 2,
          currentIndex + 3,
        ];

        for (const idx of indicesToPrefetch) {
          const actualIdx = idx >= 0 ? idx % shows.length : -1;
          if (actualIdx < 0 || actualIdx >= shows.length) continue;

          const show = shows[actualIdx];
          const trailer = show.trailers?.[0];
          if (!trailer) continue;

          // Skip if already prefetched and not expired
          const existing = prefetchedStreams.get(trailer.id);
          if (existing && now - existing.fetchedAt < PREFETCH_TTL_MS) continue;

          const fetchPromise = getTrailerStream({ trailer_id: trailer.id })
            .then((response) => response.data?.stream_url || null)
            .catch(() => {
              prefetchedStreams.delete(trailer.id);
              return null;
            });
          prefetchedStreams.set(trailer.id, { promise: fetchPromise, fetchedAt: now });
        }
      }, 300);
    },
    [shows]
  );

  // Lookup a prefetched stream URL for a trailer.
  // Returns null if no prefetch exists or if the entry has expired.
  const getPrefetchedStreamUrl = useCallback((trailerId: number): Promise<string | null> | null => {
    const entry = prefetchedStreams.get(trailerId);
    if (!entry) return null;

    // Expired — remove and return null so caller fetches fresh
    if (Date.now() - entry.fetchedAt > PREFETCH_TTL_MS) {
      prefetchedStreams.delete(trailerId);
      return null;
    }

    return entry.promise;
  }, []);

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

  const handleReserveUpdate = useCallback((showId: number, isReserved: boolean) => {
    setShows((prevShows) =>
      prevShows.map((show) => {
        if (show.id === showId) {
          return {
            ...show,
            is_reserved: isReserved,
          };
        }
        return show;
      })
    );
  }, []);

  // Error handling
  const { error, hasError, setError, clearError } = useErrorHandling('ExploreScreen');

  const scrollRestriction = useScrollRestriction(
    shows,
    activeIndex,
    flatListRef,
    () => false,
    safeHeight,
    0
  );

  // Prefetch adjacent trailer streams when active index changes
  useEffect(() => {
    if (isFocused && shows.length > 0) {
      prefetchAdjacentTrailers(activeIndex);
    }
  }, [activeIndex, isFocused, shows.length, prefetchAdjacentTrailers]);

  // Clean up prefetch timer on unmount
  useEffect(() => {
    return () => {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }
    };
  }, []);

  // Reset navigation tracking when screen loses focus (not when gaining focus)
  useEffect(() => {
    // Only reset when transitioning from focused to unfocused
    if (wasFocused.current && !isFocused) {
      lastProcessedShowId.current = null;
      lastProcessedTrailerId.current = null;
      hasDeepLinkPending.current = false;
    }
    wasFocused.current = isFocused;
  }, [isFocused]);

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
    isInitialMount.current = false;
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isInitialMount.current) {
        return;
      }

      if (hasDeepLinkPending.current) {
        return;
      }

      // Check the always-current ref to handle the race condition where the deep link
      // state arrives in the same render cycle as the focus event (app resuming from recents)
      if (deepLinkRef.current.trailerId || deepLinkRef.current.showId) {
        return;
      }

      loadShows().then(() => {
        (async () => {
          await trackEvent('explore_auto_refresh', {
            trigger: 'tab_focus',
            shows_count: shows.length,
          });
        })();
      });
    }, [shows.length])
  );

  useEffect(() => {
    if (trailerId || showId) {
      hasDeepLinkPending.current = true;
    }
  }, [trailerId, showId]);

  useEffect(() => {
    // Handle deep link navigation - prioritize trailerId over showId
    const targetId = trailerId || showId;
    const isTrailerLink = !!trailerId;

    if (!targetId) {
      return;
    }

    const alreadyProcessed = isTrailerLink
      ? lastProcessedTrailerId.current === trailerId
      : lastProcessedShowId.current === showId;

    if (alreadyProcessed) {
      return;
    }

    if (shows.length > 0) {
      lastProcessedShowId.current = showId ?? null;
      lastProcessedTrailerId.current = trailerId ?? null;
      let targetTrailerIndex = -1;

      if (isTrailerLink) {
        // Search by trailer ID in flattened array (each show has one trailer)
        targetTrailerIndex = shows.findIndex(
          (show) => show.trailers && show.trailers.length > 0 && show.trailers[0].id === trailerId
        );
      } else {
        // Search for first occurrence of show ID (multiple trailers may share same show ID)
        targetTrailerIndex = shows.findIndex((show) => show.id === showId);
      }

      if (targetTrailerIndex >= 0) {
        setActiveIndex(targetTrailerIndex);
        targetActiveIndex.current = targetTrailerIndex;
        isReordering.current = true;

        try {
          flatListRef.current?.scrollToIndex({
            index: targetTrailerIndex,
            animated: false,
            viewPosition: 0,
          });
        } catch (e) {
          // Fallback to scrollToOffset
          flatListRef.current?.scrollToOffset({
            offset: targetTrailerIndex * safeHeight,
            animated: false,
          });
        }

        setTimeout(() => {
          setActiveIndex(targetTrailerIndex);
        }, 100);

        // Use 5000ms instead of 1000ms: when the app is in recents, TrailerEntryScreen's
        // navigation.navigate('Root') can push a FRESH ExploreScreen (due to nav state reset).
        // That fresh component needs ~800ms to load shows and navigate. The old component's
        // cleanup must not clear the context before the fresh one finishes navigating.
        setTimeout(() => {
          targetActiveIndex.current = null;
          isReordering.current = false;
          hasDeepLinkPending.current = false;
          clearExploreNavigation();
        }, 5000);
      } else {
        // Still clear navigation state even if not found
        setTimeout(() => {
          hasDeepLinkPending.current = false;
          clearExploreNavigation();
        }, 5000);
      }
    }
  }, [showId, trailerId, shows, clearExploreNavigation, safeHeight]);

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
            const [trailersResult, episodesResponse] = await Promise.all([
              showCacheService.fetchTrailers(cacheScope, show.id, false, { allowStale: true }),
              getShowEpisodes(show.id).catch(() => ({ data: null })),
            ]);

            // Fire-and-forget revalidation if stale
            trailersResult.revalidate?.().catch(() => {});

            const seasons = episodesResponse?.data?.seasons || [];
            const episodes =
              seasons.length > 0
                ? seasons[0]?.episodes || []
                : episodesResponse?.data?.episodes || [];

            return {
              ...show,
              trailers: trailersResult.data || [],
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

      const prevActiveIndex = activeIndexRef.current;
      setShows(expandedTrailers);

      // If a deep link arrived while this load was in-flight, reset the processed markers
      // so the navigation effect re-fires with the correct new shows data
      if (hasDeepLinkPending.current) {
        lastProcessedShowId.current = null;
        lastProcessedTrailerId.current = null;
      }

      // When FlatList data changes, React Native can reset the scroll position to 0.
      // If we were at a non-zero index (e.g. from a deep link), re-enforce the position.
      if (prevActiveIndex > 0) {
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({ index: prevActiveIndex, animated: false });
        }, 100);
      }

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
      // Use activeIndexRef (always current) instead of activeIndex (stale closure = always 0)
      const currentActiveIndex = activeIndexRef.current;

      if (targetActiveIndex.current !== null) {
        if (newIndex === targetActiveIndex.current) {
          setActiveIndex(newIndex);
          targetActiveIndex.current = null;
          isReordering.current = false;
        }
        return;
      }

      if (newIndex !== null && newIndex !== currentActiveIndex) {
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
          isFocused={isFocused}
          onLikeUpdate={handleLikeUpdate}
          onReserveUpdate={handleReserveUpdate}
          getPrefetchedStreamUrl={getPrefetchedStreamUrl}
        />
      );
    },
    [shows, activeIndex, handleLikeUpdate, handleReserveUpdate, isFocused]
  );

  const goToSearch = useCallback(() => {
    (navigation as any).navigate('Search');
  }, [navigation]);

  // Loading state
  if (isLoading && shows.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#E50914" />
        <GlobalText style={styles.loadingText}>{t('explore_screen.loading_trailers')}</GlobalText>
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
        <GlobalText style={styles.emptyText}>
          {t('explore_screen.no_trailers_available')}
        </GlobalText>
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
          disableIntervalMomentum={true}
          showsVerticalScrollIndicator={false}
          onScroll={scrollRestriction.onScroll}
          onMomentumScrollEnd={scrollRestriction.onMomentumScrollEnd}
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
        <TouchableOpacity
          style={[styles.searchButton, { top: 18 }]}
          onPress={goToSearch}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <ExploreSearchIcon width={scaleSize(26)} height={scaleSize(26)} />
        </TouchableOpacity>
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
  searchButton: {
    position: 'absolute',
    right: scaleSize(12),
    zIndex: 999,
    elevation: 10,
  },
});

export default ExploreScreen;
