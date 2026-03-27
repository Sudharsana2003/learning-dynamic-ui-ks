import React, { useEffect } from 'react';
import { useState, useRef } from 'react';
import {
  View,
  TouchableWithoutFeedback,
  Dimensions,
  Image,
  ActivityIndicator,
  Pressable,
  LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';
import GlobalText from '../common/GlobalText';
import { useTranslation } from 'react-i18next';
import PlayIcon from '@assets/videoPlayer/Play.svg';
import PauseIcon from '@assets/videoPlayer/Pause.svg';
import PlaylistIcon from '@assets/videoPlayer/episodPlayIcon.svg';
import { VideoView } from 'expo-video';
import { typography } from 'theme/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFeedHeight } from '../../contexts/FeedHeightContext';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../../contexts/ThemeContext';

const { width, height } = Dimensions.get('window');

interface VideoPlayerWrapperProps {
  player: any;
  isPlaying: boolean;
  togglePlayback: () => void;
  episodeTitle: string;
  episodePosition?: string;
  thumbnailUrl?: string;
  wordArtUrl?: string;
  showTitle?: string;
  showThumbnailOverlay?: boolean;
  duration?: number;
  suppressPlayButton?: boolean;
  showLoader?: boolean;
  forceShowPlay?: boolean;
  onZoomChange?: (isZoomed: boolean) => void;
  initialZoomed?: boolean;
  showOverlayUI?: boolean;
  onScreenTap?: () => void;
  onTitlePress?: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  videoWidth?: number;
  videoHeight?: number;
  isPinchingShared?: SharedValue<boolean>;
  pinchAllowedShared?: SharedValue<boolean>;
  pinchEnabled?: boolean;
  holdTo2xSpeedEnabled?: boolean;
}

const VideoPlayerWrapper: React.FC<VideoPlayerWrapperProps> = ({
  player,
  isPlaying,
  togglePlayback,
  episodeTitle,
  episodePosition,
  thumbnailUrl,
  wordArtUrl,
  showTitle,
  showThumbnailOverlay = false,
  suppressPlayButton = false,
  showLoader = false,
  forceShowPlay = false,
  onZoomChange,
  initialZoomed = false,
  showOverlayUI = true,
  onScreenTap,
  onTitlePress,
  onLayout,
  videoWidth = 1080,
  videoHeight = 1920,
  isPinchingShared,
  pinchAllowedShared,
  pinchEnabled = false,
  holdTo2xSpeedEnabled = false,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const feedHeight = useFeedHeight();
  const { colors } = useTheme();

  const videoAspect = videoWidth / videoHeight;
  const containerAspect = width / feedHeight;
  const scaleForCover =
    videoAspect > containerAspect ? videoAspect / containerAspect : containerAspect / videoAspect;

  const effectiveInitialZoomed = pinchEnabled ? initialZoomed : true;
  const [isZoomed, setIsZoomed] = useState(effectiveInitialZoomed);
  const zoomScale = useSharedValue(effectiveInitialZoomed ? scaleForCover : 1);
  const lastScale = useRef(effectiveInitialZoomed ? scaleForCover : 1);

  // Sync with context when preference changes from another episode
  useEffect(() => {
    const target = pinchEnabled ? (initialZoomed ? scaleForCover : 1) : scaleForCover;
    const newZoomed = pinchEnabled ? initialZoomed : true;
    if (newZoomed !== isZoomed) {
      setIsZoomed(newZoomed);
      zoomScale.value = withSpring(target, { damping: 20, stiffness: 300, mass: 0.5 });
      lastScale.current = target;
    }
  }, [initialZoomed, pinchEnabled]);

  useEffect(() => {
    lastScale.current = isZoomed ? scaleForCover : 1;
  }, [isZoomed, scaleForCover]);

  // Debounced play icon: only show the play icon if pause persists
  const [showPlayDebounced, setShowPlayDebounced] = useState(false);
  const [isLongPressSpeedActive, setIsLongPressSpeedActive] = useState(false);
  const playDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const originalPlaybackRateRef = useRef<number>(1);
  const lastTapTimeRef = useRef<number>(0);

  const overlayUIStyle = {
    opacity: showOverlayUI ? 1 : 0,
  } as const;

  useEffect(() => {
    // If loader or suppression or thumbnail overlay is active, never show play
    if (showLoader || suppressPlayButton || showThumbnailOverlay) {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
      setShowPlayDebounced(false);
      return;
    }

    // If playing, hide immediately
    if (isPlaying) {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
      setShowPlayDebounced(false);
      return;
    }

    // If paused, set a debounce before showing play icon
    if (!isPlaying) {
      if (playDebounceRef.current) clearTimeout(playDebounceRef.current);
      // If caller explicitly requests immediate play icon (user pause), skip debounce
      if (forceShowPlay) {
        setShowPlayDebounced(true);
      } else {
        playDebounceRef.current = setTimeout(() => {
          setShowPlayDebounced(true);
          playDebounceRef.current = null;
        }, 600); // 600ms threshold
      }
    }

    return () => {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
    };
  }, [isPlaying, showLoader, suppressPlayButton, showThumbnailOverlay, forceShowPlay]);

  const handleZoomStateChange = (newZoomState: boolean) => {
    setIsZoomed(newZoomState);
    onZoomChange?.(newZoomState);
  };

  const pinchGesture = pinchEnabled
    ? Gesture.Pinch()
        .onBegin(() => {
          'worklet';
          // Block pinch until the active video has loaded
          if (pinchAllowedShared && !pinchAllowedShared.value) return;
          // Set UI-thread gate immediately (zero latency)
          if (isPinchingShared) isPinchingShared.value = true;
        })
        .onUpdate((event) => {
          const clampedScale = Math.max(
            1.0,
            Math.min(scaleForCover, event.scale * lastScale.current)
          );
          zoomScale.value = clampedScale;
        })
        .onEnd(() => {
          'worklet';
          const currentScale = zoomScale.value;

          const threshold = 1 + (scaleForCover - 1) / 2;
          const targetScale = currentScale > threshold ? scaleForCover : 1.0;

          lastScale.current = targetScale;

          const newZoomState = targetScale > 1.0;

          zoomScale.value = withSpring(targetScale, {
            damping: 20,
            stiffness: 300,
            mass: 0.5,
          });

          runOnJS(handleZoomStateChange)(newZoomState);
        })
        .onFinalize(() => {
          'worklet';
          // Clear UI-thread gate
          if (isPinchingShared) isPinchingShared.value = false;
        })
    : Gesture.Pinch().enabled(false); // no-op when pinch is disabled

  const SEEKBAR_HEIGHT = 3;
  const seekerBottom = insets.bottom;
  const titleBottomPosition = seekerBottom + SEEKBAR_HEIGHT + 16; // 16px gap above seekbar

  // Validate player is in a usable state and has content before rendering
  // Note: expo-video player doesn't expose source property directly
  // We validate based on player existence and stream data availability
  const isPlayerValid = player && typeof player.play === 'function';

  const showPauseIcon =
    isPlaying && showOverlayUI && !showLoader && !suppressPlayButton && !showThumbnailOverlay;
  const handlePressIn = () => {
    if (!holdTo2xSpeedEnabled || !player || !isPlaying || typeof player.playbackRate !== 'number')
      return;
    // Start long-press timer
    longPressTimerRef.current = setTimeout(() => {
      try {
        originalPlaybackRateRef.current = player.playbackRate || 1;
        player.playbackRate = 2.0;
        setIsLongPressSpeedActive(true);
      } catch {}
    }, 500); // 500ms = long press threshold
  };

  const handlePressOut = () => {
    // Cancel pending long press
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    // Restore speed if it was changed
    try {
      if (player && isLongPressSpeedActive) {
        player.playbackRate = originalPlaybackRateRef.current || 1;
      }
    } catch {}
    setIsLongPressSpeedActive(false);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zoomScale.value }],
  }));

  return (
    <GestureDetector gesture={pinchGesture}>
      <View style={{ flex: 1 }}>
        <Animated.View
          style={[
            {
              flex: 1,
            },
            animatedStyle,
          ]}
        >
          {isPlayerValid && (
            <VideoView
              style={{
                width: width,
                height: '100%',
                backgroundColor: 'black',
                alignSelf: 'center',
              }}
              player={player}
              nativeControls={false}
              contentFit="contain"
            />
          )}

          {/* Thumbnail overlay for locked videos */}
          {showThumbnailOverlay && thumbnailUrl && (
            <>
              <Image
                source={{ uri: thumbnailUrl }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: width,
                  height: height,
                  zIndex: 5, // Lower than touch overlay but above video
                }}
                resizeMode="cover"
              />
              {/* Dark overlay to make content more visible */}
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: width,
                  height: height,
                  zIndex: 6, // Above thumbnail but below touch overlay
                }}
              />
            </>
          )}

          <Pressable
            onLayout={onLayout}
            onPressIn={() => {
              handlePressIn();
            }}
            onPressOut={handlePressOut}
            onPress={() => {
              // Debounce rapid taps to prevent overlay flickering
              const now = Date.now();
              if (now - lastTapTimeRef.current < 300) {
                return; // Ignore taps within 300ms
              }
              lastTapTimeRef.current = now;
              onScreenTap?.();
            }}
            delayLongPress={500}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 15,
            }}
          >
            <View style={{ width: '100%', height: '100%' }}>
              {isLongPressSpeedActive && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: insets.top + height * 0.06,
                    alignSelf: 'center',

                    //backgroundColor: '#5C5C5C',
                    width: 150,
                    height: 25,

                    borderRadius: 5,
                    backgroundColor: 'rgba(92, 92, 92, 0.6)',
                    shadowColor: '#000',
                    shadowOpacity: 0.2,
                    shadowRadius: 6,
                    shadowOffset: { width: 0, height: 2 },

                    paddingTop: 4,
                    paddingBottom: 4,
                    paddingLeft: 6,
                    paddingRight: 6,

                    justifyContent: 'center',
                    alignItems: 'center',

                    zIndex: 50,
                  }}
                >
                  <GlobalText
                    style={{
                      color: '#FFFFFF',
                      fontSize: 12,
                      fontWeight: '600',
                      lineHeight: 16,
                    }}
                  >
                    {t('video_player.speed_playing', '>> 2.0x Speed Playing')}
                  </GlobalText>
                </View>
              )}

              {/* Show loader overlay during quality changes or explicit loader requests */}
              {showLoader && (
                <View
                  style={{
                    position: 'absolute',
                    top: height / 2 - 16,
                    left: width / 2 - 16,
                  }}
                >
                  <ActivityIndicator size="large" color="#fff" />
                </View>
              )}
              {/* Pause icon (when playing) */}
              {showPauseIcon && (
                <View pointerEvents="box-only">
                  <TouchableWithoutFeedback onPress={togglePlayback}>
                    <View
                      style={{
                        position: 'absolute',
                        top: height / 2 - 32,
                        left: width / 2 - 32,
                      }}
                    >
                      <PauseIcon width={64} height={64} />
                    </View>
                  </TouchableWithoutFeedback>
                </View>
              )}

              {/* Play icon (when paused, debounced) */}
              {showPlayDebounced &&
                showOverlayUI &&
                !showPauseIcon &&
                !suppressPlayButton &&
                !showThumbnailOverlay && (
                  <View pointerEvents="box-only">
                    <TouchableWithoutFeedback onPress={togglePlayback}>
                      <View
                        style={{
                          position: 'absolute',
                          top: height / 2 - 32,
                          left: width / 2 - 32,
                        }}
                      >
                        <PlayIcon width={64} height={64} />
                      </View>
                    </TouchableWithoutFeedback>
                  </View>
                )}
            </View>
          </Pressable>
        </Animated.View>

        {/* Bottom gradient behind title */}
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 160 + seekerBottom,
              zIndex: 20,
            },
            overlayUIStyle,
          ]}
        >
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.85)']} style={{ flex: 1 }} />
        </Animated.View>

        {/* Show Title + Episode Info */}
        <Pressable
          pointerEvents={showOverlayUI && onTitlePress ? 'auto' : 'none'}
          onPress={onTitlePress}
          style={[
            {
              position: 'absolute',
              bottom: titleBottomPosition,
              left: 10,
              zIndex: 21,
              marginLeft: 8,
            },
            overlayUIStyle,
          ]}
        >
          <View
            style={{
              backgroundColor: colors.text.disabled,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 4,
              alignSelf: 'flex-start',
              marginBottom: 6,
            }}
          >
            <GlobalText style={typography.smallText}>
              {t('video_player.new_badge', 'New')}
            </GlobalText>
          </View>
          {wordArtUrl ? (
            <Image
              source={{ uri: wordArtUrl }}
              style={{ width: 160, height: 40 }}
              resizeMode="contain"
            />
          ) : showTitle ? (
            <GlobalText
              style={[
                typography.heading2,
                { color: '#FFFFFF', fontFamily: 'Roboto_600SemiBold_Italic' },
              ]}
            >
              {showTitle.toUpperCase()}
            </GlobalText>
          ) : null}
          {episodeTitle ? (
            <GlobalText
              style={{
                color: '#929596',
                fontSize: 14,
                fontFamily: 'Roboto_400Regular',
                marginTop: 2,
              }}
            >
              {episodePosition
                ? `Ep ${episodePosition.split('/')[0]} \u2014 \u201c${episodeTitle}\u201d`
                : episodeTitle}
            </GlobalText>
          ) : null}
          {episodePosition ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <PlaylistIcon
                width={13}
                height={13}
                color="#FFFFFF"
                fill="#FFFFFF"
                style={{ marginRight: 4 }}
              />
              <GlobalText style={{ color: '#FFFFFF', fontSize: 13, fontFamily: 'Roboto_700Bold' }}>
                {`EP. ${episodePosition}`}
              </GlobalText>
            </View>
          ) : null}
        </Pressable>
      </View>
    </GestureDetector>
  );
};

export default VideoPlayerWrapper;
