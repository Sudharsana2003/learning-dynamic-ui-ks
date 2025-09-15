import React, { useEffect, useState, useRef } from "react";
import { View, FlatList, Dimensions, ViewToken } from "react-native";
import VideoScreen from "./VideoScreen";
import { useRoute } from "@react-navigation/native";
import { getEpisodesForShow, getVideoPlayback } from "api/video";

const { height } = Dimensions.get("window");

// Define episode type (minimal fields used by this screen)
type Episode = {
  id: number;
  name?: string; // for backward compatibility
  title?: string; // preferred in new backend
};

type PlaybackData = {
  [episodeId: number]: any;
};

type StreamCache = {
  [episodeId: number]: any; // stream_data per episode
};

type RouteParams = {
  showId: number;
  episodeId?: number;
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const { showId, episodeId: initialEpisodeId } = route.params as RouteParams;

  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [playbackData, setPlaybackData] = useState<PlaybackData>({});
  const [activeIndex, setActiveIndex] = useState(0);

  // Cache for stream_data keyed by episodeId to avoid re-calling stream API
  const [streamCache, setStreamCache] = useState<StreamCache>({});

  const flatListRef = useRef<FlatList<Episode>>(null);

  const initialEpisodeIdRef = useRef<number | undefined>(initialEpisodeId);

  // Fetch episodes for the show
  const fetchEpisodes = async () => {
    if (!showId) return;
    try {
      const res = await getEpisodesForShow(showId);
      setEpisodes(res.data || []);
    } catch (error) {
      setEpisodes([]);
    }
  };

  // Function to refresh episodes data (used after unlock)
  const refreshEpisodes = async () => {
    await fetchEpisodes();

    // Also refresh playback data for the current episode to update unlock status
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
        }
      }
    }
  };

  useEffect(() => {
    fetchEpisodes();
  }, [showId]);

  useEffect(() => {
    if (!episodes.length) return;
    if (!initialEpisodeIdRef.current) return;
    const idx = episodes.findIndex((e) => e.id === initialEpisodeIdRef.current);
    if (idx >= 0) {
      setActiveIndex(idx);

      try {
        flatListRef.current?.scrollToIndex({ index: idx, animated: false });
      } catch {
        // fallback: timeout if item not yet measured
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({ index: idx, animated: false });
        }, 50);
      }
    }
    initialEpisodeIdRef.current = undefined;
  }, [episodes]);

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
        setActiveIndex(info.viewableItems[0].index!);
      }
    }
  );

  const handleSelectEpisode = (episodeId: number) => {
    const index = episodes.findIndex((e) => e.id === episodeId);
    if (index >= 0) {
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setActiveIndex(index);
    }
  };

  const handleCacheStream = (episodeId: number, streamData: any) => {
    setStreamCache((prev) => ({ ...prev, [episodeId]: streamData }));
  };

  return (
    <FlatList
      ref={flatListRef}
      data={episodes}
      keyExtractor={(item) => item.id.toString()}
      pagingEnabled
      snapToAlignment="start"
      decelerationRate="fast"
      showsVerticalScrollIndicator={false}
      renderItem={({ item, index }) => (
        <View style={{ height }}>
          <VideoScreen
            episodeId={item.id}
            episodePlayback={playbackData[item.id]}
            episodes={episodes as any}
            isActive={index === activeIndex}
            currentEpisodeNumber={index + 1}
            episodesLength={episodes.length}
            onSelectEpisode={handleSelectEpisode}
            cachedStream={streamCache[item.id]}
            onCacheStream={handleCacheStream}
            onRefreshEpisodes={refreshEpisodes}
          />
        </View>
      )}
      onViewableItemsChanged={onViewableItemsChanged.current}
      viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
      getItemLayout={(_, i) => ({
        length: height,
        offset: height * i,
        index: i,
      })}
      initialNumToRender={2}
      windowSize={3}
      removeClippedSubviews
    />
  );
};

export default VideoFeedScreen;
