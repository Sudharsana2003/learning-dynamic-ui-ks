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
} from 'react-native-reanimated';
import GlobalText from '../common/GlobalText';
import { useTranslation } from 'react-i18next';
import PlayIcon from '@assets/videoPlayer/Play.svg';
import PauseIcon from '@assets/videoPlayer/Pause.svg';
import { VideoView } from 'expo-video';
import { typography } from 'theme/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width, height } = Dimensions.get('window');

interface VideoPlayerWrapperProps {
  player: any;
  isPlaying: boolean;
  togglePlayback: () => void;
  episodeTitle: string;
  thumbnailUrl?: string;
  showThumbnailOverlay?: boolean;
  duration?: number;
  suppressPlayButton?: boolean;
  showLoader?: boolean;
  forceShowPlay?: boolean;
  onZoomChange?: (isZoomed: boolean) => void;
  showOverlayUI?: boolean;
  onScreenTap?: () => void;
  onTouch?: (e: any) => void;
  onLayout?: (e: LayoutChangeEvent) => void;
  videoWidth?: number;
  videoHeight?: number;
  onPinchStart?: () => void;
  onPinchEnd?: () => void;
}

const VideoPlayerWrapper: React.FC<VideoPlayerWrapperProps> = ({
  player,
  isPlaying,
  togglePlayback,
  episodeTitle,
  thumbnailUrl,
  showThumbnailOverlay = false,
  suppressPlayButton = false,
  showLoader = false,
  forceShowPlay = false,
  onZoomChange,
  showOverlayUI = true,
  onScreenTap,
  onTouch,
  onLayout,
  videoWidth = 1080,
  videoHeight = 1920,
  onPinchStart,
  onPinchEnd,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const safeHeight = height - insets.top - insets.bottom;

  const videoAspect = videoWidth / videoHeight;
  const containerAspect = width / safeHeight;
  const scaleForCover =
    videoAspect > containerAspect ? videoAspect / containerAspect : containerAspect / videoAspect;

  const [isZoomed, setIsZoomed] = useState(false);
  const zoomScale = useSharedValue(1);
  const lastScale = useRef(1);

  useEffect(() => {
    lastScale.current = isZoomed ? scaleForCover : 1;
  }, [isZoomed, scaleForCover]);

  // Debounced play icon: only show the play icon if pause persists
  const [showPlayDebounced, setShowPlayDebounced] = useState(false);
  const [isLongPressSpeedActive, setIsLongPressSpeedActive] = useState(false);
  const playDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const originalPlaybackRateRef = useRef<number>(1);

  const overlayUIStyle = {
    opacity: showOverlayUI ? 1 : 0,
  } as const;

  const overlayUIPointerEvents = showOverlayUI ? 'auto' : 'none';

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
  }, [isPlaying, showLoader, suppressPlayButton, showThumbnailOverlay]);

  const handleZoomStateChange = (newZoomState: boolean) => {
    setIsZoomed(newZoomState);
    onZoomChange?.(newZoomState);
  };

  const pinchGesture = Gesture.Pinch()
    .onBegin(() => {
      'worklet';
      // Notify parent to disable scroll when pinch starts
      if (onPinchStart) {
        runOnJS(onPinchStart)();
      }
    })
    .onUpdate((event) => {
      const clampedScale = Math.max(1.0, Math.min(scaleForCover, event.scale * lastScale.current));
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
      if (onPinchEnd) {
        runOnJS(onPinchEnd)();
      }
    });

  const playerControlsHeight = 75;
  const titleBottomPosition = playerControlsHeight + 5;
  const badgeBottomPosition = titleBottomPosition + 30;

  // Validate player is in a usable state and has content before rendering
  // Note: expo-video player doesn't expose source property directly
  // We validate based on player existence and stream data availability
  const isPlayerValid = player && typeof player.play === 'function';

  const showPauseIcon =
    isPlaying && showOverlayUI && !showLoader && !suppressPlayButton && !showThumbnailOverlay;
  const handlePressIn = () => {
    if (!player || !isPlaying || typeof player.playbackRate !== 'number') return;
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
                height: safeHeight,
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
                  height: safeHeight,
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
                  height: safeHeight,
                  zIndex: 6, // Above thumbnail but below touch overlay
                }}
              />
            </>
          )}

          <Pressable
            onLayout={onLayout}
            onPressIn={(e) => {
              onTouch?.(e);
              handlePressIn();
            }}
            onPressOut={handlePressOut}
            onPress={onScreenTap}
            delayLongPress={500}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: width,
              height: safeHeight,
              zIndex: 15,
            }}
          >
            <View style={{ width: '100%', height: '100%' }}>
              {isLongPressSpeedActive && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: safeHeight * 0.12,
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
                    top: safeHeight / 2 - 16,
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
                        top: safeHeight / 2 - 32,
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
                          top: safeHeight / 2 - 32,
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

        {/* Progress Bar */}
        {/* NEW Badge */}
        <View
          pointerEvents={overlayUIPointerEvents}
          style={[
            {
              position: 'absolute',
              bottom: badgeBottomPosition + insets.bottom,
              left: 10,
              backgroundColor: '#5C5C5C',
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 4,
              zIndex: 21,
              marginLeft: 8,
            },
            overlayUIStyle,
          ]}
        >
          <GlobalText style={typography.smallText}>{t('video_player.new_badge', 'New')}</GlobalText>
        </View>

        {/* Episode Title */}
        <View
          pointerEvents={overlayUIPointerEvents}
          style={[
            {
              position: 'absolute',
              bottom: titleBottomPosition + insets.bottom,
              left: 10,
              flexDirection: 'row',
              alignItems: 'center',
              zIndex: 20,
              marginLeft: 8,
            },
            overlayUIStyle,
          ]}
        >
          <GlobalText style={[typography.heading2, { color: '#FFFFFF' }]}>
            {episodeTitle}
          </GlobalText>
        </View>
      </View>
    </GestureDetector>
  );
};

export default VideoPlayerWrapper;
