import React, { useMemo } from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import VideoScreen from '../screens/VideoScreen';
import type { Episode } from '../hooks/useEpisodeData';
import { useFeedHeight } from '../contexts/FeedHeightContext';

/** Compute season-aware episode label.
 *  Multi-season: { season: "S1", position: "1/3" } → displayed as "S1 E. 1/3"
 *  Single-season: { position: "1/6" } → displayed as "E. 1/6"
 */
function getEpisodeLabel(
  episode: Episode,
  episodes: Episode[]
): { season?: string; position: string } {
  const seasonNum = episode.season_number;
  const hasMultipleSeasons = episodes.some(
    (e) => e.season_number !== undefined && e.season_number !== episodes[0]?.season_number
  );

  const seasonEpisodes =
    seasonNum !== undefined ? episodes.filter((e) => e.season_number === seasonNum) : episodes;

  const indexInSeason = seasonEpisodes.findIndex((e) => e.id === episode.id);
  const positionInSeason = (indexInSeason >= 0 ? indexInSeason : 0) + 1;
  const seasonTotal = seasonEpisodes.length;

  return {
    season: hasMultipleSeasons && seasonNum !== undefined ? `S${seasonNum}` : undefined,
    position: `${positionInSeason}/${seasonTotal}`,
  };
}

interface VideoFeedItemProps {
  episode: Episode;
  index: number;
  activeIndex: number;
  episodes: Episode[];
  onSelectEpisode: (episodeId: number) => void;
  onRefreshEpisodes: () => Promise<void>;
  markEpisodeUnlocked: (episodeId: number) => void;
  isPinchingShared?: SharedValue<boolean>;
  pinchAllowedShared?: SharedValue<boolean>;
  onVideoLoaded?: () => void;
  episodePlayback?: any;
  refreshPlaybackData: (episodeId: number) => Promise<void>;
  isLoadingEpisodes?: boolean;
  isLoadingPlayback?: boolean;
  isInitializing?: boolean;
  // Rewind seconds when arriving from notification tap
  rewindSeconds?: number;
  // Video cache functions (shared across all videos)
  getStreamData: (episodeId: number, languageCode?: string) => Promise<any>;
  getCachedStream: (episodeId: number, languageCode?: string) => any | null;
  setCachedStream: (episodeId: number, streamData: any, languageCode?: string) => void;
  getMetadata: (episodeId: number) => Promise<any>;
  getCachedMetadata: (episodeId: number) => any | null;
  prefetchNextEpisodes: (
    currentEpisodeId: number,
    allEpisodes: any[],
    count?: number,
    delayMs?: number
  ) => void;
  prefetchStreamForNextEpisode: (
    currentEpisodeId: number,
    allEpisodes: any[],
    languageCode?: string
  ) => Promise<void>;
  showBookmarkState: { showId: number; isBookmarked: boolean } | null;
  setShowBookmarkState: React.Dispatch<
    React.SetStateAction<{ showId: number; isBookmarked: boolean } | null>
  >;
  onVideoComplete?: (nextEpisodeId: number) => void;
}

const VideoFeedItem: React.FC<VideoFeedItemProps> = React.memo(
  ({
    episode,
    index,
    activeIndex,
    episodes,
    onSelectEpisode,
    onRefreshEpisodes,
    markEpisodeUnlocked,
    isPinchingShared,
    pinchAllowedShared,
    onVideoLoaded,
    episodePlayback,
    refreshPlaybackData,
    isLoadingEpisodes = false,
    isLoadingPlayback = false,
    isInitializing = false,
    rewindSeconds,
    getStreamData,
    getCachedStream,
    setCachedStream,
    getMetadata,
    getCachedMetadata,
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
    showBookmarkState,
    setShowBookmarkState,
    onVideoComplete,
  }) => {
    const safeHeight = useFeedHeight();
    // Don't mark as active during initialization to prevent showing loading state for wrong episode
    const isActive = !isInitializing && index === activeIndex;
    // Only the immediately next video should pre-warm its player (avoids OOM from multiple players)
    const isNextVideo = !isInitializing && index === activeIndex + 1;

    const { season: seasonPrefix, position: episodePosition } = useMemo(
      () => getEpisodeLabel(episode, episodes),
      [episode, episodes]
    );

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
          currentEpisodeNumber={episode.episode_number}
          seasonPrefix={seasonPrefix}
          episodePosition={episodePosition}
          episodes={episodes}
          onSelectEpisode={onSelectEpisode}
          onRefreshEpisodes={onRefreshEpisodes}
          markEpisodeUnlocked={markEpisodeUnlocked}
          refreshPlaybackData={refreshPlaybackData}
          isPinchingShared={isPinchingShared}
          pinchAllowedShared={pinchAllowedShared}
          onVideoLoaded={isActive ? onVideoLoaded : undefined}
          isLoadingEpisodes={isLoadingEpisodes}
          isLoadingPlayback={isLoadingPlayback}
          rewindSeconds={rewindSeconds}
          getStreamData={getStreamData}
          getCachedStream={getCachedStream}
          setCachedStream={setCachedStream}
          getMetadata={getMetadata}
          getCachedMetadata={getCachedMetadata}
          prefetchNextEpisodes={prefetchNextEpisodes}
          prefetchStreamForNextEpisode={prefetchStreamForNextEpisode}
          showBookmarkState={showBookmarkState}
          setShowBookmarkState={setShowBookmarkState}
          onVideoComplete={onVideoComplete}
        />
      </View>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison for optimal re-render prevention
    return (
      prevProps.episode.id === nextProps.episode.id &&
      prevProps.episode.locked === nextProps.episode.locked &&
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
