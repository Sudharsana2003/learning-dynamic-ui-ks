import React, { useEffect, useState, useRef, useCallback } from "react";
import { View, FlatList, Dimensions, ViewToken } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import VideoScreen from "./VideoScreen";
import { useRoute } from "@react-navigation/native";
import { getEpisodesForShow, getVideoPlayback } from "api/video";
import {
  isStreamExpired,
  refreshStreamUrl,
  cleanupStreamCache,
  removeExpiredEntries,
  createCacheEntry,
  getCacheStats,
  type StreamCache,
  type StreamCacheEntry,
} from "utils/streamUtils";
import { useScreenAnalytics, useContentAnalytics, useEngagementAnalytics } from "../hooks/useAnalytics";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";
import { Alert } from "react-native";

const { height } = Dimensions.get("window");

// Define episode type (minimal fields used by this screen)
type Episode = {
  id: number;
  name?: string; // for backward compatibility
  title?: string; // preferred in new backend
  coin_cost?: number; // cost in coins to unlock this episode
};

type PlaybackData = {
  [episodeId: number]: any;
};

type RouteParams = {
  showId: number;
  episodeId?: number; 
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const { showId, episodeId: selectedEpisodeId } = route.params as RouteParams;
  const insets = useSafeAreaInsets();

  const safeHeight = height - insets.top - insets.bottom;

  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [playbackData, setPlaybackData] = useState<PlaybackData>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasOpenModal, setHasOpenModal] = useState(false);
  
  // Initialize analytics
  useScreenAnalytics('VideoFeedScreen', { showId, selectedEpisodeId });
  const { logShowView, logEpisodeView } = useContentAnalytics();
  const { logUserInteraction, logEngagementMetric } = useEngagementAnalytics();

  // Error handling
  const { handleError, executeWithRetry, error: feedError, hasError: hasFeedError, clearError } = useErrorHandling('VideoFeedScreen');
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);

  // Cache for stream_data keyed by episodeId to avoid re-calling stream API
  const [streamCache, setStreamCache] = useState<StreamCache>({});

  const flatListRef = useRef<FlatList<Episode>>(null);

  const selectedEpisodeIdRef = useRef<number | undefined>(selectedEpisodeId);

  // Initialize cache cleanup mechanisms for memory management
  useEffect(() => {
    // Set up periodic cleanup of expired entries
    const cleanupInterval = setInterval(() => {
      setStreamCache((prevCache) => {
        const cleanedCache = removeExpiredEntries(prevCache);
        if (
          Object.keys(cleanedCache).length !== Object.keys(prevCache).length
        ) {
          console.log(
            `Cleaned up expired cache entries. Before: ${
              Object.keys(prevCache).length
            }, After: ${Object.keys(cleanedCache).length}`
          );
        }
        return cleanedCache;
      });
    }, 60000); // Check every minute

    return () => {
      // Clean up entire cache on unmount
      clearInterval(cleanupInterval);
      setStreamCache({});
    };
  }, []);

  // Clean up cache entries for episodes that are no longer in the list
  useEffect(() => {
    if (episodes.length === 0) return;

    const currentEpisodeIds = new Set(episodes.map((ep) => ep.id));

    setStreamCache((prevCache) => {
      const cleaned = cleanupStreamCache(prevCache, currentEpisodeIds);

      // Log stats after cleaning
      const stats = getCacheStats(cleaned);
      if (stats.totalEntries > 0) {
        console.log("Stream cache stats:", stats);
      }

      return cleaned;
    });
  }, [episodes]);

  // Check if a cached stream URL has expired
  const isStreamExpiredLocal = useCallback(
    (cacheEntry: StreamCacheEntry): boolean => {
      return isStreamExpired(cacheEntry, 5); // 5 minute buffer
    },
    []
  );

  // Refresh expired stream URL
  const refreshStreamUrlLocal = useCallback(
    async (episodeId: number) => {
      try {
        const streamData = await refreshStreamUrl(episodeId.toString());

        if (streamData) {
          const newCacheEntry = createCacheEntry(episodeId, streamData);
          setStreamCache((prev) => ({
            ...prev,
            [episodeId]: newCacheEntry,
          }));
          return streamData;
        }
      } catch (error) {
        console.error(
          `Failed to refresh stream URL for episode ${episodeId}:`,
          error
        );
        // Clear failed entry to prevent stale data issues
        setStreamCache((prev) => {
          const newCache = { ...prev };
          delete newCache[episodeId];
          return newCache;
        });
      }
      return null;
    },
    []
  );

  // Get valid stream data, refreshing if expired
  const getValidStreamData = useCallback(
    async (episodeId: number) => {
      const cacheEntry = streamCache[episodeId];

      // If no cache entry or expired, refresh
      if (!cacheEntry || isStreamExpiredLocal(cacheEntry)) {
        return await refreshStreamUrlLocal(episodeId);
      }

      return cacheEntry.stream_data;
    },
    [streamCache, isStreamExpiredLocal, refreshStreamUrlLocal]
  );
  // Fetch episodes for the show
  const fetchEpisodes = async () => {
    if (!showId) return;
    try {
      setIsLoadingEpisodes(true);
      const res = await getEpisodesForShow(showId);
      const episodeData = res.data || [];
      setEpisodes(episodeData);
      
      // Track show view when episodes are loaded
      if (episodeData.length > 0) {
        logShowView(String(showId), `Show ${showId}`);
      }
    } catch (error) {
      console.error('Failed to fetch episodes:', error);
      setEpisodes([]);
      handleError(error, 'fetchEpisodes', {
        showAlert: true,
        fallbackMessage: 'Unable to load episodes. Please try again.',
        retryCallback: () => fetchEpisodes(),
      });
    } finally {
      setIsLoadingEpisodes(false);
    }
  };

  // Synchronizes episode list and playback data after user actions
  const refreshEpisodes = async () => {
    await fetchEpisodes();

    // Ensure current episode's playback data reflects latest unlock status
    if (episodes.length > 0) {
      const currentEpisodeId = episodes[activeIndex]?.id;
      if (currentEpisodeId) {
        try {
          const res = await getVideoPlayback(currentEpisodeId);
          setPlaybackData((prev) => ({
            ...prev,
            [currentEpisodeId]: res.data,
          }));
        } catch (error) {
          console.error("Failed to refresh playback data:", error);
          // Silent failure for playback refresh
          handleError(error, 'refreshPlaybackData', { showAlert: false });
        }
      }
    }
  };

  useEffect(() => {
    fetchEpisodes();
  }, [showId]);

  useEffect(() => {
    if (episodes.length === 0 || !selectedEpisodeIdRef.current) return;
    const selectedIndex = episodes.findIndex(
      (e) => e.id === selectedEpisodeIdRef.current
    );
    if (selectedIndex >= 0 && selectedIndex !== activeIndex) {
      setActiveIndex(selectedIndex);

      try {
        flatListRef.current?.scrollToIndex({
          index: selectedIndex,
          animated: false,
        });
      } catch {
        // fallback: timeout if item not yet measured
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({
            index: selectedIndex,
            animated: false,
          });
        }, 100);
      }
    } else if (selectedEpisodeId && selectedIndex === -1) {
      console.warn(
        `Deep link: Episode ${selectedEpisodeId} not found in show ${showId}`
      );
    }
  }, [episodes, activeIndex]);

  // Fetch playback data for visible episode
  useEffect(() => {
    if (episodes.length === 0) return;
    const episodeId = episodes[activeIndex]?.id;
    if (!episodeId) return;
    const fetchPlaybackData = async () => {
      try {
        const res = await getVideoPlayback(episodeId);
        setPlaybackData((prev) => ({
          ...prev,
          [episodeId]: res.data,
        }));
      } catch (error) {
        // optional per-episode error handling
        console.error("Failed to fetch playback data:", error);
      }
    };
    fetchPlaybackData();
  }, [episodes, activeIndex]);

  const onViewableItemsChanged = useRef(
    (info: {
      viewableItems: ViewToken<Episode>[];
      changed: ViewToken<Episode>[];
    }) => {
      if (
        info.viewableItems.length > 0 &&
        info.viewableItems[0].index !== undefined
      ) {
        const newIndex = info.viewableItems[0].index!;
        const episode = info.viewableItems[0].item;
        
        setActiveIndex(newIndex);
        
        // Track episode view analytics
        if (episode) {
          const episodeTitle = episode.title || episode.name || `Episode ${episode.id}`;
            logEpisodeView(
              String(episode.id), 
              String(showId), 
              episodeTitle, 
              'video_feed'
            );
          
          // Track engagement metrics for video swiping
          logUserInteraction('swipe', `episode_${episode.id}`, 'card', {
            episode_id: episode.id,
            show_id: showId,
            new_index: newIndex,
            episode_title: episodeTitle
          });
          
          // Track video feed engagement depth
          logEngagementMetric('scroll_depth', newIndex + 1, 'video_feed', {
            total_episodes: episodes.length,
            show_id: showId
          });
        }
      }
    }
  );

  const handleSelectEpisode = (episodeId: number) => {
    const index = episodes.findIndex((e) => e.id === episodeId);
    if (index >= 0) {
      const episode = episodes[index];
      
      // Track manual episode selection
      if (episode) {
        const episodeTitle = episode.title || episode.name || `Episode ${episode.id}`;
          logEpisodeView(
            String(episode.id), 
            String(showId), 
            episodeTitle, 
            'manual_selection'
          );
      }
      
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setActiveIndex(index);
    }
  };

  const handleCacheStream = useCallback(
    (episodeId: number, streamData: any) => {
      const cacheEntry = createCacheEntry(episodeId, streamData);

      setStreamCache((prev) => ({ ...prev, [episodeId]: cacheEntry }));
    },
    []
  );

  // Retrieves cached stream data with automatic expiration validation
  const getCachedStream = useCallback(
    (episodeId: number) => {
      const cacheEntry = streamCache[episodeId];

      if (!cacheEntry) return null;

      // If expired, return null to trigger refresh
      if (isStreamExpiredLocal(cacheEntry)) {
        // Clean up expired entry to maintain cache health
        setStreamCache((prev) => {
          const newCache = { ...prev };
          delete newCache[episodeId];
          return newCache;
        });
        return null;
      }

      return cacheEntry.stream_data;
    },
    [streamCache, isStreamExpiredLocal]
  );

  useEffect(() => {
    const activeEpisode = episodes[activeIndex];
    const isCurrentEpisodePaid =
      activeEpisode && (activeEpisode.coin_cost || 0) > 0;

    if (__DEV__) {
      console.log(
        `Capture protection for episode ${activeEpisode?.id}: ${
          isCurrentEpisodePaid ? "ENABLED" : "DISABLED"
        } (Dev Mode)`
      );
      return;
    }

    const toggleCaptureProtection = async (protect: boolean) => {
      try {
        const { CaptureProtection } = await import(
          "react-native-capture-protection"
        );
        if (protect) {
          await CaptureProtection.prevent({
            screenshot: true,
            record: true,
            appSwitcher: true,
          });
        } else {
          await CaptureProtection.allow();
        }
      } catch (error) {
        console.log("Capture protection not available:", error);
      }
    };

    toggleCaptureProtection(isCurrentEpisodePaid);

    return () => {
      toggleCaptureProtection(false);
    };
  }, [episodes, activeIndex]);

  // Show error fallback for critical errors (no episodes loaded)
  if (hasFeedError && feedError && episodes.length === 0 && !isLoadingEpisodes) {
    return (
      <NetworkErrorFallback
        error={feedError}
        onRetry={() => {
          clearError();
          fetchEpisodes();
        }}
        isRetrying={isLoadingEpisodes}
      />
    );
  }

  return (
    <ErrorBoundary>
      <FlatList
        ref={flatListRef}
        data={episodes}
        keyExtractor={(item) => item.id.toString()}
        pagingEnabled={!hasOpenModal} // Disable paging when modal is open
        scrollEnabled={!hasOpenModal} // Disable scrolling when modal is open
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
      renderItem={({ item, index }) => (
        <View
          style={{
            height: safeHeight,
            backgroundColor: "black",
            overflow: "hidden",
          }}
        >
          <VideoScreen
            episodeId={item.id}
            episodePlayback={playbackData[item.id]}
            episodes={episodes as any}
            isActive={index === activeIndex}
            currentEpisodeNumber={index + 1}
            episodesLength={episodes.length}
            onSelectEpisode={handleSelectEpisode}
            cachedStream={getCachedStream(item.id)}
            onCacheStream={handleCacheStream}
            onRefreshEpisodes={refreshEpisodes}
            getValidStreamData={getValidStreamData}
            onModalStateChange={setHasOpenModal}
          />
        </View>
      )}
      onViewableItemsChanged={onViewableItemsChanged.current}
      viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
      getItemLayout={(_, i) => ({
        length: safeHeight,
        offset: safeHeight * i,
        index: i,
      })}
      initialNumToRender={2}
      windowSize={3}
      removeClippedSubviews
    />
    </ErrorBoundary>
  );
};

export default VideoFeedScreen;
