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
  onRefreshEpisodes: () => Promise<void>;
  onModalStateChange: (hasModal: boolean) => void;
  onPinchStart?: () => void;
  onPinchEnd?: () => void;
  episodePlayback?: any;
  refreshPlaybackData: (episodeId: number) => Promise<void>;
  isLoadingEpisodes?: boolean;
  isLoadingPlayback?: boolean;
  isInitializing?: boolean;
  // Rewind seconds when arriving from notification tap
  rewindSeconds?: number;
  // Video cache functions (shared across all videos)
  getStreamData: (episodeId: number, languageCode?: string) => Promise<any>;
  getCachedStream: (episodeId: number) => any | null;
  getMetadata: (episodeId: number) => Promise<any>;
  getCachedMetadata: (episodeId: number) => any | null;
  prefetchNextEpisodes: (
    currentEpisodeId: number,
    allEpisodes: any[],
    count?: number,
    delayMs?: number
  ) => void;
  prefetchStreamForNextEpisode: (currentEpisodeId: number, allEpisodes: any[]) => Promise<void>;
  showBookmarkState: { showId: number; isBookmarked: boolean } | null;
  setShowBookmarkState: React.Dispatch<
    React.SetStateAction<{ showId: number; isBookmarked: boolean } | null>
  >;
}

const VideoFeedItem: React.FC<VideoFeedItemProps> = React.memo(
  ({
    episode,
    index,
    activeIndex,
    episodes,
    onSelectEpisode,
    onRefreshEpisodes,
    onModalStateChange,
    onPinchStart,
    onPinchEnd,
    episodePlayback,
    refreshPlaybackData,
    isLoadingEpisodes = false,
    isLoadingPlayback = false,
    isInitializing = false,
    rewindSeconds,
    getStreamData,
    getCachedStream,
    getMetadata,
    getCachedMetadata,
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
    showBookmarkState,
    setShowBookmarkState,
  }) => {
    const insets = useSafeAreaInsets();
    const safeHeight = height - insets.top - insets.bottom;
    // Don't mark as active during initialization to prevent showing loading state for wrong episode
    const isActive = !isInitializing && index === activeIndex;
    // Only the immediately next video should pre-warm its player (avoids OOM from multiple players)
    const isNextVideo = !isInitializing && index === activeIndex + 1;

    return (
      <View
        style={{
          height: safeHeight,
          backgroundColor: 'black',
          overflow: 'hidden',
        }}
      >
        <VideoScreen
          episodeId={episode.id}
          episodePlayback={episodePlayback}
          isActive={isActive}
          isNextVideo={isNextVideo}
          currentEpisodeNumber={episode?.episode_number || index + 1}
          episodesLength={episodes.length}
          episodes={episodes}
          onSelectEpisode={onSelectEpisode}
          onRefreshEpisodes={onRefreshEpisodes}
          refreshPlaybackData={refreshPlaybackData}
          onModalStateChange={onModalStateChange}
          onPinchStart={onPinchStart}
          onPinchEnd={onPinchEnd}
          isLoadingEpisodes={isLoadingEpisodes}
          isLoadingPlayback={isLoadingPlayback}
          rewindSeconds={rewindSeconds}
          getStreamData={getStreamData}
          getCachedStream={getCachedStream}
          getMetadata={getMetadata}
          getCachedMetadata={getCachedMetadata}
          prefetchNextEpisodes={prefetchNextEpisodes}
          prefetchStreamForNextEpisode={prefetchStreamForNextEpisode}
          showBookmarkState={showBookmarkState}
          setShowBookmarkState={setShowBookmarkState}
        />
      </View>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison for optimal re-render prevention
    return (
      prevProps.episode.id === nextProps.episode.id &&
      prevProps.index === nextProps.index &&
      prevProps.activeIndex === nextProps.activeIndex &&
      prevProps.episodePlayback === nextProps.episodePlayback &&
      prevProps.episodes.length === nextProps.episodes.length &&
      prevProps.isLoadingEpisodes === nextProps.isLoadingEpisodes &&
      prevProps.isLoadingPlayback === nextProps.isLoadingPlayback &&
      prevProps.isInitializing === nextProps.isInitializing &&
      prevProps.rewindSeconds === nextProps.rewindSeconds
    );
  }
);

VideoFeedItem.displayName = 'VideoFeedItem';

export default VideoFeedItem;
