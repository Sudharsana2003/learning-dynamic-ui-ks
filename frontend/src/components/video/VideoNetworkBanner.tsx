import React, { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { MaterialIcons } from '@expo/vector-icons';
import GlobalText from '../common/GlobalText';
import { useTranslation } from 'react-i18next';

type NetworkState = 'good' | 'slow' | 'offline';

interface VideoNetworkBannerProps {
  /** expo-video player status ('idle' | 'loading' | 'readyToPlay' | 'error') */
  playerStatus: string;
  /** Whether the video is currently playing */
  isPlaying: boolean;
  /** Whether the video has started (first frame rendered) */
  videoStarted: boolean;
  /** Whether the screen is active (visible in feed) */
  isActive: boolean;
  /** Skip safe area top inset (use when container already accounts for it) */
  skipSafeAreaTop?: boolean;
}

/**
 * Non-intrusive banner that slides in from the top when network issues are
 * detected during video playback. Auto-dismisses when the condition clears.
 *
 * Detection logic:
 * - Offline: NetInfo reports no connectivity
 * - Slow:   Player is buffering (status === 'loading') while it was already
 *           playing, sustained for >2 seconds (avoids flash on normal seeks)
 */
const VideoNetworkBanner: React.FC<VideoNetworkBannerProps> = ({
  playerStatus,
  isPlaying,
  videoStarted,
  isActive,
  skipSafeAreaTop = false,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [networkState, setNetworkState] = useState<NetworkState>('good');
  const slideAnim = useRef(new Animated.Value(-60)).current;
  const isVisible = useRef(false);
  const bufferingTimer = useRef<NodeJS.Timeout | null>(null);
  const wasPlayingRef = useRef(false);

  // Track NetInfo connectivity
  useEffect(() => {
    if (!isActive) return;

    const unsubscribe = NetInfo.addEventListener((state) => {
      if (!state.isConnected) {
        setNetworkState('offline');
      } else if (networkState === 'offline') {
        // Came back online — clear immediately
        setNetworkState('good');
      }
    });

    return () => unsubscribe();
  }, [isActive, networkState]);

  // Detect sustained buffering (slow network) — only after video has started
  useEffect(() => {
    if (!isActive || !videoStarted) return;

    // Track that we were playing, so we can detect a stall
    if (isPlaying) {
      wasPlayingRef.current = true;
    }

    const isBuffering = playerStatus === 'loading' && wasPlayingRef.current;

    if (isBuffering && networkState !== 'offline') {
      // Wait 2s before showing slow banner to avoid false positives on seeks
      if (!bufferingTimer.current) {
        bufferingTimer.current = setTimeout(() => {
          setNetworkState((prev) => (prev === 'offline' ? prev : 'slow'));
          bufferingTimer.current = null;
        }, 2000);
      }
    } else {
      // Buffering ended — clear timer and restore state
      if (bufferingTimer.current) {
        clearTimeout(bufferingTimer.current);
        bufferingTimer.current = null;
      }
      if (isPlaying && networkState === 'slow') {
        setNetworkState('good');
      }
    }

    return () => {
      if (bufferingTimer.current) {
        clearTimeout(bufferingTimer.current);
        bufferingTimer.current = null;
      }
    };
  }, [playerStatus, isPlaying, videoStarted, isActive, networkState]);

  // Reset when screen becomes inactive
  useEffect(() => {
    if (!isActive) {
      setNetworkState('good');
      wasPlayingRef.current = false;
    }
  }, [isActive]);

  // Slide animation
  useEffect(() => {
    const shouldShow = networkState !== 'good';

    if (shouldShow && !isVisible.current) {
      isVisible.current = true;
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 80,
        friction: 12,
      }).start();
    } else if (!shouldShow && isVisible.current) {
      isVisible.current = false;
      Animated.timing(slideAnim, {
        toValue: -60,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [networkState, slideAnim]);

  // Auto-dismiss slow banner after 5s (user got the message)
  useEffect(() => {
    if (networkState === 'slow') {
      const timer = setTimeout(() => {
        setNetworkState('good');
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [networkState]);

  if (networkState === 'good' && !isVisible.current) return null;

  const isOffline = networkState === 'offline';
  const icon = isOffline ? 'wifi-off' : 'signal-wifi-statusbar-connected-no-internet-4';
  const message = isOffline
    ? t('video_network_banner.no_internet', 'No internet connection')
    : t('video_network_banner.slow_internet', 'Slow connection — video may buffer');
  const bgColor = isOffline ? 'rgba(220, 53, 69, 0.9)' : 'rgba(255, 165, 0, 0.9)';

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: skipSafeAreaTop ? 0 : insets.top,
        left: 0,
        right: 0,
        zIndex: 25,
        transform: [{ translateY: slideAnim }],
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: bgColor,
          paddingVertical: 8,
          paddingHorizontal: 16,
        }}
      >
        <MaterialIcons name={icon} size={16} color="#fff" style={{ marginRight: 6 }} />
        <GlobalText
          style={{
            color: '#fff',
            fontSize: 12,
            fontFamily: 'Roboto_500Medium',
          }}
        >
          {message}
        </GlobalText>
      </View>
    </Animated.View>
  );
};

export default VideoNetworkBanner;
