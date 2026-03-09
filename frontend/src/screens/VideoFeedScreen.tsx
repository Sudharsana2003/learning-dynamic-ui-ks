import React, { useEffect, useMemo } from 'react';
import {
  FlatList,
  View,
  ActivityIndicator,
  Image,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useRoute, useIsFocused, useNavigation } from '@react-navigation/native';
import { useScreenAnalytics } from '../hooks/useAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { useLiveNotification } from '../contexts/LiveNotificationContext';
import { useUserPreferences } from '../contexts/UserPreferencesContext';

// Custom hooks for separation of concerns
import { useEpisodeData } from '../hooks/useEpisodeData';
import { useVideoCache } from '../hooks/useVideoCache';
import { useVideoFeedNavigation } from '../hooks/useVideoFeedNavigation';
import { useVideoFeedAnalytics } from '../hooks/useVideoFeedAnalytics';
import { homeCacheService } from '../services/cache';
import { MAX_OUTSTANDING_CALLS_ACTIVE } from '../hooks/useVideoCache';
import { FeedHeightContext } from '../contexts/FeedHeightContext';

// Memoized components
import VideoFeedItem from '../components/VideoFeedItem';

// Define episode type (minimal fields used by this screen)
type RouteParams = {
  showId: number;
  episodeId?: number;
  rewindSeconds?: number; // Seconds to rewind when arriving from notification
  isBookmarked?: boolean; // Hint from My List that show is bookmarked
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const params = route.params as RouteParams | undefined;
  const showId = params?.showId ?? 0;
  const { episodeId: selectedEpisodeId, rewindSeconds, isBookmarked } = params || {};

  // Measure actual FlatList height at runtime — more reliable than Dimensions.get('window')
  // because the nav bar may hide when entering this screen, expanding the available space.
  const { height: windowHeight } = useWindowDimensions();
  const [feedHeight, setFeedHeight] = React.useState(windowHeight);
  // Add this near your other refs/state
  const mountTimeRef = React.useRef(Date.now());
  const SETTLE_WINDOW_MS = 600;

  // Live notification context for auto-play support
  const { requestAutoPlay } = useLiveNotification();

  // User language preference for language-aware prefetch
  const { selectedLanguage } = useUserPreferences();

  // Initialize analytics
  useScreenAnalytics('VideoFeedScreen', { showId, selectedEpisodeId });

  // Error handling
  const {
    error: feedError,
    hasError: hasFeedError,
    clearError,
  } = useErrorHandling('VideoFeedScreen');

  const [showBookmarkState, setShowBookmarkState] = React.useState<{
    showId: number;
    isBookmarked: boolean;
  } | null>(
    // Initialize with navigation hint if coming from My List
    isBookmarked !== undefined && showId ? { showId, isBookmarked } : null
  );

  // Data management hooks
  const {
    episodes,
    playbackData,
    isLoading,
    isLoadingPlayback,
    refreshEpisodes,
    refreshPlaybackData,
    markEpisodeUnlocked,
    reconcileUnlock,
    setPlaybackData,
  } = useEpisodeData(showId, selectedEpisodeId);

  // Video caching hook for streams and metadata management
  const {
    getStreamData,
    getCachedStream,
    setCachedStream,
    getMetadata,
    getCachedMetadata,
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
    hasInflightRequest,
    isOverCapacity,
  } = useVideoCache();

  // Early playback data fetch for selected episode (before episodes list loads)
  // Uses cache to prevent duplicate calls
  const [earlyPlaybackData, setEarlyPlaybackData] = React.useState<any>(null);
  React.useEffect(() => {
    if (!selectedEpisodeId || earlyPlaybackData) return;

    // Check cache first
    const cachedMetadata = getCachedMetadata(selectedEpisodeId);
    if (cachedMetadata) {
      setEarlyPlaybackData(cachedMetadata);
      setPlaybackData((prev) => ({
        ...prev,
        [selectedEpisodeId]: cachedMetadata,
      }));
      return;
    }

    // Fetch using cache (prevents duplicate calls across components)
    getMetadata(selectedEpisodeId)
      .then((data) => {
        setEarlyPlaybackData(data);
        setPlaybackData((prev) => ({
          ...prev,
          [selectedEpisodeId]: data,
        }));
      })
      .catch(() => {
        // Silent fail - will retry when episodes load
      });
  }, [selectedEpisodeId, earlyPlaybackData, getCachedMetadata, getMetadata, setPlaybackData]);

  // Navigation & UI state hook
  // Includes scroll restriction to prevent swiping to next episode when current is locked
  const {
    activeIndex,
    isPinchingShared,
    pinchAllowedShared,
    handleVideoLoaded,
    flatListRef,
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig,
    isInitializing,
    onScroll,
    onMomentumScrollEnd,
  } = useVideoFeedNavigation(episodes, selectedEpisodeId);

  // Analytics hook
  const { trackEpisodeView, trackShowView, trackManualSelection } = useVideoFeedAnalytics(
    showId,
    episodes
  );

  // Handle analytics when episodes change
  useEffect(() => {
    trackShowView(episodes.length);
  }, [episodes.length, trackShowView]);

  // Handle analytics when active episode changes
  useEffect(() => {
    const activeEpisode = episodes[activeIndex];
    if (activeEpisode) {
      trackEpisodeView(activeEpisode, activeIndex);
    }
  }, [activeIndex, episodes, trackEpisodeView]);

  // Request auto-play when arriving from notification tap (rewindSeconds indicates notification origin)
  useEffect(() => {
    if (selectedEpisodeId && rewindSeconds !== undefined) {
      requestAutoPlay(selectedEpisodeId);
    }
  }, [selectedEpisodeId, rewindSeconds, requestAutoPlay]);

  // Fetch playback data for visible episode - CRITICAL FOR STREAM LOADING
  // Uses cache to prevent duplicate API calls.
  // When many calls are outstanding (fast scroll), delays 1s so earlier calls can settle
  // and the user can land on a final episode before we fire another request.
  useEffect(() => {
    if (episodes.length === 0) return;

    // Skip during initialization to prevent loading wrong episode (index 0)
    if (isInitializing && selectedEpisodeId) {
      return;
    }

    const episodeId = episodes[activeIndex]?.id;
    if (!episodeId) return;

    // Skip if we already have playback data for this episode
    if (playbackData[episodeId]) return;

    // Check cache first, then fetch if not cached
    const cachedMetadata = getCachedMetadata(episodeId);
    if (cachedMetadata) {
      // Populate from cache without API call
      setPlaybackData((prev) => ({
        ...prev,
        [episodeId]: cachedMetadata,
      }));
      return;
    }

    const doFetch = () => {
      getMetadata(episodeId)
        .then((metadata) => {
          setPlaybackData((prev) => ({
            ...prev,
            [episodeId]: metadata,
          }));
        })
        .catch((error) => {
          console.error(`Failed to fetch metadata for episode ${episodeId}:`, error);
        });
    };

    // If many calls outstanding (user scrolling fast), wait 1s for them to settle.
    // Uses higher threshold (8) than prefetch (5) so active video is less aggressive
    // to throttle but still avoids piling on during rapid scroll.
    if (isOverCapacity(MAX_OUTSTANDING_CALLS_ACTIVE)) {
      const timer = setTimeout(doFetch, 1000);
      return () => clearTimeout(timer);
    }

    doFetch();
  }, [
    episodes,
    activeIndex,
    playbackData,
    getCachedMetadata,
    getMetadata,
    setPlaybackData,
    isInitializing,
    selectedEpisodeId,
    isOverCapacity,
  ]);

  // Detect stale lock status: if playback metadata says has_access but the cached
  // episode list still has locked: true (e.g. unlocked on another device), bust the
  // MMKV cache and reconcile React state so the unlock modal doesn't flash.
  useEffect(() => {
    for (const ep of episodes) {
      if (ep.locked && playbackData[ep.id]?.has_access === true) {
        reconcileUnlock(ep.id);
      }
    }
  }, [episodes, playbackData, reconcileUnlock]);

  // Prefetch metadata + stream URL for adjacent episodes when active index changes.
  // Settle-then-expand: immediately prefetch only the current episode's data,
  // then after 1s (if user is still on the same item) expand to neighbors.
  // Skips episodes with in-flight requests and blocks all new calls when >5 outstanding.
  const prefetchForIndices = React.useCallback(
    (indices: number[]) => {
      for (const idx of indices) {
        if (idx < 0 || idx >= episodes.length) continue;

        const ep = episodes[idx];
        if (!ep || ep.locked) continue;

        // Skip if we already have playback data with stream info
        if (playbackData[ep.id]?.stream_data?.stream_url) continue;

        // Skip if there's already an in-flight request for this episode
        if (hasInflightRequest(ep.id, selectedLanguage)) continue;

        // Block all new calls when too many are outstanding
        if (isOverCapacity()) return;

        // Check cache first for metadata
        const cachedMeta = getCachedMetadata(ep.id);
        if (cachedMeta) {
          if (!playbackData[ep.id]) {
            setPlaybackData((prev) => ({ ...prev, [ep.id]: cachedMeta }));
          }
          if (cachedMeta.has_access) {
            const cachedStream = getCachedStream(ep.id, selectedLanguage);
            if (!cachedStream) {
              getStreamData(ep.id, selectedLanguage).catch(() => {});
            }
          }
          continue;
        }

        // Fetch metadata, then stream URL if accessible (language-aware)
        getMetadata(ep.id)
          .then((meta) => {
            setPlaybackData((prev) => ({ ...prev, [ep.id]: meta }));
            if (meta?.has_access) {
              getStreamData(ep.id, selectedLanguage).catch(() => {});
            }
          })
          .catch(() => {});
      }
    },
    [
      episodes,
      playbackData,
      selectedLanguage,
      hasInflightRequest,
      isOverCapacity,
      getCachedMetadata,
      getCachedStream,
      getMetadata,
      getStreamData,
      setPlaybackData,
    ]
  );

  useEffect(() => {
    if (episodes.length === 0) return;
    if (isInitializing) return;

    // Immediate: prefetch only the current episode (no neighbors)
    prefetchForIndices([activeIndex]);

    // After 1s settle: expand to neighbors if still on the same item
    const settleTimer = setTimeout(() => {
      prefetchForIndices([activeIndex - 1, activeIndex + 1, activeIndex + 2, activeIndex + 3]);
    }, 1000);

    return () => clearTimeout(settleTimer);
  }, [activeIndex, episodes, isInitializing, prefetchForIndices]);

  // Optimistic continue watching update: when the active episode changes,
  // update the cached Continue Watching data so HomeScreen immediately shows
  // the current episode number (persists until the next backend refresh).
  // Also inserts new shows not yet in continue watching cache.
  // Show metadata is resolved from HomeCacheService's in-memory cache.
  useEffect(() => {
    if (episodes.length === 0 || isInitializing) return;

    const activeEpisode = episodes[activeIndex];
    if (!activeEpisode) return;

    homeCacheService.optimisticUpdateNextEpisode(showId, {
      episode_id: activeEpisode.id,
      episode_number: activeEpisode.episode_number ?? activeIndex + 1,
      episode_title: activeEpisode.title || activeEpisode.name || '',
      season_number: activeEpisode.season_number,
    });
  }, [activeIndex, episodes, showId, isInitializing]);

  // Optimistic Watch Again update: when the user reaches the last episode,
  // insert/update the show in the Watch Again cache so HomeScreen shows it immediately.
  // Show metadata is resolved from HomeCacheService's in-memory cache.
  useEffect(() => {
    if (episodes.length === 0 || isInitializing) return;
    // Only trigger when on the last episode
    if (activeIndex !== episodes.length - 1) return;

    const firstEpisode = episodes[0];
    if (!firstEpisode) return;

    homeCacheService.optimisticUpdateWatchAgain(
      showId,
      {
        episode_id: firstEpisode.id,
        episode_number: firstEpisode.episode_number ?? 1,
        episode_title: firstEpisode.title || firstEpisode.name || '',
        season_number: firstEpisode.season_number,
      },
      episodes.length
    );
  }, [activeIndex, episodes, showId, isInitializing]);

  React.useEffect(() => {
    if (!showId || showId === 0) {
      console.error('[VideoFeedScreen] Missing required showId parameter, redirecting to Home');
      navigation.reset({
        index: 0,
        routes: [{ name: 'Root' as never }],
      });
    }
  }, [showId, navigation]);

  // Reset settle window when screen gains focus (e.g., returning from background)
  React.useEffect(() => {
    if (isFocused) {
      mountTimeRef.current = Date.now();
    }
  }, [isFocused]);

  if (!showId || showId === 0) {
    return null;
  }

  // Enhanced select episode handler with analytics
  const handleSelectEpisodeWithAnalytics = (episodeId: number) => {
    const episode = episodes.find((e) => e.id === episodeId);
    if (episode) {
      trackManualSelection(episode);
    }
    handleSelectEpisode(episodeId);
  };

  // Error state - only show error if loading failed AND we have no episodes
  if (episodes.length === 0 && !isLoading && hasFeedError) {
    return <NetworkErrorFallback onRetry={refreshEpisodes} />;
  }

  // Show only selected episode initially to prevent name flickering
  // Once episodes load, show full list for navigation
  const displayEpisodes = React.useMemo(() => {
    // If episodes loaded and we have selected episode, show full list
    if (episodes.length > 0 && selectedEpisodeId) {
      // Check if selected episode exists in the list
      const hasSelectedEpisode = episodes.some((ep) => ep.id === selectedEpisodeId);
      if (hasSelectedEpisode) {
        return episodes; // Show full list for navigation
      }
    }

    // Show all episodes if no specific episode selected
    if (episodes.length > 0) return episodes;

    // Show placeholder only if we have a selected episode
    if (selectedEpisodeId) {
      return [{ id: selectedEpisodeId, name: 'Loading...', isPlaceholder: true }];
    }

    return [];
  }, [episodes, selectedEpisodeId]);

  // When screen is not focused (user navigated away), no episode should be active.
  // This ensures video playback pauses when leaving VideoFeedScreen.
  const effectiveActiveIndex = isFocused ? activeIndex : -1;

  // Render item function using memoized component
  const renderItem = ({ item, index }: { item: any; index: number }) => {
    // Use early playback data if available for the selected episode
    const episodePlaybackData =
      playbackData[item.id] || (item.id === selectedEpisodeId ? earlyPlaybackData : null);

    return (
      <VideoFeedItem
        episode={item}
        index={index}
        activeIndex={effectiveActiveIndex}
        episodes={displayEpisodes}
        onSelectEpisode={handleSelectEpisodeWithAnalytics}
        onRefreshEpisodes={refreshEpisodes}
        markEpisodeUnlocked={markEpisodeUnlocked}
        isPinchingShared={isPinchingShared}
        pinchAllowedShared={pinchAllowedShared}
        onVideoLoaded={handleVideoLoaded}
        episodePlayback={episodePlaybackData}
        refreshPlaybackData={refreshPlaybackData}
        isLoadingEpisodes={isLoading}
        isLoadingPlayback={isLoadingPlayback}
        isInitializing={isInitializing}
        getStreamData={getStreamData}
        getCachedStream={getCachedStream}
        setCachedStream={setCachedStream}
        getMetadata={getMetadata}
        getCachedMetadata={getCachedMetadata}
        prefetchNextEpisodes={prefetchNextEpisodes}
        prefetchStreamForNextEpisode={prefetchStreamForNextEpisode}
        showBookmarkState={showBookmarkState}
        setShowBookmarkState={setShowBookmarkState}
        // Pass rewindSeconds only for the target episode (from notification tap)
        rewindSeconds={item.id === selectedEpisodeId ? rewindSeconds : undefined}
        onVideoComplete={handleSelectEpisodeWithAnalytics}
      />
    );
  };

  // Calculate initial scroll index to start at selected episode
  const initialScrollIndex = React.useMemo(() => {
    if (!selectedEpisodeId || displayEpisodes.length === 0) return 0;
    const index = displayEpisodes.findIndex((e) => e.id === selectedEpisodeId);
    return index >= 0 ? index : 0;
  }, [selectedEpisodeId, displayEpisodes]);

  // Always show FlatList (even with placeholder) so loader appears immediately
  const shouldRenderFlatList = displayEpisodes.length > 0;

  return (
    <ErrorBoundary>
      {shouldRenderFlatList ? (
        <FeedHeightContext.Provider value={feedHeight}>
          <FlatList
            ref={flatListRef}
            data={displayEpisodes}
            keyExtractor={(item) => item.id.toString()}
            pagingEnabled={true}
            showsVerticalScrollIndicator={false}
            style={{ flex: 1, backgroundColor: 'black' }}
            renderItem={renderItem}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            onScroll={onScroll}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEventThrottle={16}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              const msSinceMount = Date.now() - mountTimeRef.current;
              if (h <= 0) return;
              if (msSinceMount < SETTLE_WINDOW_MS) {
                setFeedHeight(h);
              } else if (h !== feedHeight) {
                setFeedHeight(h);
              }
            }}
            getItemLayout={(_, i) => ({
              length: feedHeight,
              offset: feedHeight * i,
              index: i,
            })}
            initialScrollIndex={initialScrollIndex}
            // FIXED VIRTUALIZATION SETTINGS:
            initialNumToRender={3} // Render 3 episodes initially (current + adjacent)
            maxToRenderPerBatch={2} // Render 2 episodes per batch
            windowSize={5} // Keep 5 screens worth in memory
            removeClippedSubviews={false} // Don't aggressively remove items
            updateCellsBatchingPeriod={100} // Small delay for batching
            // Add error handling:
            onScrollToIndexFailed={(info) => {
              setTimeout(() => {
                flatListRef.current?.scrollToOffset({
                  offset: feedHeight * info.index,
                  animated: false,
                });
              }, 100);
            }}
          />
        </FeedHeightContext.Provider>
      ) : (
        <View style={feedStyles.loadingContainer}>
          {homeCacheService.getShowThumbnail(showId) ? (
            <Image
              source={{ uri: homeCacheService.getShowThumbnail(showId) }}
              style={feedStyles.loadingThumbnail}
              resizeMode="cover"
            />
          ) : null}
          <ActivityIndicator size="large" color="white" style={feedStyles.loadingSpinner} />
        </View>
      )}
    </ErrorBoundary>
  );
};

const feedStyles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: 'black',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingThumbnail: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.4,
  },
  loadingSpinner: {
    position: 'absolute',
  },
});

export default VideoFeedScreen;
