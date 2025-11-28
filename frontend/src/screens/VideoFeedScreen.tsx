import React, { useEffect } from "react";
import { FlatList, Dimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRoute } from "@react-navigation/native";
import {
  useScreenAnalytics,
} from "../hooks/useAnalytics";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";

// Custom hooks for separation of concerns
import { useEpisodeData } from "../hooks/useEpisodeData";
import { useStreamCache } from "../hooks/useStreamCache";
import { useVideoFeedNavigation } from "../hooks/useVideoFeedNavigation";
import { useVideoFeedAnalytics } from "../hooks/useVideoFeedAnalytics";
import { getVideoPlayback } from "../api/video";

// Memoized components
import VideoFeedItem from "../components/VideoFeedItem";

const { height } = Dimensions.get("window");

// Define episode type (minimal fields used by this screen)
type RouteParams = {
  showId: number;
  episodeId?: number; 
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const { showId, episodeId: selectedEpisodeId } = route.params as RouteParams;
  const insets = useSafeAreaInsets();
  const safeHeight = height - insets.top - insets.bottom;

  // Initialize analytics
  useScreenAnalytics("VideoFeedScreen", { showId, selectedEpisodeId });

  // Error handling
  const { error: feedError, hasError: hasFeedError, clearError } = useErrorHandling('VideoFeedScreen');

  // Early playback data fetch for selected episode (before episodes list loads)
  const [earlyPlaybackData, setEarlyPlaybackData] = React.useState<any>(null);
  React.useEffect(() => {
    if (selectedEpisodeId && !earlyPlaybackData) {
      getVideoPlayback(selectedEpisodeId)
        .then((res: any) => {
          setEarlyPlaybackData(res.data);
        })
        .catch((err: any) => {
          console.error(`Early playback data fetch failed:`, err);
        });
    }
  }, [selectedEpisodeId, earlyPlaybackData]);

  // Data management hooks
  const { 
    episodes, 
    playbackData, 
    isLoading, 
    isLoadingPlayback,
    refreshEpisodes, 
    refreshPlaybackData,
    setPlaybackData 
  } = useEpisodeData(showId, selectedEpisodeId);
  
  // Stream caching hook
  const { 
    getValidStreamData, 
    cacheStream, 
    getCachedStream, 
    cleanupObsoleteEntries 
  } = useStreamCache();
  
  // Navigation & UI state hook
  const { 
    activeIndex, 
    hasOpenModal, 
    setHasOpenModal, 
    flatListRef, 
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig 
  } = useVideoFeedNavigation(episodes, selectedEpisodeId);
  
  // Analytics hook
  const { trackEpisodeView, trackShowView, trackManualSelection } = 
    useVideoFeedAnalytics(showId, episodes);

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

  // Fetch playback data for visible episode - CRITICAL FOR STREAM LOADING
  useEffect(() => {
    if (episodes.length === 0) return;
    const episodeId = episodes[activeIndex]?.id;
    if (!episodeId) return;
    
    // Skip if we already have playback data for this episode
    if (playbackData[episodeId]) return;

    console.log(`🎬 Fetching playback data for active episode ${episodeId}`);
    refreshPlaybackData(episodeId);
  }, [episodes, activeIndex, playbackData, refreshPlaybackData]);

  // Clean up obsolete cache entries when episodes change
  useEffect(() => {
    if (episodes.length > 0) {
      const episodeIds = new Set(episodes.map(ep => ep.id));
      cleanupObsoleteEntries(episodeIds);
    }
  }, [episodes, cleanupObsoleteEntries]);

  // Enhanced select episode handler with analytics
  const handleSelectEpisodeWithAnalytics = (episodeId: number) => {
    const episode = episodes.find(e => e.id === episodeId);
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
      const hasSelectedEpisode = episodes.some(ep => ep.id === selectedEpisodeId);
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
  const renderItem = ({ item, index }: { item: any, index: number }) => {
    // Use early playback data if available for the selected episode
    const episodePlaybackData = playbackData[item.id] || 
                                 (item.id === selectedEpisodeId ? earlyPlaybackData : null);
    
    return (
      <VideoFeedItem
        episode={item}
        index={index}
        activeIndex={activeIndex}
        episodes={displayEpisodes}
        onSelectEpisode={handleSelectEpisodeWithAnalytics}
        cachedStream={getCachedStream(item.id)}
        onCacheStream={cacheStream}
        onRefreshEpisodes={refreshEpisodes}
        getValidStreamData={getValidStreamData}
        onModalStateChange={setHasOpenModal}
        episodePlayback={episodePlaybackData}
        refreshPlaybackData={refreshPlaybackData}
        isLoadingEpisodes={isLoading}
        isLoadingPlayback={isLoadingPlayback}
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
          pagingEnabled={!hasOpenModal}
          scrollEnabled={!hasOpenModal && displayEpisodes.length > 1}
          snapToAlignment="start"
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          style={{ flex: 1, backgroundColor: 'black' }}
          renderItem={renderItem}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          getItemLayout={(_, i) => ({
            length: safeHeight,
            offset: safeHeight * i,
            index: i,
          })}
          initialScrollIndex={initialScrollIndex}
          
          // FIXED VIRTUALIZATION SETTINGS:
          initialNumToRender={3}        // Render 3 episodes initially (current + adjacent)
          maxToRenderPerBatch={2}       // Render 2 episodes per batch
          windowSize={5}                // Keep 5 screens worth in memory
          removeClippedSubviews={false} // Don't aggressively remove items
          updateCellsBatchingPeriod={100} // Small delay for batching
          
          // Add error handling:
          onScrollToIndexFailed={(info) => {
            console.log('❌ ScrollToIndexFailed:', info);
            setTimeout(() => {
              flatListRef.current?.scrollToOffset({ 
                offset: safeHeight * info.index, 
                animated: false 
              });
            }, 100);
          }}
        />
      ) : null}
    </ErrorBoundary>
  );
};

export default VideoFeedScreen;