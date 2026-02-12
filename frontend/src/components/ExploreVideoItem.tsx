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
import { Show } from '../types/types';
import { useNavigation } from '@react-navigation/native';
import { trackEvent } from '../services/posthog';
import { getTrailerStream, toggleTrailerLike } from '../api/trailer';
import { reserveShowApi } from '../api/home';
import { deleteReservedShows } from '../api/mylist';
import { useTranslation } from 'react-i18next';
import { buildSmartShareUrl } from '../utils/deeplink';
import { useCacheScope } from '../hooks/useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';

import ShareIcon from '@assets/exploreScreen/ShareIcon.svg';
import LikeIcon from '@assets/exploreScreen/LikeIcon.svg';
import FilledLikeIcon from '@assets/exploreScreen/FilledLikeIcon.svg';
import PlayIcon from '@assets/videoPlayer/Play.svg';
import PauseIcon from '@assets/videoPlayer/Pause.svg';
import WatchShow from '@assets/exploreScreen/WatchShowIcon.svg';
import ReserveIcon from '@assets/homeScreen/ReserveButton.svg';

const { height } = Dimensions.get('window');

interface ExploreVideoItemProps {
  show: Show;
  index: number;
  activeIndex: number;
  isActive: boolean;
  isFocused: boolean;
  onLikeUpdate?: (trailerId: number, isLiked: boolean) => void;
  onReserveUpdate?: (showId: number, isReserved: boolean) => void;
}

const ExploreVideoItem: React.FC<ExploreVideoItemProps> = ({
  show,
  index,
  activeIndex,
  isActive,
  isFocused,
  onLikeUpdate,
  onReserveUpdate,
}) => {
  const insets = useSafeAreaInsets();
  const tabBarHeight = scaleSize(70);
  const safeHeight = height - insets.top - tabBarHeight;
  const navigation = useNavigation();
  const { t } = useTranslation();
  const cacheScope = useCacheScope();

  const [isLiked, setIsLiked] = useState(false);
  const [isReserved, setIsReserved] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [hasStartedPlaying, setHasStartedPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showPauseIcon, setShowPauseIcon] = useState(false);
  const [isLoadingWatchShow, setIsLoadingWatchShow] = useState(false);
  const pauseIconTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // ExploreScreen ONLY shows trailers (no episodes)
  // Shows without trailers are filtered out in ExploreScreen
  const trailer = show.trailers && show.trailers.length > 0 ? show.trailers[0] : null;

  useEffect(() => {
    if (trailer?.is_liked !== undefined) {
      setIsLiked(trailer.is_liked);
    }
  }, [trailer?.id, trailer?.is_liked]);

  useEffect(() => {
    if (show.is_reserved !== undefined) {
      setIsReserved(show.is_reserved);
    }
  }, [show.id, show.is_reserved]);

  // Initialize video player immediately to prevent useEvent errors
  const player = useVideoPlayer('', (player) => {
    player.loop = true;
    player.muted = false;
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
    if (!player || !streamUrl) return;

    try {
      if (isActive && isFocused && status === 'readyToPlay' && !hasStartedPlaying) {
        player.muted = false;
        setIsPaused(false);
        player.play();
        setHasStartedPlaying(true);
      } else if (!isActive || !isFocused) {
        if (player.playing) {
          player.pause();
        }
        setHasStartedPlaying(false);
        setIsPaused(false);
      }
    } catch (error) {
      console.log('Player operation failed:', error);
    }
  }, [isActive, isFocused, player, streamUrl, status, hasStartedPlaying]);

  useEffect(() => {
    return () => {
      try {
        if (player && player.playing) {
          player.pause();
        }
      } catch (error) {
        console.log('Player cleanup skipped (already released)');
      }
    };
  }, [player]);

  useEffect(() => {
    if (!isActive || !isFocused) {
      setIsLoadingWatchShow(false);
    }
  }, [isActive, isFocused]);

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
        try {
          await player.replaceAsync(streamUrl);
        } catch (playerError) {
          console.log('Player replaceAsync failed (player may be released):', playerError);
        }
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

  const handleReservePress = async () => {
    if (!show.is_coming_soon) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const newIsReserved = !isReserved;
    setIsReserved(newIsReserved);
    onReserveUpdate?.(show.id, newIsReserved);

    try {
      if (newIsReserved) {
        await reserveShowApi(show.id);
        await trackEvent('explore_reserve_toggled', {
          show_id: show.id,
          show_title: show.title,
          action: 'reserve',
          content_type: 'trailer',
        });
        // Invalidate MyList cache
        await myListCacheService.invalidateReserved(cacheScope);
      } else {
        await deleteReservedShows([show.id]);
        await trackEvent('explore_reserve_toggled', {
          show_id: show.id,
          show_title: show.title,
          action: 'unreserve',
          content_type: 'trailer',
        });
        // Invalidate MyList cache
        await myListCacheService.invalidateReserved(cacheScope);
      }
    } catch (error) {
      setIsReserved(!newIsReserved);
      onReserveUpdate?.(show.id, !newIsReserved);
      console.error('Failed to toggle reservation:', error);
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
    if (isLoadingWatchShow) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsLoadingWatchShow(true);

    try {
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
        setIsLoadingWatchShow(false);
      }
    } catch (error) {
      console.error('Failed to navigate to show:', error);
      setIsLoadingWatchShow(false);
    }
  };

  const handleScreenTap = () => {
    if (showPauseIcon) {
      setShowPauseIcon(false);
      if (pauseIconTimeoutRef.current) {
        clearTimeout(pauseIconTimeoutRef.current);
      }
    } else {
      setShowPauseIcon(true);

      if (!isPaused) {
        if (pauseIconTimeoutRef.current) {
          clearTimeout(pauseIconTimeoutRef.current);
        }
        pauseIconTimeoutRef.current = setTimeout(() => {
          setShowPauseIcon(false);
        }, 3000);
      } else {
        if (pauseIconTimeoutRef.current) {
          clearTimeout(pauseIconTimeoutRef.current);
        }
        pauseIconTimeoutRef.current = setTimeout(() => {
          setShowPauseIcon(false);
        }, 3000);
      }
    }
  };

  const handleVideoPress = async () => {
    if (!player || !streamUrl) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      if (player.playing) {
        player.pause();
        setIsPaused(true);
        setShowPauseIcon(true);

        await trackEvent('explore_video_paused', {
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
    } catch (error) {
      console.log('Player control failed:', error);
    }
  };

  return (
    <View style={[styles.container, { height: safeHeight }]}>
      {/* Video Player */}
      <View style={StyleSheet.absoluteFill}>
        {player && streamUrl ? (
          <>
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              nativeControls={false}
              contentFit="cover"
            />

            <Pressable style={StyleSheet.absoluteFill} onPress={handleScreenTap} />

            {/* Pause/Play Icon Overlay */}
            {showPauseIcon && (
              <View style={styles.pauseIconContainer} pointerEvents="box-none">
                <Pressable onPress={handleVideoPress} style={styles.pauseIconBackground}>
                  {isPaused ? (
                    <PlayIcon width={scaleSize(60)} height={scaleSize(60)} fill="#fff" />
                  ) : (
                    <PauseIcon width={scaleSize(60)} height={scaleSize(60)} fill="#fff" />
                  )}
                </Pressable>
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
        {/* Show Title */}
        <View style={styles.titleRow}>
          <GlobalText style={styles.showTitle} numberOfLines={1}>
            {trailer?.title || show.title}
          </GlobalText>
        </View>

        {/* Description */}
        <GlobalText style={styles.description} numberOfLines={2}>
          {show.description}
        </GlobalText>

        {/* Reserve or Watch Show Button */}
        {show.is_coming_soon ? (
          <Pressable style={styles.watchButton} onPress={handleReservePress}>
            <ReserveIcon width={scaleSize(20)} height={scaleSize(20)} color="#fff" />
            <GlobalText style={styles.watchButtonText}>
              {isReserved ? t('overlay_controls.unreserve') : t('overlay_controls.reserve_now')}
            </GlobalText>
          </Pressable>
        ) : (
          <Pressable
            style={[styles.watchButton, isLoadingWatchShow && styles.watchButtonLoading]}
            onPress={handleWatchShowPress}
            disabled={isLoadingWatchShow}
          >
            {isLoadingWatchShow ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <WatchShow width={scaleSize(20)} height={scaleSize(20)} fill="#fff" />
            )}
            <GlobalText style={styles.watchButtonText}>
              {t('overlay_controls.watch_show')}
            </GlobalText>
          </Pressable>
        )}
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
  watchButtonLoading: {
    backgroundColor: '#666',
    opacity: 0.7,
  },
  watchButtonText: {
    ...typography.bodyText,
    color: '#fff',
    fontSize: scaleSize(14),
    fontWeight: '600',
  },
});

export default React.memo(ExploreVideoItem);
