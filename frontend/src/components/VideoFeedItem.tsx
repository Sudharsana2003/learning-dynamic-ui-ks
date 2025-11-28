import React from 'react';
import { View, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import VideoScreen from '../screens/VideoScreen';
import type { Episode } from '../hooks/useEpisodeData';

const { height } = Dimensions.get('window');

interface VideoFeedItemProps {
  episode: Episode;
  index: number;
  activeIndex: number;
  episodes: Episode[];
  onSelectEpisode: (episodeId: number) => void;
  cachedStream: any;
  onCacheStream: (episodeId: number, streamData: any) => void;
  onRefreshEpisodes: () => Promise<void>;
  getValidStreamData: (episodeId: number) => Promise<any>;
  onModalStateChange: (hasModal: boolean) => void;
  episodePlayback?: any;
  refreshPlaybackData: (episodeId: number) => Promise<void>;
  isLoadingEpisodes?: boolean;
  isLoadingPlayback?: boolean;
}

const VideoFeedItem: React.FC<VideoFeedItemProps> = React.memo(({
  episode,
  index,
  activeIndex,
  episodes,
  onSelectEpisode,
  cachedStream,
  onCacheStream,
  onRefreshEpisodes,
  getValidStreamData,
  onModalStateChange,
  episodePlayback,
  refreshPlaybackData,
  isLoadingEpisodes = false,
  isLoadingPlayback = false,
}) => {
  const insets = useSafeAreaInsets();
  const safeHeight = height - insets.top - insets.bottom;
  const isActive = index === activeIndex;

  return (
    <View style={{ 
      height: safeHeight, 
      backgroundColor: 'black', 
      overflow: 'hidden' 
    }}>
      <VideoScreen
        episodeId={episode.id}
        episodePlayback={episodePlayback}
        isActive={isActive}
        currentEpisodeNumber={index + 1}
        episodesLength={episodes.length}
        episodes={episodes}
        onSelectEpisode={onSelectEpisode}
        cachedStream={cachedStream}
        onCacheStream={onCacheStream}
        onRefreshEpisodes={onRefreshEpisodes}
        refreshPlaybackData={refreshPlaybackData}
        getValidStreamData={getValidStreamData}
        onModalStateChange={onModalStateChange}
        isLoadingEpisodes={isLoadingEpisodes}
        isLoadingPlayback={isLoadingPlayback}
      />
    </View>
  );
}, (prevProps, nextProps) => {
  // Custom comparison for optimal re-render prevention
  return (
    prevProps.episode.id === nextProps.episode.id &&
    prevProps.index === nextProps.index &&
    prevProps.activeIndex === nextProps.activeIndex &&
    prevProps.cachedStream === nextProps.cachedStream &&
    prevProps.episodePlayback === nextProps.episodePlayback &&
    prevProps.episodes.length === nextProps.episodes.length &&
    prevProps.isLoadingEpisodes === nextProps.isLoadingEpisodes &&
    prevProps.isLoadingPlayback === nextProps.isLoadingPlayback
  );
});

VideoFeedItem.displayName = 'VideoFeedItem';

export default VideoFeedItem;