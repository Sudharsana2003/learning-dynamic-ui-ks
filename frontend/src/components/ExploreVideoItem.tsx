import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, Dimensions, Pressable, ActivityIndicator, Share } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlobalText from './common/GlobalText';
import { useVideoPlayer } from 'expo-video';
import { useEvent } from 'expo';
import { VideoView } from 'expo-video';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Show, Trailer, Episode } from '../types/types';
import { useNavigation } from '@react-navigation/native';
import { trackEvent } from '../services/posthog';
import { getVideoStream } from '../api/video';
import { getTrailerStream, toggleTrailerLike } from '../api/trailer';
import { useTranslation } from 'react-i18next';
import { buildSmartShareUrl } from '../utils/deeplink';

import ShareIcon from '@assets/exploreScreen/ShareIcon.svg';
import LikeIcon from '@assets/exploreScreen/LikeIcon.svg';
import FilledLikeIcon from '@assets/exploreScreen/FilledLikeIcon.svg';
import PlayIcon from '@assets/videoPlayer/Play.svg';
import PauseIcon from '@assets/videoPlayer/Pause.svg';
import WatchShow from '@assets/exploreScreen/WatchShowIcon.svg';

const { height } = Dimensions.get('window');

interface ExploreVideoItemProps {
  show: Show;
  index: number;
  activeIndex: number;
  isActive: boolean;
  onLikeUpdate?: (trailerId: number, isLiked: boolean) => void;
}

const ExploreVideoItem: React.FC<ExploreVideoItemProps> = ({
  show,
  index,
  activeIndex,
  isActive,
  onLikeUpdate,
}) => {
  const insets = useSafeAreaInsets();
  const tabBarHeight = scaleSize(70);
  const safeHeight = height - insets.top - tabBarHeight;
  const navigation = useNavigation();
  const { t } = useTranslation();

  const [isLiked, setIsLiked] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [hasStartedPlaying, setHasStartedPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showPauseIcon, setShowPauseIcon] = useState(false);
  const pauseIconTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // ExploreScreen ONLY shows trailers (no episodes)
  // Shows without trailers are filtered out in ExploreScreen
  const trailer = show.trailers && show.trailers.length > 0 ? show.trailers[0] : null;

  useEffect(() => {
    if (trailer?.is_liked !== undefined) {
      setIsLiked(trailer.is_liked);
    }
  }, [trailer?.id, trailer?.is_liked]);

  // Initialize video player immediately to prevent useEvent errors
  const player = useVideoPlayer('', (player) => {
    player.loop = true;
    player.muted = true; // Start muted for autoplay
  });

  // Track playback status
  const { status } = useEvent(player, 'statusChange', { status: player?.status || 'idle' });

  // Load stream URL when active
  useEffect(() => {
    if (isActive && trailer && !streamUrl && !isLoadingStream) {
      loadStreamUrl();
    }
  }, [isActive, trailer, streamUrl, isLoadingStream]);

  // Play/pause based on active state
  useEffect(() => {
    if (player && streamUrl) {
      if (isActive && status === 'readyToPlay' && !hasStartedPlaying) {
        player.play();
        setHasStartedPlaying(true);
      } else if (!isActive && player.playing) {
        player.pause();
        setHasStartedPlaying(false);
      }
    }
  }, [isActive, player, streamUrl, status, hasStartedPlaying]);

  const loadStreamUrl = async () => {
    if (!trailer || !player) return;

    setIsLoadingStream(true);
    try {
      // Fetch trailer stream URL (ExploreScreen only shows trailers)
      const response = await getTrailerStream({
        trailer_id: trailer.id,
      });
      const streamUrl = response.data?.stream_url;

      console.log('Explore trailer stream URL loaded:', !!streamUrl);

      if (streamUrl) {
        setStreamUrl(streamUrl);
        await player.replaceAsync(streamUrl);
      } else {
        console.error('No stream URL in trailer response');
      }
    } catch (error) {
      console.error('Failed to load stream:', error);
    } finally {
      setIsLoadingStream(false);
    }
  };

  const handleLikePress = async () => {
    if (!trailer) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const newIsLiked = !isLiked;
    setIsLiked(newIsLiked);

    try {
      const response = await toggleTrailerLike(trailer.id);

      if (response.data) {
        setIsLiked(response.data.is_liked);
        onLikeUpdate?.(trailer.id, response.data.is_liked);
      }

      await trackEvent('explore_like_toggled', {
        show_id: show.id,
        show_title: show.title,
        trailer_id: trailer.id,
        is_liked: response.data?.is_liked ?? newIsLiked,
        content_type: 'trailer',
      });
    } catch (error) {
      setIsLiked(!newIsLiked);
      console.error('Failed to toggle like:', error);
    }
  };

  const handleSharePress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      if (!trailer) return;
      const deepLink = buildSmartShareUrl('trailer', { trailerId: trailer.id });
      const shareMessage = `🎬 ${show.title}\n\n${show.description || 'Watch this amazing show on Kadhai Shorts!'}\n\n${deepLink}`;

      await Share.share({
        message: shareMessage,
        title: show.title,
      });

      await trackEvent('explore_share_initiated', {
        show_id: show.id,
        show_title: show.title,
        trailer_id: trailer.id,
        content_type: 'trailer',
        deep_link: deepLink,
      });
    } catch (error) {
      console.error('Share failed:', error);
    }
  };

  const handleWatchShowPress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    let firstEpisode = null;

    if (
      (show as any).seasons &&
      Array.isArray((show as any).seasons) &&
      (show as any).seasons.length > 0
    ) {
      const firstSeason = (show as any).seasons[0];
      if (firstSeason.episodes && firstSeason.episodes.length > 0) {
        firstEpisode = firstSeason.episodes[0];
      }
    }

    if (!firstEpisode && show.episodes && show.episodes.length > 0) {
      firstEpisode = show.episodes[0];
    }

    const hasEpisodes = !!firstEpisode;

    await trackEvent('explore_watch_show_clicked', {
      show_id: show.id,
      show_title: show.title,
      content_type: 'trailer',
      has_episodes: hasEpisodes,
    });

    if (firstEpisode) {
      (navigation as any).navigate('VideoFeedScreen', {
        showId: show.id,
        episodeId: firstEpisode.id,
      });
    } else {
      // No episodes available - show has trailers but no episodes yet
      console.log('No episodes available for show:', show.id);
    }
  };

  const handleVideoPress = async () => {
    if (!player || !streamUrl) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (player.playing) {
      player.pause();
      setIsPaused(true);
      setShowPauseIcon(true);

      await trackEvent('explore_video_paused', {
        show_id: show.id,
        show_title: show.title,
        content_type: 'trailer',
      });
    } else {
      player.play();
      setIsPaused(false);
      setShowPauseIcon(true);

      await trackEvent('explore_video_resumed', {
        show_id: show.id,
        show_title: show.title,
        content_type: 'trailer',
      });

      if (pauseIconTimeoutRef.current) {
        clearTimeout(pauseIconTimeoutRef.current);
      }
      pauseIconTimeoutRef.current = setTimeout(() => {
        setShowPauseIcon(false);
      }, 3000);
    }
  };

  const isNew = () => {
    // Check if show was created in the last 7 days
    const createdDate = new Date(show.created_at);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return createdDate > weekAgo;
  };

  return (
    <View style={[styles.container, { height: safeHeight }]}>
      {/* Video Player */}
      <View style={StyleSheet.absoluteFill}>
        {player && streamUrl ? (
          <>
            <Pressable onPress={handleVideoPress} style={StyleSheet.absoluteFill}>
              <VideoView
                player={player}
                style={StyleSheet.absoluteFill}
                nativeControls={false}
                contentFit="cover"
              />
            </Pressable>

            {/* Pause/Play Icon Overlay */}
            {showPauseIcon && (
              <View style={styles.pauseIconContainer}>
                <View style={styles.pauseIconBackground}>
                  {isPaused ? (
                    <PlayIcon width={scaleSize(48)} height={scaleSize(48)} fill="#fff" />
                  ) : (
                    <PauseIcon width={scaleSize(48)} height={scaleSize(48)} fill="#fff" />
                  )}
                </View>
              </View>
            )}
          </>
        ) : (
          <View style={styles.loadingContainer}>
            {show.thumbnail ? (
              <View style={StyleSheet.absoluteFill}>
                {/* Placeholder thumbnail could go here */}
              </View>
            ) : null}
            {isLoadingStream && <ActivityIndicator size="large" color="#fff" />}
          </View>
        )}
      </View>

      {/* Gradient Overlay */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.7)', 'rgba(0,0,0,0.9)']}
        locations={[0.5, 0.8, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Right Side Action Icons */}
      <View style={styles.rightActions}>
        <Pressable onPress={handleLikePress} style={styles.actionButton}>
          {isLiked ? (
            <FilledLikeIcon width={scaleSize(32)} height={scaleSize(32)} />
          ) : (
            <LikeIcon width={scaleSize(32)} height={scaleSize(32)} />
          )}
          <GlobalText style={styles.actionText}>
            {isLiked ? t('overlay_controls.liked') : t('overlay_controls.like')}
          </GlobalText>
        </Pressable>

        <Pressable onPress={handleSharePress} style={styles.actionButton}>
          <ShareIcon width={scaleSize(32)} height={scaleSize(32)} />
          <GlobalText style={styles.actionText}>{t('overlay_controls.share')}</GlobalText>
        </Pressable>
      </View>

      {/* Bottom Info Section */}
      <View style={styles.bottomInfo}>
        {/* Show Title and New Badge */}
        <View style={styles.titleRow}>
          <GlobalText style={styles.showTitle} numberOfLines={1}>
            {trailer?.title || show.title}
          </GlobalText>
          {isNew() && (
            <View style={styles.newBadge}>
              <GlobalText style={styles.newBadgeText}>New</GlobalText>
            </View>
          )}
        </View>

        {/* Description */}
        <GlobalText style={styles.description} numberOfLines={2}>
          {show.description}
        </GlobalText>

        {/* Watch Show Button */}
        <Pressable style={styles.watchButton} onPress={handleWatchShowPress}>
          <WatchShow width={scaleSize(20)} height={scaleSize(20)} fill="#fff" />
          <GlobalText style={styles.watchButtonText}>{t('overlay_controls.watch_show')}</GlobalText>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#000',
    width: '100%',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  pauseIconContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'none',
  },
  pauseIconBackground: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightActions: {
    position: 'absolute',
    right: scaleSize(16),
    bottom: scaleSize(240), // Raised to avoid overlapping with bottom content and tab bar
    gap: scaleSize(24),
    zIndex: 10,
  },
  actionButton: {
    alignItems: 'center',
    gap: scaleSize(4),
  },
  actionText: {
    ...typography.caption,
    color: '#fff',
    fontSize: scaleSize(12),
  },
  bottomInfo: {
    position: 'absolute',
    bottom: 0,
    left: scaleSize(16),
    right: scaleSize(16),
    paddingBottom: scaleSize(60), // Extra padding to account for tab bar
    zIndex: 10,
    width: '90%',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(8),
    marginBottom: scaleSize(8),
  },
  showTitle: {
    ...typography.heading2,
    color: '#fff',
    fontSize: scaleSize(18),
    fontWeight: '700',
    flex: 1,
  },
  newBadge: {
    backgroundColor: '#E50914',
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(4),
    borderRadius: scaleSize(4),
  },
  newBadgeText: {
    ...typography.caption,
    color: '#fff',
    fontSize: scaleSize(10),
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  description: {
    ...typography.bodyText,
    color: '#CCCCCC',
    fontSize: scaleSize(13),
    lineHeight: scaleSize(18),
    marginBottom: scaleSize(12),
  },
  watchButton: {
    backgroundColor: '#CF2E4E',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(24),
    borderRadius: scaleSize(8),
    gap: scaleSize(8),
    alignSelf: 'flex-start',
    width: '100%',
  },
  watchButtonText: {
    ...typography.bodyText,
    color: '#fff',
    fontSize: scaleSize(14),
    fontWeight: '600',
  },
});

export default React.memo(ExploreVideoItem);
