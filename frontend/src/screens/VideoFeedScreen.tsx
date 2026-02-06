import React, { useEffect } from 'react';
import { FlatList, Dimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute } from '@react-navigation/native';
import { useScreenAnalytics } from '../hooks/useAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { useLiveNotification } from '../contexts/LiveNotificationContext';

// Custom hooks for separation of concerns
import { useEpisodeData } from '../hooks/useEpisodeData';
import { useVideoCache } from '../hooks/useVideoCache';
import { useVideoFeedNavigation } from '../hooks/useVideoFeedNavigation';
import { useVideoFeedAnalytics } from '../hooks/useVideoFeedAnalytics';

// Memoized components
import VideoFeedItem from '../components/VideoFeedItem';

const { height } = Dimensions.get('window');

// Define episode type (minimal fields used by this screen)
type RouteParams = {
  showId: number;
  episodeId?: number;
  rewindSeconds?: number; // Seconds to rewind when arriving from notification
  isBookmarked?: boolean; // Hint from My List that show is bookmarked
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const {
    showId,
    episodeId: selectedEpisodeId,
    rewindSeconds,
    isBookmarked,
  } = route.params as RouteParams;
  const insets = useSafeAreaInsets();
  const safeHeight = height - insets.top - insets.bottom;

  // Live notification context for auto-play support
  const { requestAutoPlay } = useLiveNotification();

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
    isBookmarked !== undefined ? { showId, isBookmarked } : null
  );

  // Data management hooks
  const {
    episodes,
    playbackData,
    isLoading,
    isLoadingPlayback,
    refreshEpisodes,
    refreshPlaybackData,
    setPlaybackData,
  } = useEpisodeData(showId, selectedEpisodeId);

  // Video caching hook for streams and metadata management
  const {
    getStreamData,
    getCachedStream,
    getMetadata,
    getCachedMetadata,
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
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
    hasOpenModal,
    setHasOpenModal,
    isPinching,
    handlePinchStart,
    handlePinchEnd,
    flatListRef,
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig,
    isInitializing,
    onScroll,
    onScrollBeginDrag,
    onScrollEndDrag,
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
  // Uses cache to prevent duplicate API calls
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

    // Fetch and cache (also populates playbackData via cache)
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
  }, [
    episodes,
    activeIndex,
    playbackData,
    getCachedMetadata,
    getMetadata,
    setPlaybackData,
    isInitializing,
    selectedEpisodeId,
  ]);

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

  // Render item function using memoized component
  const renderItem = ({ item, index }: { item: any; index: number }) => {
    // Use early playback data if available for the selected episode
    const episodePlaybackData =
      playbackData[item.id] || (item.id === selectedEpisodeId ? earlyPlaybackData : null);

    return (
      <VideoFeedItem
        episode={item}
        index={index}
        activeIndex={activeIndex}
        episodes={displayEpisodes}
        onSelectEpisode={handleSelectEpisodeWithAnalytics}
        onRefreshEpisodes={refreshEpisodes}
        onModalStateChange={setHasOpenModal}
        onPinchStart={handlePinchStart}
        onPinchEnd={handlePinchEnd}
        episodePlayback={episodePlaybackData}
        refreshPlaybackData={refreshPlaybackData}
        isLoadingEpisodes={isLoading}
        isLoadingPlayback={isLoadingPlayback}
        isInitializing={isInitializing}
        getStreamData={getStreamData}
        getCachedStream={getCachedStream}
        getMetadata={getMetadata}
        getCachedMetadata={getCachedMetadata}
        prefetchNextEpisodes={prefetchNextEpisodes}
        prefetchStreamForNextEpisode={prefetchStreamForNextEpisode}
        showBookmarkState={showBookmarkState}
        setShowBookmarkState={setShowBookmarkState}
        // Pass rewindSeconds only for the target episode (from notification tap)
        rewindSeconds={item.id === selectedEpisodeId ? rewindSeconds : undefined}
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
        <FlatList
          ref={flatListRef}
          data={displayEpisodes}
          keyExtractor={(item) => item.id.toString()}
          pagingEnabled={!hasOpenModal && !isPinching}
          scrollEnabled={!hasOpenModal && !isPinching && displayEpisodes.length > 1}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum={true}
          showsVerticalScrollIndicator={false}
          style={{ flex: 1, backgroundColor: 'black' }}
          renderItem={renderItem}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onScroll={onScroll}
          onScrollBeginDrag={onScrollBeginDrag}
          onScrollEndDrag={onScrollEndDrag}
          onMomentumScrollEnd={onMomentumScrollEnd}
          scrollEventThrottle={16}
          getItemLayout={(_, i) => ({
            length: safeHeight,
            offset: safeHeight * i,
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
                offset: safeHeight * info.index,
                animated: false,
              });
            }, 100);
          }}
        />
      ) : null}
    </ErrorBoundary>
  );
};

export default VideoFeedScreen;
