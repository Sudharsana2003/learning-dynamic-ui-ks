import React, { useEffect, useState, useRef } from "react";
import { View, FlatList, Dimensions, ViewToken } from "react-native";
import VideoScreen from "./VideoScreen";
import apiClient from "../api/apiClient";
import { useRoute } from "@react-navigation/native";

const { height } = Dimensions.get("window");

// Define episode type
type Episode = {
  id: number;
  name: string;
};

type PlaybackData = {
  [episodeId: number]: any;
};

type StreamCache = {
  [episodeId: number]: any; // stream_data per episode
};

type RouteParams = {
  showId: number;
};

const VideoFeedScreen: React.FC = () => {
  const route = useRoute();
  const { showId } = route.params as RouteParams;  
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [playbackData, setPlaybackData] = useState<PlaybackData>({});
  const [activeIndex, setActiveIndex] = useState(0);

  // NEW: cache for stream_data keyed by episodeId
  const [streamCache, setStreamCache] = useState<StreamCache>({});

  const flatListRef = useRef<FlatList<Episode>>(null);

  useEffect(() => {
    if (!showId) return;
    apiClient
      .get(`user_progress/show/${showId}/episodes/`)
      .then((res) => setEpisodes(res.data))
      .catch(() => setEpisodes([]));
  }, [showId]);

  // Fetch playback data for visible episode
  useEffect(() => {
    if (episodes.length === 0) return;
    const episodeId = episodes[activeIndex]?.id;
    if (!episodeId) return;
    apiClient
      .get(`user_progress/video/playback/${episodeId}/`)
      .then((res) =>
        setPlaybackData((prev) => ({
          ...prev,
          [episodeId]: res.data,
        }))
      );
  }, [episodes, activeIndex]);

  const onViewableItemsChanged = useRef(
    (info: { viewableItems: ViewToken<Episode>[]; changed: ViewToken<Episode>[] }) => {
      if (info.viewableItems.length > 0 && info.viewableItems[0].index !== undefined) {
        setActiveIndex(info.viewableItems[0].index!);
      }
    }
  );

  // NEW: allow selecting an episode from the EpisodesModal
  const handleSelectEpisode = (episodeId: number) => {
    const index = episodes.findIndex((e) => e.id === episodeId);
    if (index >= 0) {
      // Scroll and set active index; this will trigger playback fetch + stream
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setActiveIndex(index);
    }
  };

  // NEW: expose a setter to store stream_data in cache
  const handleCacheStream = (episodeId: number, streamData: any) => {
    setStreamCache((prev) => (prev[episodeId] ? prev : { ...prev, [episodeId]: streamData }));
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
            episodes={episodes}
            isActive={index === activeIndex}
            currentEpisodeNumber={index + 1}
            episodesLength={episodes.length}
            onSelectEpisode={handleSelectEpisode}
            // pass cached stream_data for this episode if present
            cachedStream={streamCache[item.id]}
            onCacheStream={handleCacheStream}
          />
        </View>
      )}
      onViewableItemsChanged={onViewableItemsChanged.current}
      viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
      getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
      initialNumToRender={2}
      windowSize={3}
      removeClippedSubviews
    />
  );
};

export default VideoFeedScreen;
