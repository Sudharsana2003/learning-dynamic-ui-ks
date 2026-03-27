import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Share,
  BackHandler,
  Animated,
  AppState,
  LayoutChangeEvent,
  Dimensions,
  Image,
  StyleSheet,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import ReAnimated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlobalText from '../components/common/GlobalText';
import { useNavigation, useFocusEffect } from '@react-navigation/native'; // 1. Add useNavigation
import BackButton from '@/components/StyledBackButton'; // 3. Add BackButton
import { scaleSize } from '../utils/responsiveUtils'; // 4. Add scaleSize
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useEvent } from 'expo';
import { useVideoPlayer } from 'expo-video';
import * as Haptics from 'expo-haptics';
import { spendCoins } from '../api/coin';
import { useUserPreferences, CaptionPreferences } from '../contexts/UserPreferencesContext';
import { useUserBalance } from '../contexts/UserBalanceContext';
import { useShowActions } from '../contexts/ShowActionsContext';
import { useEpisodeAudioTracks } from '../hooks/useEpisodeAudioTracks';
import { usePopup } from '../contexts/PopupContext';
import { showErrorPopup } from '../utils/popupUtils';
import { useLanguages } from '../contexts/LanguagesContext';

import VideoPlayerWrapper from '../components/video/VideoPlayerWrappers';
import OverlayControls from '../components/video/OverlayControls';
import SettingsModal from '../components/video/SettingsModal';
import SpeedSelectionModal from '../components/video/SpeedSelectionModal';
import LanguageSelectionModal from '../components/video/LanguageSelectionModal';
import QualitySelectionModal from '../components/video/QualitySelectionModal';
import CaptionSettingsModal from '../components/video/CaptionSettingsModal';
import { useSubtitles, SubtitleTrack } from '../hooks/useSubtitles';
import VideoLoadingScreen from '../components/video/VideoLoadingScreen';
import PlaylistIcon from '@assets/videoPlayer/episodPlayIcon.svg';
import EpisodesModalEnhanced from '@components/video/EpisodesModalEnhanced';
import EpisodeUnlockSheet from '@components/video/EpisodeUnlockSheet';
import { ContentPurchaseService } from '@/services/ContentPurchaseService';
import UnlockEpisodeModal from '@components/video/UnlockEpisodeModal';
import UnlockSuccessModal from '@components/video/UnlockSuccessModal';
import VideoErrorModal from '@components/video/VideoErrorModal';
import UnlockErrorModal from '@components/video/UnlockErrorModal';
import BuyCoinsModal from '@components/video/BuyCoinsModal';
import VideoProgressTracker from '../components/video/VideoProgressTracker';
import VideoNetworkBanner from '../components/video/VideoNetworkBanner';
import { getVideoStream, switchVideoLanguage, sendQualityAnalytics } from 'api/video';
import { bookmarkShow, unbookmarkShow } from 'api/mylist';
import { myListCacheService } from '../services/cache/MyListCacheService';
import { useCacheScope } from '../hooks/useCacheScope';

import { PLAYBACK_SPEEDS, DEFAULT_QUALITY, CAPTION_LANGUAGES } from 'manualData/VideoPlayer';
import FeatureFlagService from '../services/FeatureFlagService';
import {
  QUALITY_BANDWIDTH_MAP,
  getBandwidthHint,
  applyCloudflareQuality,
  applyQualityToBunnyUrl,
  shouldRefreshBeforeQualityChange,
  isQualityAccessible,
  getEffectiveStreamUrl,
} from '../utils/qualityBandwidthUtils';
import { useVideoAnalytics } from '../hooks/useAnalytics';
import AnalyticsService from '../services/AnalyticsService';
import { trackEvent } from '../services/posthog';
import { usePerformanceAnalytics } from '../hooks/usePerformanceAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { useSafeExpoVideoControls } from '../hooks/useSafeExpoVideoControls';
import { useModalStateMachine } from '../hooks/useModalStateMachine';
import { useVideoPlayerDebug } from '../utils/videoDebugUtils';

import { useLiveNotification } from '../contexts/LiveNotificationContext';
import * as Notifications from 'expo-notifications';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { useTranslation } from 'react-i18next';
import ScreenshotPreventionModal from '../components/common/ScreenshotPreventionModal';
import ScreenrecordPreventionModal from '../components/common/ScreenrecordPreventionModal';
import * as ScreenCapture from 'expo-screen-capture';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';

let useCaptureDetection: any = null;
let CaptureEventType: any = null;
const isExpoGo = Constants.appOwnership === 'expo';

if (!isExpoGo) {
  try {
    const captureProtection = require('react-native-capture-protection');
    useCaptureDetection = captureProtection.useCaptureDetection;
    CaptureEventType = captureProtection.CaptureEventType;
  } catch (e) {
    console.log('[VideoScreen] react-native-capture-protection not available');
  }
}

// Import debug utilities in development
if (__DEV__) {
  require('../utils/videoDebugDev');
}

// Module-level lock: only one pre-warm replaceAsync can be in-flight across ALL
// VideoScreen instances. Prevents concurrent native HLS decoder allocations that
// cause OOM crashes on Android (200MB heap limit) during rapid scrolling.
let globalPreWarmInFlight = false;

type VideoScreenProps = {
  episodeId: number;
  episodePlayback: any;
  isActive: boolean;
  // Whether this is the next video (activeIndex + 1) — used to pre-warm player
  isNextVideo?: boolean;
  seasonPrefix?: string;
  episodePosition: string;
  episodes: Array<any>;
  onSelectEpisode?: (episodeId: number) => void;
  currentEpisodeIndex?: number;
  currentEpisodeNumber?: number;

  // refresh episodes data after unlock
  onRefreshEpisodes?: () => void;

  // optimistically mark a single episode as unlocked in parent state
  markEpisodeUnlocked?: (episodeId: number) => void;
  // refresh playback data for a specific episode
  refreshPlaybackData?: (episodeId: number) => Promise<void>;

  // UI-thread shared value gate for pinch-to-zoom
  isPinchingShared?: import('react-native-reanimated').SharedValue<boolean>;
  // UI-thread gate: pinch only allowed after video loads
  pinchAllowedShared?: import('react-native-reanimated').SharedValue<boolean>;
  // Callback to notify parent that the video has started playing
  onVideoLoaded?: () => void;

  // flag to indicate episodes are still loading
  isLoadingEpisodes?: boolean;

  // flag to indicate playback data is being fetched
  isLoadingPlayback?: boolean;
  onModalStateChange?: (hasOpenModal: boolean) => void;

  // Video cache functions (shared from parent to avoid duplicate caches)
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
};

import { LANGUAGE_NAMES } from '../manualData/VideoPlayer';

const VideoScreen = ({
  episodeId,
  episodePlayback,
  isActive,
  currentEpisodeNumber,
  isNextVideo = false,
  seasonPrefix,
  episodePosition,
  episodes,
  onSelectEpisode,
  onRefreshEpisodes,
  markEpisodeUnlocked,
  refreshPlaybackData,
  onModalStateChange,
  isPinchingShared,
  pinchAllowedShared,
  onVideoLoaded,
  isLoadingEpisodes = false,
  isLoadingPlayback = false,
  getStreamData: getCachedOrFetchStream,
  getCachedStream,
  setCachedStream,
  getMetadata,
  getCachedMetadata,
  prefetchNextEpisodes,
  prefetchStreamForNextEpisode,
  showBookmarkState,
  setShowBookmarkState,
  onVideoComplete,
}: VideoScreenProps) => {
  const navigation = useNavigation(); // Get navigation object
  const { showPopupWithAutoClose } = usePopup();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

  // Initialize video analytics
  const {
    logStart,
    logPause,
    logResume,
    logComplete,
    logQualityChange,
    logAudioTrackChange,
    logProgress,
  } = useVideoAnalytics(String(episodeId));
  const { startTimer, endTimer, trackScreenLoadTime } = usePerformanceAnalytics();

  const {
    audioTracks,
    metadata: episodeMetadata,
    refetch: refetchAudioTracks,
  } = useEpisodeAudioTracks(episodeId, isActive, getMetadata, getCachedMetadata);

  // Initialize error handling
  const {
    handleError,
    executeWithRetry,
    error: videoError,
    hasError,
    clearError,
  } = useErrorHandling();

  // Live notification context for auto-play support
  const { autoPlayEpisodeId, consumeAutoPlay } = useLiveNotification();
  const { addBookmarkedShow, removeBookmarkedShow, isShowBookmarked } = useShowActions();
  const cacheScope = useCacheScope();

  // Track screen load performance
  useEffect(() => {
    trackScreenLoadTime('VideoScreen');
  }, [trackScreenLoadTime]);

  useEffect(() => {
    const fetchProtectionSettings = async () => {
      try {
        const [
          screenshotProtection,
          screenrecordProtection,
          hdQuality,
          pinchToZoom,
          holdTo2x,
          ticketUnlock,
        ] = await Promise.all([
          FeatureFlagService.isScreenshotProtectionEnabled(),
          FeatureFlagService.isScreenrecordProtectionEnabled(),
          FeatureFlagService.isHdQualityEnabled(),
          FeatureFlagService.isPinchToZoomEnabled(),
          FeatureFlagService.isHoldTo2xSpeedEnabled(),
          FeatureFlagService.isShowLevelUnlockEnabled(),
        ]);
        setProtectionSettings({
          enable_screenshot_protection: screenshotProtection,
          enable_screenrecord_protection: screenrecordProtection,
        });
        setHdQualityEnabled(hdQuality);
        setPinchToZoomEnabled(pinchToZoom);
        setHoldTo2xSpeedEnabled(holdTo2x);
        setShowLevelUnlockEnabled(ticketUnlock);
        setProtectionSettingsLoaded(true);
      } catch (error) {
        setProtectionSettings({
          enable_screenshot_protection: false,
          enable_screenrecord_protection: false,
        });
        setProtectionSettingsLoaded(true);
      }
    };

    fetchProtectionSettings();
  }, []);

  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [sliderCurrentTime, setSliderCurrentTime] = useState(0);
  // Real-time mirror of sliderCurrentTime as a ref so RAF consumers (quality change,
  // analytics snapshots) can read the current position without triggering re-renders.
  const sliderCurrentTimeRef = useRef(0);
  const [duration, setDuration] = useState(18);
  const pendingSeekValueRef = useRef<number | null>(null); // pending seek target — ref to avoid RAF effect restarts on drag

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [episodesInitialTab, setEpisodesInitialTab] = useState<'synopsis' | 'episodes'>('episodes');
  const [languageVisible, setLanguageVisible] = useState(false);
  const [episodeUnlockSheetVisible, setEpisodeUnlockSheetVisible] = useState(false);
  const [contentPurchaseLoading, setContentPurchaseLoading] = useState(false);
  // selectedLanguage now comes from context - see useUserPreferences below
  const [selectedQuality, setSelectedQuality] = useState(DEFAULT_QUALITY);

  const [captionSettingsVisible, setCaptionSettingsVisible] = useState(false);

  const [screenshotModalVisible, setScreenshotModalVisible] = useState(false);
  const [screenRecordingModalVisible, setScreenRecordingModalVisible] = useState(false);
  const [wasPlayingBeforeModal, setWasPlayingBeforeModal] = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  // Track current playing language from stream data (may differ from user preference due to fallback)
  const [currentPlayingLanguage, setCurrentPlayingLanguage] = useState<string | null>(null);
  const [protectionSettings, setProtectionSettings] = useState<{
    enable_screenshot_protection: boolean;
    enable_screenrecord_protection: boolean;
  } | null>(null);
  const [protectionSettingsLoaded, setProtectionSettingsLoaded] = useState(false);
  const [hdQualityEnabled, setHdQualityEnabled] = useState(false);
  const [pinchToZoomEnabled, setPinchToZoomEnabled] = useState(false);
  const [holdTo2xSpeedEnabled, setHoldTo2xSpeedEnabled] = useState(false);
  const [showLevelUnlockEnabled, setShowLevelUnlockEnabled] = useState(false);

  // --- Modal State Machine (replaces multiple boolean states) ---
  const modalStateMachine = useModalStateMachine();

  // --- Episode state ---
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);
  const [showInsufficientCoinsMessage, setShowInsufficientCoinsMessage] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);

  const [unlockErrorVisible, setUnlockErrorVisible] = useState(false);
  const [unlockErrorData, setUnlockErrorData] = useState<{
    errorType: 'insufficient_coins' | 'api_error';
    requiredCoins?: number;
    errorMessage?: string;
  } | null>(null);
  const navigatedToMembershipRef = useRef(false);

  const [videoErrorVisible, setVideoErrorVisible] = useState(false);
  const [videoErrorRetrying, setVideoErrorRetrying] = useState(false);

  // Get user balance from context (replaces manual state management)
  const {
    balance: userBalance,
    refreshBalance,
    spendCoins: deductCoins,
    coinSystemEnabled,
    membershipEnabled,
  } = useUserBalance();

  const [showId, setShowId] = useState<number | null>(null);
  const [localIsInList, setLocalIsInList] = useState(false);

  useEffect(() => {
    if (showBookmarkState?.showId === showId) {
      setLocalIsInList(showBookmarkState.isBookmarked);
    }
  }, [showBookmarkState, showId]);

  const isInList = showId ? isShowBookmarked(showId) : localIsInList;
  const isMember = episodePlayback?.has_subscription ?? false;
  const [streamData, setStreamData] = useState<any>(episodePlayback?.stream_data ?? null);
  const [loadingStream, setLoadingStream] = useState(false);

  // Unified loading state: once loading starts, keep showing loader until completely done
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false);

  const [userPaused, setUserPaused] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);
  const [showZoomPopup, setShowZoomPopup] = useState(false);
  const popupOpacity = useRef(new Animated.Value(0)).current;

  const autoPlayTriggeredRef = useRef(false);
  const autoUnlockInProgressRef = useRef(false);

  // Quality change state management
  const [pendingPositionRestore, setPendingPositionRestore] = useState<number | null>(null);
  const [pendingPlaybackRestore, setPendingPlaybackRestore] = useState(false);
  const [sourceChangeInProgress, setSourceChangeInProgress] = useState(false);
  const sourceChangeStartRef = useRef<number | null>(null);

  // Track audio track changes to restart slider after language switch
  const [audioTrackChangeTimestamp, setAudioTrackChangeTimestamp] = useState(0);

  const controlTimeoutRef = useRef<any>(null);

  // Overlay auto-hide state — always starts hidden
  const [overlayVisible, setOverlayVisible] = useState(false);
  // Play/pause button is allowed immediately since overlay starts hidden
  const [playPauseAllowed, setPlayPauseAllowed] = useState(true);

  // Animated opacity for overlay (DO NOT animate yet elsewhere)
  const overlayOpacity = useRef(new Animated.Value(0)).current;

  // Track user interaction (slider, taps, etc.)
  const isInteractingRef = useRef(false);
  const blockOverlayToggleRef = useRef(false);
  const previousIsActiveRef = useRef(isActive);

  // --- Seekbar interaction refs & Reanimated shared values ---
  const seekTrackWidthRef = useRef(0);
  const seekTrackXRef = useRef(0); // x of track relative to root view (usually 0 for full-width)
  const wasPlayingBeforeSeekRef = useRef(false);
  const seekHasMovedRef = useRef(false);
  const seekLastTimeRef = useRef(0); // last computed seek time; avoids re-reading shared value on JS thread
  const seekDurationRef = useRef(duration); // shadow ref so callbacks don't need duration in their dep array

  const seekTrackHeightShared = useSharedValue(3);
  const seekDraggingShared = useSharedValue(false);
  const seekProgressShared = useSharedValue(0);
  // Mirror of seekTrackWidthRef/seekTrackXRef as shared values so worklets can
  // compute progress on the UI thread without a JS round-trip.
  const seekTrackWidthShared = useSharedValue(0);
  const seekTrackXShared = useSharedValue(0);

  // Keep seekDurationRef in sync without triggering seek gesture re-creation
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    seekDurationRef.current = duration;
  }, [duration]);

  const seekTrackHeightStyle = useAnimatedStyle(() => ({
    height: seekTrackHeightShared.value,
  }));

  // During drag: override the React-state-driven fill width with the live gesture progress
  const seekFillOverrideStyle = useAnimatedStyle(() => {
    return {
      width: `${seekProgressShared.value * 100}%`,
    };
  });

  // Right cap: rounded pill when dragging (6px tall track → 3px radius), flat at rest
  const seekFillRadiusStyle = useAnimatedStyle(() => ({
    borderTopRightRadius: seekDraggingShared.value ? 3 : 0,
    borderBottomRightRadius: seekDraggingShared.value ? 3 : 0,
  }));

  // White dot thumb — visible only while dragging, centered vertically on the animated track
  const seekThumbStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    right: -6,
    top: -(12 - seekTrackHeightShared.value) / 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    opacity: seekDraggingShared.value ? 1 : 0,
  }));

  const blockOverlayToggle = () => {
    blockOverlayToggleRef.current = true;
  };

  const unblockOverlayToggle = () => {
    setTimeout(() => {
      blockOverlayToggleRef.current = false;
    }, 0);
  };

  // Overlay auto-hide timer
  const overlayHideTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bgNotificationIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
      }
    };
  }, []);

  // Reset overlay to hidden whenever this episode becomes active (e.g. scroll back)
  // Only fires when transitioning from inactive -> active to avoid interrupting overlay animations
  useEffect(() => {
    const wasInactive = !previousIsActiveRef.current;
    const isNowActive = isActive;

    if (wasInactive && isNowActive) {
      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }
      overlayOpacity.stopAnimation();
      overlayOpacity.setValue(0);
      setOverlayVisible(false);
    }

    previousIsActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (userPaused) {
      overlayOpacity.stopAnimation();
      overlayOpacity.setValue(1);
      setOverlayVisible(true);

      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }
    }
  }, [userPaused, overlayOpacity]);

  // Manage overlay auto-hide timer when modals open/close
  // Tracks previous modal states to detect open/close events
  const prevModalStates = useRef({
    settings: false,
    speed: false,
    quality: false,
    language: false,
    episodes: false,
    stateMachine: false,
  });

  useEffect(() => {
    const anyModalOpen =
      settingsVisible ||
      speedVisible ||
      qualityVisible ||
      languageVisible ||
      episodesVisible ||
      modalStateMachine.isModalOpen;
    const anyPrevModalOpen = Object.values(prevModalStates.current).some((v) => v);

    // Modal just opened (was false, now true)
    const modalOpened = !anyPrevModalOpen && anyModalOpen;

    // Modal just closed (was true, now false)
    const modalClosed = anyPrevModalOpen && !anyModalOpen;

    if (modalOpened) {
      // Clear the auto-hide timer when opening a modal
      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }
    } else if (modalClosed && !userPaused) {
      // When modal closes, ensure overlay is visible and restart auto-hide timer
      if (!overlayVisible) {
        // Show overlay if it was hidden
        setOverlayVisible(true);
        Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }).start();
      }
      // Restart the auto-hide timer with fresh 3 seconds
      startOverlayAutoHide();
    }

    // Update previous states for next comparison
    prevModalStates.current = {
      settings: settingsVisible,
      speed: speedVisible,
      quality: qualityVisible,
      language: languageVisible,
      episodes: episodesVisible,
      stateMachine: modalStateMachine.isModalOpen,
    };
  }, [
    settingsVisible,
    speedVisible,
    qualityVisible,
    languageVisible,
    episodesVisible,
    modalStateMachine.isModalOpen,
    overlayVisible,
    userPaused,
  ]);

  const overlayPointerEvents = overlayVisible ? 'auto' : 'none';

  const startOverlayAutoHide = () => {
    if (overlayHideTimerRef.current) {
      clearTimeout(overlayHideTimerRef.current);
    }

    overlayHideTimerRef.current = setTimeout(() => {
      if (!isInteractingRef.current && !userPaused) {
        Animated.timing(overlayOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }).start(() => {
          setOverlayVisible(false);
          setPlayPauseAllowed(true);
        });
      }
    }, 3000);
  };

  const showOverlay = () => {
    setOverlayVisible(true);

    Animated.timing(overlayOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    startOverlayAutoHide();
  };

  const toggleOverlay = () => {
    if (blockOverlayToggleRef.current) {
      return;
    }

    if (overlayVisible) {
      // Keep overlay visible while paused so controls stay accessible
      if (userPaused) return;

      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => {
        setOverlayVisible(false);
        setPlayPauseAllowed(true);
      });

      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }
    } else {
      setOverlayVisible(true);

      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();

      startOverlayAutoHide();
    }
  };

  const handleScreenTap = () => {
    if (blockOverlayToggleRef.current) {
      return;
    }

    toggleOverlay();
  };

  // Derived fields
  const thumbnailUrl = streamData?.thumbnail_url;
  const durationSeconds = streamData?.video_duration_seconds ?? 0;
  // Get episode title from playback data, metadata, or current episode
  const episodeTitle =
    episodePlayback?.episode_title ||
    episodeMetadata?.episode_title ||
    episodes.find((ep) => ep.id === episodeId)?.title ||
    episodes.find((ep) => ep.id === episodeId)?.name ||
    '';

  // Check if current episode is locked
  const currentEp = episodes.find((ep) => ep.id === episodeId);
  const isLocked = currentEp?.locked === true;

  // Display thumbnail for locked episodes, otherwise use video thumbnail
  const showThumbnail = currentEp?.show?.thumbnail;
  const displayThumbnail = isLocked ? showThumbnail : thumbnailUrl;
  const wordArtUrl = currentEp?.show?.word_art;
  const showTitle = currentEp?.show?.title || currentEp?.show_title;

  // Initialize video player with stable source management
  // Always initialize with null and update source via replace() to avoid state issues
  const player = useVideoPlayer(null, (p) => {
    p.loop = false; // Disable loop - video should stop at end
    p.preservesPitch = true; // Prevent robot voice when changing playback speed
    p.showNowPlayingNotification = false; // Toggled by isActive — prevents pre-warm player polluting Now Playing
    p.staysActiveInBackground = true; // Keep player alive in background for Now Playing controls
  });

  // Initialize safe video controls to prevent "shared object released" errors
  const { safePlay, safePause, safeReplay, safeSeek } = useSafeExpoVideoControls(player);

  // --- Seekbar callbacks (declared after safePlay/safePause/safeSeek) ---

  const onSeekDragStart = useCallback(
    (absoluteX: number) => {
      seekHasMovedRef.current = false;
      isInteractingRef.current = true;
      wasPlayingBeforeSeekRef.current = !!player?.playing;
      // Initialise seekLastTimeRef at the long-press position so release always has a valid target
      // even if the user never drags after holding.
      const tw = seekTrackWidthRef.current;
      const tx = seekTrackXRef.current;
      const dur = seekDurationRef.current;
      if (tw > 0 && dur > 0) {
        seekLastTimeRef.current = Math.min(Math.max((absoluteX - tx) / tw, 0), 1) * dur;
      }
      safePause();
    },
    [safePause, player]
  );

  const onSeekDragMove = useCallback((absoluteX: number) => {
    seekHasMovedRef.current = true;
    const tw = seekTrackWidthRef.current;
    const tx = seekTrackXRef.current;
    const dur = seekDurationRef.current;
    if (tw <= 0 || dur <= 0) return;
    const progress = Math.min(Math.max((absoluteX - tx) / tw, 0), 1);
    const seekTime = progress * dur;
    seekLastTimeRef.current = seekTime;
    // seekProgressShared is written on the UI thread in the gesture worklet — no write here.
    pendingSeekValueRef.current = seekTime; // ref write — no re-render, no effect restart
  }, []); // stable — all reads via refs

  const onSeekDragEnd = useCallback(() => {
    seekHasMovedRef.current = false;
    isInteractingRef.current = false;
    // Seek to wherever the dot was released (set in onSeekDragStart + updated by onSeekDragMove)
    const seekTime = seekLastTimeRef.current;
    pendingSeekValueRef.current = seekTime;
    safeSeek(seekTime);
    if (wasPlayingBeforeSeekRef.current && !userPaused) {
      safePlay();
    }
  }, [safeSeek, safePlay, userPaused]);

  // Called ONLY when the gesture is cancelled (FlatList scroll steals touch, etc.).
  // Must NOT seek. Only resets state and restores playback if drag had activated.
  const onSeekGestureCancel = useCallback(() => {
    const wasActivated = isInteractingRef.current;
    isInteractingRef.current = false;
    seekHasMovedRef.current = false;
    pendingSeekValueRef.current = null;
    if (wasActivated && wasPlayingBeforeSeekRef.current && !userPaused) {
      safePlay();
    }
  }, [safePlay, userPaused]);

  // useMemo keeps the gesture object stable between renders so GestureDetector
  // never needs to re-register it during normal playback updates.
  //
  // Progress is computed entirely on the UI thread (worklet) so seekProgressShared
  // updates at native frame rate with zero JS-bridge latency.
  // runOnJS is used only for side-effects that must run on the JS thread
  // (pause, seek commands, ref writes).
  const seekPanGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(300) // spec: long-press activates drag
        .minDistance(0)
        .hitSlop({ top: 20, bottom: 20 })
        .onStart((e) => {
          'worklet';
          // Long-press threshold reached — expand bar, show dot, pause playback
          seekTrackHeightShared.value = withSpring(6, { stiffness: 100, damping: 15 });
          seekDraggingShared.value = true;
          const tw = seekTrackWidthShared.value;
          const tx = seekTrackXShared.value;
          if (tw > 0) {
            seekProgressShared.value = Math.min(Math.max((e.absoluteX - tx) / tw, 0), 1);
          }
          runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Medium);
          runOnJS(onSeekDragStart)(e.absoluteX);
        })
        .onUpdate((e) => {
          'worklet';
          const tw = seekTrackWidthShared.value;
          const tx = seekTrackXShared.value;
          if (tw > 0) {
            seekProgressShared.value = Math.min(Math.max((e.absoluteX - tx) / tw, 0), 1);
          }
          runOnJS(onSeekDragMove)(e.absoluteX);
        })
        .onEnd(() => {
          'worklet';
          seekTrackHeightShared.value = withSpring(3, { stiffness: 100, damping: 15 });
          seekDraggingShared.value = false;
          runOnJS(onSeekDragEnd)();
        })
        .onFinalize((_, success) => {
          'worklet';
          // Gesture was stolen (e.g. FlatList scroll) — reset visual, do NOT seek.
          if (!success) {
            seekTrackHeightShared.value = withSpring(3, { stiffness: 100, damping: 15 });
            seekDraggingShared.value = false;
            runOnJS(onSeekGestureCancel)();
          }
        }),
    [
      onSeekDragStart,
      onSeekDragMove,
      onSeekDragEnd,
      onSeekGestureCancel,
      seekTrackHeightShared,
      seekDraggingShared,
      seekTrackWidthShared,
      seekTrackXShared,
      seekProgressShared,
    ]
  );

  // Track player initialization state to avoid calling methods on uninitialized player
  const [playerInitialized, setPlayerInitialized] = useState(false);
  // Track pre-loaded URL to skip duplicate replaceAsync when becoming active
  const preLoadedUrlRef = useRef<string | null>(null);
  const [pendingPlaybackResumption, setPendingPlaybackResumption] = useState(false);

  // Calculate unified loading state after all dependencies are declared
  const hasStreamData = streamData?.stream_url != null;

  // Effective stream URL with membership quality cap applied.
  // Free users on "auto" are capped at 480p; members get full CDN ABR range.
  const effectiveStreamUrl = useMemo(() => {
    if (!streamData?.stream_url) return null;
    return getEffectiveStreamUrl(
      streamData.stream_url,
      selectedQuality,
      isMember,
      streamData.provider ?? 'cloudflare'
    );
  }, [streamData?.stream_url, selectedQuality, isMember, streamData?.provider]);
  // Keep loader visible until data is loaded (only for active videos).
  // Player initialization (!playerInitialized) is NOT included here — it caused
  // a ~1s loader flash on pre-warmed videos that already had stream data ready.
  // The player wrapper handles its own initialization gracefully.
  const isLoading =
    isActive &&
    !isInitialLoadComplete &&
    (isLoadingEpisodes || isLoadingPlayback || loadingStream || !hasStreamData);

  // Get user preferences from context (replaces SecureStore access)
  const {
    selectedLanguage,
    setSelectedLanguage: setUserLanguage,
    isLoading: preferencesLoading,
    autoUnlockEnabled,
    zoomToFill,
    setZoomToFill,
    autoScrollEnabled,
    captionPrefs,
    setCaptionPrefs,
  } = useUserPreferences();

  // Alias for existing references throughout the component
  const captionSettings = captionPrefs;
  const setCaptionSettings = (updater: (prev: CaptionPreferences) => CaptionPreferences) => {
    setCaptionPrefs(updater(captionPrefs));
  };

  const { languages: activeLanguages } = useLanguages();
  const isZoomed = zoomToFill;

  // Subtitles
  const subtitleTracks: SubtitleTrack[] = episodePlayback?.subtitles ?? [];

  const { activeCueText, availableTracks: availableSubtitleTracks } = useSubtitles({
    subtitleTracks,
    currentAudioLanguage: currentPlayingLanguage || selectedLanguage,
    selectedSubtitleLanguage: captionSettings.language,
    currentTime: sliderCurrentTime,
    enabled: captionSettings.enabled,
    streamUrl: streamData?.stream_url,
    provider: streamData?.provider,
  });

  // When a video finishes:
  // - If autoScrollEnabled: scroll to next unlocked episode, or to a locked one if autoUnlockEnabled
  //   (lock detection effect handles the actual unlock when the next episode becomes active)
  // - Otherwise: pause + seek to start + show existing overlay so user can tap play to replay
  const triggerAutoPlay = useCallback(() => {
    if (autoPlayTriggeredRef.current) return;
    autoPlayTriggeredRef.current = true;

    const currentIndex = episodes.findIndex((ep) => ep.id === episodeId);
    const nextIndex = currentIndex + 1;
    const nextEpisode = nextIndex < episodes.length ? episodes[nextIndex] : null;
    const hasValidNext = nextEpisode && !nextEpisode.locked;
    const canScrollToLocked = autoUnlockEnabled && nextEpisode?.locked;

    if (
      autoScrollEnabled &&
      (hasValidNext || canScrollToLocked) &&
      onVideoComplete &&
      nextEpisode
    ) {
      onVideoComplete(nextEpisode.id);
    } else {
      try {
        safePause();
        safeSeek(0);
      } catch {}
      setUserPaused(true);
      // overlayOpacity may be 0 (faded out) — animate it back to fully visible
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [
    autoScrollEnabled,
    autoUnlockEnabled,
    onVideoComplete,
    episodes,
    episodeId,
    safePause,
    safeSeek,
    setUserPaused,
  ]);

  // Initialize selectedLanguage state from context when loaded
  useEffect(() => {
    // Language preference loaded from context
  }, [preferencesLoading, selectedLanguage]);

  //Clear stream data when episode changes to prevent old video audio playing
  useEffect(() => {
    setStreamData(null);
    setLoadingStream(false);
    setCurrentPlayingLanguage(null); // Reset current playing language on episode change
    setVideoStarted(false); // Reset video started state for new episode
    setPlayPauseAllowed(true); // Overlay starts hidden, so button is immediately available
    autoPlayTriggeredRef.current = false;
    autoUnlockInProgressRef.current = false;
    preLoadedUrlRef.current = null;
  }, [episodeId]);

  useEffect(() => {
    if (!isActive || !protectionSettingsLoaded || !protectionSettings) return;

    const currentEp = episodes.find((ep) => ep.id === episodeId);
    const isPaidContent = (currentEp?.coin_cost || 0) > 0;

    if (!isPaidContent || !protectionSettings.enable_screenshot_protection) {
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
      return;
    }

    ScreenCapture.preventScreenCaptureAsync().catch((error) => {
      console.log('Failed to prevent screen capture:', error);
    });

    const screenshotSubscription = ScreenCapture.addScreenshotListener(() => {
      if (player?.playing) {
        setWasPlayingBeforeModal(true);
        safePause();
      } else {
        setWasPlayingBeforeModal(false);
      }
      setScreenshotModalVisible(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    });

    return () => {
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
      screenshotSubscription.remove();
    };
  }, [
    isActive,
    episodeId,
    episodes,
    player,
    safePause,
    protectionSettingsLoaded,
    protectionSettings,
  ]);

  const handleScreenshotModalClose = () => {
    setScreenshotModalVisible(false);
    if (wasPlayingBeforeModal && player && !player.playing) {
      safePlay();
    }
    setWasPlayingBeforeModal(false);
  };

  const handleScreenRecordingModalClose = () => {
    setScreenRecordingModalVisible(false);
    if (wasPlayingBeforeModal && player && !player.playing) {
      safePlay();
    }
    setWasPlayingBeforeModal(false);
  };

  const captureDetectionResult = useCaptureDetection ? useCaptureDetection() : { status: 0 };
  const captureStatus = captureDetectionResult?.status || 0;

  useEffect(() => {
    if (
      !isActive ||
      !useCaptureDetection ||
      !CaptureEventType ||
      !protectionSettingsLoaded ||
      !protectionSettings
    )
      return;

    const currentEp = episodes.find((ep) => ep.id === episodeId);
    const isPaidContent = (currentEp?.coin_cost || 0) > 0;

    if (!isPaidContent || !protectionSettings.enable_screenrecord_protection) return;

    if (captureStatus === CaptureEventType.END_RECORDING) {
      if (player?.playing) {
        setWasPlayingBeforeModal(true);
        safePause();
      } else {
        setWasPlayingBeforeModal(false);
      }
      setScreenRecordingModalVisible(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }, [
    captureStatus,
    isActive,
    episodeId,
    episodes,
    player,
    safePause,
    protectionSettingsLoaded,
    protectionSettings,
  ]);

  // Initialize player source when stream data becomes available
  useEffect(() => {
    if (!effectiveStreamUrl || !isActive || loadingStream) {
      setPlayerInitialized(false);
      return;
    }

    if (!player) {
      return;
    }

    const initializePlayerSource = async () => {
      try {
        // Validate player state before any operations
        if (typeof player.replaceAsync !== 'function') {
          return;
        }

        // Skip replaceAsync if the player was already pre-warmed with this exact URL.
        // Pre-warm Step 2 already called replaceAsync and parsed the HLS manifest,
        // so re-calling it is redundant and adds ~500-1000ms delay.
        // Call safePlay() immediately to skip waiting for the autoplay effect cycle.
        if (preLoadedUrlRef.current === effectiveStreamUrl) {
          setPlayerInitialized(true);
          safePlay();
          return;
        }

        // Ensure player is paused before source change
        const wasPlayingBeforeReplace = !!player.playing;

        await player.replaceAsync({
          uri: effectiveStreamUrl,
          metadata: {
            title: episodeTitle || 'Video',
            artist: (episodes[0]?.show as any)?.title,
            artwork: showThumbnail || thumbnailUrl,
          },
        });
        preLoadedUrlRef.current = effectiveStreamUrl;

        // Try to restore playing state after replace if it was playing before
        if (wasPlayingBeforeReplace) {
          // Give the player a short moment to accept the new source, but avoid long blocking
          setTimeout(() => {
            try {
              if (!player.playing) {
                safePlay();
              }
            } catch (e) {
              // ignore
            }
          }, 120);
        }

        // Reset states for new source
        setPlayerInitialized(true); // Mark player as initialized with new source
      } catch (error) {
        setPlayerInitialized(false);
      }
    };

    initializePlayerSource();
  }, [player, effectiveStreamUrl, episodeId, isActive, loadingStream, safePause, safePlay]);

  useEffect(() => {
    if (!isActive) return;

    // Try playback data first, fallback to episodes array
    const newShowId = episodePlayback?.show_id || episodes[0]?.show?.id;

    if (!newShowId) {
      setShowId(null);
      return;
    }

    if (newShowId === showId) {
      return;
    }
    setShowId(newShowId);

    if (showBookmarkState?.showId === newShowId) {
      setLocalIsInList(showBookmarkState?.isBookmarked ?? false);
      return;
    }

    const bookmarkStatus = episodePlayback?.is_show_saved === true;
    setLocalIsInList(bookmarkStatus);
    if (setShowBookmarkState) {
      setShowBookmarkState({ showId: newShowId, isBookmarked: bookmarkStatus });
    }
  }, [
    isActive,
    episodePlayback?.show_id,
    episodePlayback?.is_show_saved,
    showId,
    episodes,
    showBookmarkState,
    setShowBookmarkState,
  ]);

  // Notify parent component about modal state changes to control FlatList scrolling
  useEffect(() => {
    onModalStateChange?.(modalStateMachine.isModalOpen);
  }, [modalStateMachine.isModalOpen, onModalStateChange]);

  const currentSeasonNumber = episodePlayback?.season_number;

  // Handle Android back button to close modals instead of navigating back
  useEffect(() => {
    const backAction = () => {
      // Check for modals that don't use react-native-modal (none currently)
      // All modals now use react-native-modal which handles back button automatically

      // If no custom modals are open, allow default back action (navigate back)
      return false;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);

    return () => backHandler.remove();
  }, []);

  // Resume playback after player reinitialization (e.g., after language switch)
  useEffect(() => {
    if (playerInitialized && pendingPlaybackResumption && !userPaused && !isLocked) {
      setPendingPlaybackResumption(false);
      // The main playback control effect will handle starting playback
    }
  }, [playerInitialized, pendingPlaybackResumption, userPaused, isLocked]);

  const addToList = async () => {
    if (!showId) {
      handleError(new Error('Show ID not available'), 'VideoScreen.addToList', {
        showAlert: true,
        fallbackMessage: 'Unable to bookmark show. Please try again.',
      });
      return;
    }

    // 1. Optimistic UI: update local + context immediately
    setLocalIsInList(true);
    addBookmarkedShow(showId);
    if (setShowBookmarkState) {
      setShowBookmarkState({ showId, isBookmarked: true });
    }

    try {
      // 2. Await API call
      await bookmarkShow(showId);

      // 3. On success: update MMKV cache to match UI
      const showData = episodes[0]?.show;
      if (showData) {
        await myListCacheService.optimisticAddFollowing(cacheScope, {
          id: showData.id,
          title: showData.title,
          description: showData.description,
          thumbnail: showData.thumbnail,
          genre: showData.genre,
          episode_count: showData.episode_count,
        });
      }

      trackEvent('show_bookmarked_from_video', {
        show_id: showId,
        episode_id: episodeId,
      }).catch(() => {});
    } catch (e) {
      // 4. On failure: revert UI + context only (cache was never touched)
      setLocalIsInList(false);
      removeBookmarkedShow(showId);
      if (setShowBookmarkState) {
        setShowBookmarkState({ showId, isBookmarked: false });
      }
      handleError(e, 'VideoScreen.addToList', {
        showAlert: true,
        fallbackMessage: 'Failed to bookmark show. Please try again.',
        retryCallback: addToList,
      });
    }
  };

  const removeFromList = async () => {
    if (!showId) {
      handleError(new Error('Show ID not available'), 'VideoScreen.removeFromList', {
        showAlert: true,
        fallbackMessage: 'Unable to remove bookmark. Please try again.',
      });
      return;
    }

    // 1. Optimistic UI: update local + context immediately
    setLocalIsInList(false);
    removeBookmarkedShow(showId);
    if (setShowBookmarkState) {
      setShowBookmarkState({ showId, isBookmarked: false });
    }

    try {
      // 2. Await API call
      await unbookmarkShow(showId);

      // 3. On success: update MMKV cache to match UI
      await myListCacheService.optimisticRemoveFollowing(cacheScope, showId);

      trackEvent('show_unbookmarked_from_video', {
        show_id: showId,
        episode_id: episodeId,
      }).catch(() => {});
    } catch (e) {
      // 4. On failure: revert UI + context only (cache was never touched)
      setLocalIsInList(true);
      addBookmarkedShow(showId);
      if (setShowBookmarkState) {
        setShowBookmarkState({ showId, isBookmarked: true });
      }
      handleError(e, 'VideoScreen.removeFromList', {
        showAlert: true,
        fallbackMessage: 'Failed to remove bookmark. Please try again.',
        retryCallback: removeFromList,
      });
    }
  };

  const handleAddToList = () => {
    if (isInList) removeFromList();
    else addToList();
  };

  // Fetches and caches video stream data for active episodes using new cache system
  useEffect(() => {
    if (!isActive) return; // Only fetch for the active episode

    if (!episodePlayback && !isLoadingEpisodes) return;

    // Check cache first using new video cache system (language-aware)
    const cachedStreamData = getCachedStream(episodeId, selectedLanguage);
    if (cachedStreamData) {
      setStreamData(cachedStreamData);

      // Initialize current playing language from cached stream data
      if (cachedStreamData.language?.code) {
        setCurrentPlayingLanguage(cachedStreamData.language.code);
      }

      // Mark as complete since we have cached data
      setIsInitialLoadComplete(true);
      return;
    }

    const canAccess = episodePlayback?.has_access === true;
    const hasStreamUrl = streamData?.stream_url != null;

    // If episode has access and we have stream data in playback, use it
    if (canAccess && episodePlayback?.stream_data?.stream_url) {
      setStreamData(episodePlayback.stream_data);
      setIsInitialLoadComplete(true);
      return;
    }

    // If no access, set stream data to null (locked state)
    if (!canAccess && episodePlayback) {
      setStreamData(episodePlayback?.stream_data ?? null);
      setIsInitialLoadComplete(true);
      return;
    }

    if (hasStreamUrl) {
      return;
    }

    // At this point: has access but no stream URL - fetch it using new cache system
    let cancelled = false;
    const fetchStreamUrl = async () => {
      setLoadingStream(true);

      try {
        const startTime = Date.now();
        const result = await executeWithRetry(
          async () => {
            // Use new video cache system to get stream data (language-aware)
            const streamData = await getCachedOrFetchStream(episodeId, selectedLanguage);

            if (!cancelled && streamData) {
              const fetchTime = Date.now() - startTime;
              setStreamData(streamData);

              // Update current playing language from stream data (handles fallback)
              if (streamData.language?.code) {
                setCurrentPlayingLanguage(streamData.language.code);
              }
            }

            return streamData;
          },
          'VideoScreen.fetchStreamUrl',
          3 // max retries
        );

        // If result is null, executeWithRetry already handled the error
        if (result === null && !cancelled) {
          setStreamData(null);
        }
      } catch (err) {
        if (!cancelled) setStreamData(null);
      } finally {
        if (!cancelled) {
          setLoadingStream(false);
          // Mark initial load as complete once stream data is ready
          setIsInitialLoadComplete(true);
        }
      }
    };
    fetchStreamUrl();
    return () => {
      cancelled = true;
    };
  }, [
    isActive,
    episodeId,
    episodePlayback,
    executeWithRetry,
    isLoadingEpisodes,
    selectedLanguage,
    getCachedStream,
    getCachedOrFetchStream,
  ]);

  // Pre-warm Step 1: Populate streamData from cache for next video only.
  // Only runs on the single N+1 video (isNextVideo) to avoid OOM from multiple players.
  // Uses selectedLanguage to match the language-aware cache key from prefetch.
  useEffect(() => {
    if (!isNextVideo || isActive) return;
    if (streamData?.stream_url) return;

    const cachedStreamData = getCachedStream(episodeId, selectedLanguage);
    if (cachedStreamData?.stream_url) {
      setStreamData(cachedStreamData);
      return;
    }

    // Poll since prefetch runs asynchronously on the active video's side
    const pollInterval = setInterval(() => {
      const cached = getCachedStream(episodeId, selectedLanguage);
      if (cached?.stream_url) {
        setStreamData(cached);
        clearInterval(pollInterval);
      }
    }, 1000);

    return () => clearInterval(pollInterval);
  }, [isNextVideo, isActive, episodeId, selectedLanguage, streamData?.stream_url, getCachedStream]);

  // Pre-warm Step 2: Load source into the next video's player (no playback).
  // Only runs on the single N+1 video — calls replaceAsync to parse HLS manifest
  // and configure decoder WITHOUT playing. Eliminates ~100-300ms when becoming active.
  // Uses a module-level lock to ensure only ONE replaceAsync is in-flight across ALL
  // VideoScreen instances, preventing OOM from concurrent native decoder allocations
  // during rapid scrolling on Android (200MB heap limit).
  useEffect(() => {
    if (!isNextVideo || isActive) return;
    if (!effectiveStreamUrl) return;
    if (!player) return;
    if (preLoadedUrlRef.current === effectiveStreamUrl) return;

    // Skip if any pre-warm replaceAsync is already in-flight (global lock)
    if (globalPreWarmInFlight) return;

    let cancelled = false;

    const preWarmPlayer = async () => {
      try {
        if (typeof player.replaceAsync !== 'function') return;

        globalPreWarmInFlight = true;

        try {
          if (player.playing) player.pause();
        } catch {}

        await player.replaceAsync({
          uri: effectiveStreamUrl,
          metadata: {
            title: episodeTitle || 'Video',
            artist: (episodes[0]?.show as any)?.title,
            artwork: showThumbnail || thumbnailUrl,
          },
        });

        if (!cancelled) {
          preLoadedUrlRef.current = effectiveStreamUrl;
          try {
            if (player.playing) player.pause();
          } catch {}
        }
      } catch {
        // Silent fail — active-mode effect will load normally
      } finally {
        globalPreWarmInFlight = false;
      }
    };

    preWarmPlayer();
    return () => {
      cancelled = true;
    };
  }, [isNextVideo, isActive, effectiveStreamUrl, player, episodeId]);

  // Initialize available qualities from frontend quality mapping
  useEffect(() => {
    const qualities = Object.keys(QUALITY_BANDWIDTH_MAP);
    setAvailableQualities(qualities);
  }, []);

  // Handle position restoration after quality change
  useEffect(() => {
    if (player == null || pendingPositionRestore === null) {
      return;
    }

    console.log('[PositionRestore] Starting restore to:', pendingPositionRestore);

    let cancelled = false;
    const targetPosition = pendingPositionRestore;
    let attempts = 0;
    const maxAttempts = 20;
    const toleranceSeconds = 0.35;
    const scheduledTimers: Array<NodeJS.Timeout> = [];

    const finalizeRestore = (resume: boolean) => {
      if (cancelled) return;
      setPendingPlaybackRestore(false);
      setSourceChangeInProgress(false);
      sourceChangeStartRef.current = null;
      if (resume) {
        // Start playback first (still behind thumbnail overlay), then reveal
        // after a short delay so the player renders the correct frame
        safePlay();
        const revealTimer = setTimeout(() => {
          if (!cancelled) {
            setPendingPositionRestore(null);
          }
        }, 150);
        scheduledTimers.push(revealTimer);
      } else {
        setPendingPositionRestore(null);
      }
    };

    const schedule = (callback: () => void, delay: number) => {
      const timer = setTimeout(() => {
        const index = scheduledTimers.indexOf(timer);
        if (index >= 0) {
          scheduledTimers.splice(index, 1);
        }
        callback();
      }, delay);
      scheduledTimers.push(timer);
    };

    const attemptSeek = () => {
      if (cancelled) return;

      const currentPlayer = player;
      attempts += 1;

      try {
        const duration = currentPlayer?.duration ?? 0;
        if (!currentPlayer || duration <= 0) {
          if (attempts < maxAttempts) {
            schedule(attemptSeek, 60);
          } else {
            finalizeRestore(pendingPlaybackRestore);
          }
          return;
        }

        // Try direct assignment first for immediate resume
        try {
          currentPlayer.currentTime = targetPosition;
        } catch {
          safeSeek(targetPosition);
        }

        // Verify the seek landed close enough to the original position
        schedule(() => {
          if (cancelled) return;

          try {
            const currentTime = currentPlayer.currentTime ?? 0;
            const positionDelta = Math.abs(currentTime - targetPosition);

            if (positionDelta <= toleranceSeconds || attempts >= maxAttempts) {
              finalizeRestore(pendingPlaybackRestore);
            } else {
              if (attempts < maxAttempts) {
                schedule(attemptSeek, 40);
              } else {
                safeSeek(targetPosition);
                finalizeRestore(pendingPlaybackRestore);
              }
            }
          } catch {
            if (attempts < maxAttempts) {
              attemptSeek();
            } else {
              safeSeek(targetPosition);
              finalizeRestore(pendingPlaybackRestore);
            }
          }
        }, 80);
      } catch {
        if (attempts < maxAttempts) {
          schedule(attemptSeek, 80);
        } else {
          safeSeek(targetPosition);
          finalizeRestore(pendingPlaybackRestore);
        }
      }
    };

    attemptSeek();

    return () => {
      cancelled = true;
      scheduledTimers.forEach(clearTimeout);
    };
  }, [player, pendingPositionRestore, pendingPlaybackRestore, safePlay, safeSeek]);

  // Auto-unlock the current episode (used by lock detection when autoUnlockEnabled is true).
  // Uses a ref guard (not isUnlocking state) to prevent the loop:
  // deductCoins → userBalance change → effect re-fires → would unlock again.
  const handleAutoUnlock = useCallback(
    async (episode: any) => {
      if (autoUnlockInProgressRef.current) return;
      autoUnlockInProgressRef.current = true; // synchronous guard — prevents re-entry before any await
      const coinCost = episode.coin_cost || 0;
      setIsUnlocking(true);
      try {
        deductCoins(coinCost);
        const response = await spendCoins(episode.id, coinCost, selectedLanguage);
        const unlockStreamData = response.data?.stream_data;
        if (unlockStreamData) {
          setCachedStream(episode.id, unlockStreamData, selectedLanguage);
          setStreamData(unlockStreamData);
        }
        markEpisodeUnlocked?.(episode.id);
        refreshPlaybackData?.(episode.id);
        AnalyticsService.logEvent('auto_unlock_triggered', {
          episode_id: episode.id,
          coin_cost: coinCost,
        });
      } catch (error: any) {
        autoUnlockInProgressRef.current = false; // allow retry on error
        refreshBalance(true);
        handleError(error, 'VideoScreen.handleAutoUnlock', {
          showAlert: true,
          fallbackMessage:
            'Failed to auto-unlock episode. Your coins have not been deducted. Please try again.',
        });
      } finally {
        setIsUnlocking(false);
      }
    },
    [
      deductCoins,
      selectedLanguage,
      refreshPlaybackData,
      markEpisodeUnlocked,
      refreshBalance,
      handleError,
      setCachedStream,
    ]
  );

  // Check if episode is locked — auto-unlock if preference enabled, else show unlock modal
  useEffect(() => {
    if (!isActive) return;

    const currentEp = episodes.find((ep) => ep.id === episodeId);
    if (!currentEp) return;

    const isLocked = currentEp.locked === true;

    if (isLocked) {
      setCurrentEpisode(currentEp);
      const isTicketMode = showLevelUnlockEnabled && !coinSystemEnabled && !membershipEnabled;

      if (isTicketMode) {
        setEpisodeUnlockSheetVisible(true);
      } else {
        const episodeCost = currentEp.coin_cost || 0;
        const hasInsufficientCoins = (userBalance || 0) < episodeCost;
        setShowInsufficientCoinsMessage(hasInsufficientCoins);

        if (autoUnlockEnabled && !hasInsufficientCoins) {
          handleAutoUnlock(currentEp);
        } else {
          modalStateMachine.showModal('unlock', currentEp);
          refreshBalance(true);
        }
      }
    } else {
      modalStateMachine.closeModal();
      setEpisodeUnlockSheetVisible(false);
    }
  }, [
    isActive,
    episodeId,
    episodes,
    refreshBalance,
    coinSystemEnabled,
    userBalance,
    navigation,
    autoUnlockEnabled,
    handleAutoUnlock,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (navigatedToMembershipRef.current) {
        navigatedToMembershipRef.current = false;
        const currentEp = episodes.find((ep) => ep.id === episodeId);
        if (currentEp && currentEp.locked === true) {
          setEpisodesVisible(true);
        }
      }
    }, [episodes, episodeId])
  );

  // Safe wrapper for playingChange event to prevent "shared object released" errors
  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: (() => {
      try {
        return player?.playing ?? false;
      } catch (error) {
        // Player in invalid state during transition
        return false;
      }
    })(),
  });

  const { status } = useEvent(player, 'statusChange', {
    status: player?.status ?? 'idle',
  });

  // Mark video as started only when the player is actually playing (first frame visible).
  // This keeps the loader + thumbnail overlay visible until real playback begins,
  // preventing the black flash and premature play-button visibility.
  useEffect(() => {
    if (isActive && isPlaying && !videoStarted) {
      setVideoStarted(true);
      onVideoLoaded?.();
    }
  }, [isActive, isPlaying, videoStarted, onVideoLoaded]);

  // Show error modal when player enters error state
  useEffect(() => {
    if (!isActive) return;
    if (status === 'error' && streamData?.stream_url && !isLocked) {
      setVideoErrorVisible(true);
    }
  }, [status, isActive, streamData?.stream_url, isLocked]);

  // Show error modal if stream URL exists but playback doesn't start within 15s
  useEffect(() => {
    if (!isActive || !streamData?.stream_url || isLocked || loadingStream || userPaused) return;
    if (videoStarted || videoErrorVisible) return;

    const timeout = setTimeout(() => {
      if (!videoStarted && isActive && streamData?.stream_url) {
        setVideoErrorVisible(true);
      }
    }, 15000);

    return () => clearTimeout(timeout);
  }, [
    isActive,
    streamData?.stream_url,
    isLocked,
    loadingStream,
    userPaused,
    videoStarted,
    videoErrorVisible,
  ]);

  // Reset error modal on episode change
  useEffect(() => {
    setVideoErrorVisible(false);
    setVideoErrorRetrying(false);
  }, [episodeId]);

  useEffect(() => {
    if (!isActive || !player || !player.duration) return;

    const currentTime = player.currentTime ?? 0;
    const duration = player.duration ?? 0;
    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
    const isAtEnd = duration > 0 && currentTime >= duration - 2;
    const hasEnded = (status === 'idle' && isAtEnd) || progressPercent >= 98;

    if (hasEnded && !autoPlayTriggeredRef.current) {
      triggerAutoPlay();
    }
  }, [status, isActive, player, triggerAutoPlay]);

  // Initialize video debugging (development only)
  const { logState } = useVideoPlayerDebug(
    episodeId,
    player,
    isActive,
    isPlaying,
    loadingStream,
    userPaused,
    isLocked,
    streamData
  );

  // Controls video playback based on screen visibility and audio track readiness
  // Manage play/pause based on active state & user intent
  useEffect(() => {
    if (!player || !playerInitialized) return;

    if (isActive) {
      // Only start playback when ALL conditions are met
      // Block autoplay until metadata is available so we know whether a resume
      // seek is needed. Without this, the player starts at position 0 and then
      // jumps to the resume position once metadata arrives.
      const shouldAutoplay =
        !userPaused &&
        !isLocked &&
        streamData?.stream_url &&
        !loadingStream &&
        !sourceChangeInProgress &&
        pendingPositionRestore === null &&
        episodeMetadata !== null;

      if (shouldAutoplay) {
        if (!player.playing) {
          logState('PLAY_ATTEMPTED');
          safePlay();
          logStart(selectedQuality, selectedLanguage);
          // Don't set videoStarted here — wait for playingChange event
          // so the loader/thumbnail stays visible until the first frame renders.
        } else {
          setVideoStarted(true);
          onVideoLoaded?.();
        }
      } else {
        if (
          player.playing &&
          (userPaused ||
            isLocked ||
            loadingStream ||
            !streamData?.stream_url ||
            pendingPositionRestore !== null ||
            (sourceChangeInProgress &&
              sourceChangeStartRef.current &&
              Date.now() - sourceChangeStartRef.current > 350))
        ) {
          logState('PAUSE_CONDITION_MET');
          safePause();
          logPause(currentTime);
        }
      }
    } else {
      // Immediately pause when not active (out of focus/scroll)
      if (player.playing) {
        logState('PAUSE_INACTIVE');
        safePause();
        logPause(currentTime);
      }
    }
  }, [
    isActive,
    userPaused,
    isLocked,
    loadingStream,
    streamData?.stream_url,
    player,
    playerInitialized,
    logStart,
    logPause,
    selectedQuality,
    selectedLanguage,
    currentTime,
    safePlay,
    safePause,
    episodeId,
    sourceChangeInProgress,
    pendingPositionRestore,
    episodeMetadata,
  ]);

  // Receives playback position updates from VideoProgressTracker component for tracking only
  const handleCurrentTimeUpdate = (time: number) => {
    setCurrentTime(time);

    // Track video progress for analytics
    if (player?.duration) {
      const progressPercent = (time / player.duration) * 100;
      logProgress(time, player.duration);

      // Track completion when video reaches 98% or near end
      if (progressPercent >= 98 && time > 0) {
        logComplete(player.duration);

        if (!autoPlayTriggeredRef.current) {
          triggerAutoPlay();
        }
      }
    }
  };

  const lastLoggedSecondRef = useRef(-1);
  useEffect(() => {
    if (!isActive || !isPlaying) return;

    const currentSecond = Math.floor(currentTime);
    if (currentSecond !== lastLoggedSecondRef.current) {
      lastLoggedSecondRef.current = currentSecond;
    }
  }, [currentTime, isPlaying, isActive, player?.duration, episodeId]);

  useEffect(() => {
    lastLoggedSecondRef.current = -1;
  }, [episodeId]);

  useEffect(() => {
    if (!isActive || !player || !player.duration) return;
    const completionCheckInterval = setInterval(() => {
      try {
        const currentTime = player.currentTime ?? 0;
        const duration = player.duration ?? 0;
        const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

        if (progressPercent >= 98 && !autoPlayTriggeredRef.current) {
          triggerAutoPlay();
        }
      } catch {
        // Player may have been released
      }
    }, 2000);

    return () => {
      clearInterval(completionCheckInterval);
    };
  }, [isActive, player, player?.duration, triggerAutoPlay]);

  // Hybrid prefetch approach:
  // 1. Early prefetch: Metadata (next 2) + stream URL (next 1) — 2s after video starts
  useEffect(() => {
    if (!isActive || !videoStarted) return;

    const prefetchTimer = setTimeout(() => {
      // Prefetch metadata for next 2 episodes
      prefetchNextEpisodes(episodeId, episodes, 2, 0);
      // Prefetch stream URL for the immediate next episode (language-aware)
      prefetchStreamForNextEpisode(episodeId, episodes, selectedLanguage);
    }, 2000);

    return () => {
      clearTimeout(prefetchTimer);
    };
  }, [
    isActive,
    videoStarted,
    episodeId,
    episodes,
    selectedLanguage,
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
  ]);

  // 2. Late prefetch: Stream URL (when 90% through video or <2 min remaining)
  const streamPrefetchedRef = useRef(false);

  useEffect(() => {
    // Reset prefetch flag when episode changes
    streamPrefetchedRef.current = false;
  }, [episodeId]);

  useEffect(() => {
    // Only require isActive and videoStarted
    if (!isActive || !videoStarted) {
      return;
    }
    if (!player?.duration || player.duration <= 0) {
      return;
    }
    if (streamPrefetchedRef.current) {
      return; // Already prefetched
    }

    // Check player progress every 2 seconds for stream prefetch
    const checkInterval = setInterval(() => {
      try {
        if (!player || !player.playing) return;

        const currentTime = player.currentTime ?? 0;
        const currentProgress = (currentTime / player.duration) * 100;
        const timeRemaining = player.duration - currentTime;

        // Trigger stream prefetch when EITHER:
        // 1. User is 90% through video, OR
        // 2. Less than 2 minutes remaining (whichever comes first)
        const shouldPrefetchStream = currentProgress >= 90 || timeRemaining <= 120;

        if (shouldPrefetchStream && !streamPrefetchedRef.current) {
          streamPrefetchedRef.current = true;
          prefetchStreamForNextEpisode(episodeId, episodes, selectedLanguage);
        }
      } catch (error) {
        // Player released or in invalid state
      }
    }, 2000); // Check every 2 seconds

    return () => {
      clearInterval(checkInterval);
    };
  }, [
    isActive,
    videoStarted,
    player,
    player?.duration,
    episodeId,
    episodes,
    selectedLanguage,
    prefetchStreamForNextEpisode,
  ]);

  // Real-time slider position updates
  // pendingSeekValueRef is read directly on every frame — no dep needed, no restarts on seek.
  useEffect(() => {
    if (!isActive || !player) return;

    let animationFrame: number;
    let stopped = false;
    let frameCount = 0;
    let lastLoggedSlider = -1;
    let lastSubtitleSecond = -1; // track last second we called setSliderCurrentTime

    const updateSliderPosition = () => {
      if (stopped) return;

      try {
        if (player && typeof player.currentTime === 'number') {
          const newTime = player.currentTime ?? 0;
          const pending = pendingSeekValueRef.current;
          frameCount++;

          // Determine display time (pinned at pending target while seek is in-flight).
          let displayTime: number;
          if (pending !== null) {
            const delta = Math.abs(newTime - pending);
            if (frameCount % 6 === 0) {
            }
            // 3s tolerance covers HLS keyframe gaps (typically 2–4s apart).
            // NOTE: do NOT add a newTime > pending overshoot guard — it immediately
            // clears backward seeks (e.g. seeking from 145s → 36s: 145 > 36 = true).
            if (delta <= 3.0) {
              pendingSeekValueRef.current = null;
              displayTime = newTime;
            } else {
              displayTime = pending; // still seeking — pin at target
            }
          } else {
            displayTime = newTime;
            if (frameCount % 60 === 0) {
              const sliderDrift = Math.abs(newTime - lastLoggedSlider);
              lastLoggedSlider = newTime;
            }
          }

          // Always update ref (zero cost, used for quality-change snapshots etc.)
          sliderCurrentTimeRef.current = displayTime;

          // Only update React state when the displayed second changes (~1 update/sec max).
          // Subtitle cues last multiple seconds so 1-second precision is more than enough.
          // This prevents VideoScreen from re-rendering on every RAF frame.
          const displaySecond = Math.floor(displayTime);
          if (displaySecond !== lastSubtitleSecond) {
            lastSubtitleSecond = displaySecond;
            setSliderCurrentTime(displayTime);
          }

          // Seekbar fill — update shared value every frame (runs on JS thread,
          // UI thread reads it via useAnimatedStyle, no re-render triggered).
          if (!isInteractingRef.current && seekDurationRef.current > 0) {
            seekProgressShared.value = displayTime / seekDurationRef.current;
          }
        } else {
        }

        if (!stopped) {
          animationFrame = requestAnimationFrame(updateSliderPosition);
        }
      } catch (e) {
        stopped = true;
      }
    };

    animationFrame = requestAnimationFrame(updateSliderPosition);

    return () => {
      stopped = true;
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [player, isActive]); // pendingSeekValue removed — read via ref on every frame

  // Calculates video duration for UI slider
  useEffect(() => {
    if (player?.duration && player.duration > 0) {
      setDuration(player.duration);
    } else if (durationSeconds > 0) {
      setDuration(durationSeconds);
    }
  }, [durationSeconds, player?.duration]);

  // Applies playback speed changes to the video player instance
  useEffect(() => {
    if (player) player.playbackRate = playbackSpeed;
  }, [playbackSpeed, player]);

  // Immediate pause and reset to start when video becomes inactive (out of focus/scroll)
  useEffect(() => {
    if (!isActive && player) {
      if (player.playing) {
        logState('IMMEDIATE_PAUSE_OUT_OF_FOCUS');
        safePause();
      }
      // Reset position to 0 so returning to this episode always starts fresh
      try {
        player.currentTime = 0;
      } catch {
        safeSeek(0);
      }
    }
  }, [isActive, player, safePause, safeSeek, logState]);

  useEffect(() => {
    if (!player) return;
    try {
      player.showNowPlayingNotification = isActive;
    } catch {
      console.warn('Failed to update Now Playing notification state');
    }
  }, [isActive, player]);

  // Emergency pause when no stream URL available but player is playing (prevents audio-only)
  useEffect(() => {
    if (player && player.playing && !streamData?.stream_url) {
      logState('EMERGENCY_PAUSE_NO_SOURCE');
      safePause();
    }
  }, [player, streamData?.stream_url, safePause, logState]);

  // Self-heal on foreground: retry stream fetch + resume playback for the active episode
  useEffect(() => {
    if (!isActive) return;

    const subscription = AppState.addEventListener('change', async (nextState) => {
      // Only pause on full background (home button / app switch).
      // 'inactive' fires for notification center, control center, Face ID —
      // video should keep playing in those cases.
      if (nextState === 'background') {
        // Pause video but keep player alive for Now Playing controls.
        // Don't set userPaused — so Now Playing play button works without
        // useVideoPlayback hook fighting it.
        try {
          player.pause();
          player.showNowPlayingNotification = true;
        } catch {}

        // Fire a local notification so tapping it opens the app and resumes video
        const title = episodes[0]?.show?.title || 'Kadhai Shorts';
        const body = episodeTitle || 'Tap to resume watching';
        Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data: {
              deeplink_path: `video/${episodeId}`,
              episode_id: episodeId,
            },
          },
          trigger: null,
        })
          .then((id) => {
            bgNotificationIdRef.current = id;
          })
          .catch(() => {});
        return;
      }

      if (nextState !== 'active') return;

      // Dismiss the background notification when returning to app
      if (bgNotificationIdRef.current) {
        Notifications.dismissNotificationAsync(bgNotificationIdRef.current).catch(() => {});
        bgNotificationIdRef.current = null;
      }

      // Re-fetch stream URL if lost while backgrounded
      if (!streamData?.stream_url && !loadingStream && !isLocked) {
        try {
          setLoadingStream(true);
          const freshStream = await getCachedOrFetchStream(episodeId, selectedLanguage);
          if (freshStream) {
            setStreamData(freshStream);
          }
        } catch {
          // silent — user can pull to retry
        } finally {
          setLoadingStream(false);
        }
      }
    });

    return () => subscription.remove();
  }, [
    isActive,
    episodeId,
    selectedLanguage,
    streamData?.stream_url,
    player,
    loadingStream,
    isLocked,
    getCachedOrFetchStream,
  ]);

  // Reset userPaused when episode changes & becomes active (optional design choice)
  useEffect(() => {
    if (isActive) {
      setUserPaused(false);
      autoPlayTriggeredRef.current = false;
    }
    // Clear any pending seek when episode changes
    pendingSeekValueRef.current = null;
  }, [episodeId, isActive]);

  useEffect(() => {
    setIsInitialLoadComplete(false);
    setUnlockErrorVisible(false);
    setUnlockErrorData(null);
  }, [episodeId]);

  // Auto-play when returning from notification tap
  // Consumes the auto-play flag set by VideoFeedScreen when navigating from notification
  useEffect(() => {
    if (!isActive || autoPlayEpisodeId !== episodeId) {
      return;
    }

    // Wait for player to be fully ready before auto-playing
    if (!playerInitialized || !player || !streamData?.stream_url || loadingStream || isLocked) {
      return;
    }

    // Force play by clearing userPaused state and directly starting playback
    setUserPaused(false);

    // Small delay to let state settle, then force play
    const playTimer = setTimeout(() => {
      if (player && !player.playing) {
        safePlay();
      }
    }, 100);

    consumeAutoPlay();

    return () => clearTimeout(playTimer);
  }, [
    isActive,
    autoPlayEpisodeId,
    episodeId,
    playerInitialized,
    player,
    streamData?.stream_url,
    loadingStream,
    isLocked,
    consumeAutoPlay,
    safePlay,
  ]);

  // Handles episode unlock with coin payment
  const handleUnlock = async () => {
    if (!currentEpisode || isUnlocking) {
      return;
    }

    const coinCost = currentEpisode.coin_cost || 0;

    setIsUnlocking(true);
    try {
      // Optimistically deduct coins from balance (instant UI feedback)
      deductCoins(coinCost);

      const response = await spendCoins(currentEpisode.id, coinCost, selectedLanguage);

      modalStateMachine.transitionToModal('success', currentEpisode);

      // Use stream_data from unlock response for immediate playback (no extra round-trip)
      if (response.data?.stream_data) {
        setStreamData(response.data.stream_data);
      } else {
        await refreshPlaybackData?.(currentEpisode.id);
      }

      // Optimistically mark episode unlocked in parent state (no full re-fetch)
      markEpisodeUnlocked?.(currentEpisode.id);

      if (episodesVisible) {
        setEpisodesVisible(false);
        setTimeout(() => setEpisodesVisible(true), 100);
      }
    } catch (error: any) {
      // Rollback optimistic balance deduction on failure
      refreshBalance(true);

      handleError(error, 'VideoScreen.handleUnlock', {
        showAlert: true,
        fallbackMessage:
          'Failed to unlock episode. Your coins have not been deducted. Please try again.',
        retryCallback: handleUnlock,
      });
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleUnlockModalClose = () => {
    modalStateMachine.closeModal();
  };

  const handleUnlockSuccessModalClose = () => {
    modalStateMachine.closeModal();
  };

  // Handle after successful coin purchase
  const handlePurchaseSuccess = () => {
    refreshBalance(true);
    setShowInsufficientCoinsMessage(false);
    modalStateMachine.transitionToModal('unlock', currentEpisode);
  };

  // Handle content purchase (episode or series unlock via IAP)
  const handleContentPurchase = async (type: 'episode' | 'series') => {
    const ep = currentEpisode;
    const showObj = ep?.show || episodes[0]?.show;
    if (!ep || !showObj) return;

    const platformStoreId = type === 'episode' ? 'episode_unlock_2' : 'series_unlock_15';

    setContentPurchaseLoading(true);
    try {
      const result = await ContentPurchaseService.purchaseContent({
        platformStoreId,
        episodeId: type === 'episode' ? ep.id : undefined,
        showId: showObj.id,
      });

      if (result.success) {
        setEpisodeUnlockSheetVisible(false);

        if (type === 'series') {
          // Unlock all episodes in state
          episodes.forEach((episode: any) => {
            if (episode.locked) {
              markEpisodeUnlocked?.(episode.id);
            }
          });
        } else {
          markEpisodeUnlocked?.(ep.id);
        }

        // Refresh playback data to get stream URL
        await refreshPlaybackData?.(ep.id);
      } else if (result.error && !result.error.includes('cancelled')) {
        handleError(new Error(result.error), 'VideoScreen.handleContentPurchase', {
          showAlert: true,
          fallbackMessage: result.error,
        });
      }
    } catch (error: any) {
      handleError(error, 'VideoScreen.handleContentPurchase', {
        showAlert: true,
        fallbackMessage: 'Failed to complete purchase. Please try again.',
      });
    } finally {
      setContentPurchaseLoading(false);
    }
  };

  const handleOpenEpisodesList = () => {
    setEpisodesVisible(true);
  };

  const handleEpisodesModalClose = () => {
    setEpisodesVisible(false);
  };

  const handleLanguageChange = async (newLanguage: string) => {
    if (!player) {
      return;
    }

    // Validate player object state before proceeding
    try {
      // Check if player methods are available
      if (typeof player.replaceAsync !== 'function' || typeof player.pause !== 'function') {
        return;
      }

      // Test player state access
      const _ = player.playing;
    } catch (playerStateError) {
      return;
    }
    if (newLanguage === selectedLanguage) return;

    const previousLanguage = selectedLanguage;
    const currentPosition = player?.currentTime || 0;
    const wasPlaying = player?.playing || false;

    setLanguageVisible(false);

    // Track audio track change analytics
    logAudioTrackChange(previousLanguage, newLanguage, currentPosition);

    try {
      // Show loading state for language switching
      setLoadingStream(true);

      // Request new stream URL for the selected language
      const switchResponse = await switchVideoLanguage({
        episode_id: episodeId,
        language_code: newLanguage,
      });

      if (switchResponse?.data) {
        const newStreamData = switchResponse.data.stream_data;

        // Update stream data
        setStreamData(newStreamData);

        // Update current playing language from new stream
        if (newStreamData.language?.code) {
          setCurrentPlayingLanguage(newStreamData.language.code);
        }

        // Update stream data to trigger player reinitialization
        if (newStreamData.stream_url) {
          try {
            setLanguageVisible(false);
            setSourceChangeInProgress(true);
            sourceChangeStartRef.current = Date.now();
            setPlayerInitialized(false); // Mark as needing reinitialization

            // Try to pre-warm the new stream URL (best-effort)
            try {
              if (newStreamData.stream_url && typeof fetch === 'function') {
                const headUrl = (newStreamData.stream_url as string).replace(/\.m3u8.*$/, '.m3u8');
                fetch(headUrl, { method: 'GET', cache: 'no-cache' }).catch(() => {});
              }
            } catch (e) {
              // ignore
            }

            // Prepare restoration states so the common restore effect will
            // seek back to the previous position and resume playback when ready
            setPendingPositionRestore(currentPosition);
            setPendingPlaybackRestore(wasPlaying);

            // Mutate stream data locally to trigger player replace
            setStreamData(newStreamData);

            // Attempt an immediate seek to reduce perceived interruption
            try {
              safeSeek(currentPosition);
            } catch {}
          } catch (error: any) {
            throw new Error(`Language switch error: ${error?.message || 'Unknown error'}`);
          }
        } else {
          throw new Error('No stream URL received for language switch');
        }

        // Update user preferences context (handles SecureStore in background)
        await setUserLanguage(newLanguage);

        // Track successful language URL switch (different from audio track change)
        AnalyticsService.logEvent('video_language_url_switch', {
          episode_id: episodeId,
          from_language: previousLanguage,
          to_language: newLanguage,
          provider: newStreamData.provider,
          switch_timestamp: new Date().toISOString(),
          current_position: currentPosition,
        });
      } else {
        throw new Error('Invalid response from language switch API');
      }
    } catch (error) {
      // Show error to user
      showErrorPopup('Language Switch Failed', 'Unable to switch language. Please try again.');

      // Revert UI state on error
      // selectedLanguage will remain as previous value since setUserLanguage wasn't called
    } finally {
      setLoadingStream(false);
    }
  };

  const handleQualityChange = async (newQuality: string) => {
    if (newQuality === selectedQuality) return;

    if (!isQualityAccessible(newQuality, isMember, hdQualityEnabled)) {
      setQualityVisible(false);
      if (membershipEnabled) {
        navigatedToMembershipRef.current = true;
        navigation.navigate('MembershipList' as never);
      }
      return;
    }

    if (streamData?.provider === 'bunny' && newQuality === '1080p') {
      console.warn('[QualityChange] BunnyCDN does not support 1080p, falling back to 720p');
      newQuality = '720p';
    }

    const previousQuality = selectedQuality;
    const currentPosition = sliderCurrentTimeRef.current;
    const wasPlaying = player?.playing || false;

    // Update quality state immediately for UI feedback
    setSelectedQuality(newQuality);
    setQualityVisible(false);

    // Prevent autoplay until we restore playback state
    setSourceChangeInProgress(true);
    sourceChangeStartRef.current = Date.now();
    setPlayerInitialized(false);

    // Track quality change analytics
    logQualityChange(previousQuality, newQuality, currentPosition);

    let streamUpdated = false;

    try {
      // Decide if we need a backend refresh first (token near expiry)
      let baseStreamUrl = streamData?.stream_url || '';
      if (!baseStreamUrl) throw new Error('No existing stream URL to modify');

      const expiresSoon = shouldRefreshBeforeQualityChange(streamData?.expires_at, 5);
      let refreshedData = streamData;
      if (expiresSoon) {
        // Fetch a fresh base URL without quality (fallback path)
        const refreshResponse = await getVideoStream({ episode_id: episodeId });
        if (refreshResponse?.data?.stream_data?.stream_url) {
          refreshedData = refreshResponse.data.stream_data;
          baseStreamUrl = refreshedData.stream_url;
        }
      }

      // Apply quality client-side based on provider
      const updatedUrl =
        streamData?.provider === 'bunny'
          ? applyQualityToBunnyUrl(baseStreamUrl, newQuality)
          : applyCloudflareQuality(baseStreamUrl, newQuality);

      // Try to pre-warm the updated URL by fetching its manifest / HEAD request where possible
      try {
        if (updatedUrl && typeof fetch === 'function') {
          const headUrl = updatedUrl.replace(/\.m3u8.*$/, '.m3u8');
          fetch(headUrl, { method: 'GET', cache: 'no-cache' }).catch(() => {});
        }
      } catch (e) {
        // ignore pre-warm failures
      }

      // Prepare restoration states before swapping URL
      setPendingPositionRestore(currentPosition);
      setPendingPlaybackRestore(wasPlaying);

      // Mutate stream data locally for instant switch
      const newStreamData = {
        ...refreshedData,
        stream_url: updatedUrl,
      };
      setStreamData(newStreamData);
      // Attempt an immediate seek to reduce perceived interruption
      try {
        safeSeek(currentPosition);
      } catch {}
      streamUpdated = true;

      const bandwidthHint = getBandwidthHint(newQuality);
      await sendQualityAnalytics({
        episode_id: episodeId,
        quality_chosen: newQuality,
        bandwidth_hint: bandwidthHint,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : 'native',
        network_type: (navigator as any)?.connection?.effectiveType || 'unknown',
      });
    } catch (error) {
      if (!streamUpdated) {
        setSelectedQuality(previousQuality);
        setSourceChangeInProgress(false);
        setPlayerInitialized(true);
        setPendingPositionRestore(null);
        setPendingPlaybackRestore(false);
      }
      try {
        await sendQualityAnalytics({
          episode_id: episodeId,
          quality_chosen: newQuality,
          bandwidth_hint: getBandwidthHint(newQuality),
          error_message: error instanceof Error ? error.message : 'unknown_error',
        });
      } catch (analyticsError) {
        console.warn('Failed to send quality failure analytics:', analyticsError);
      }
    }
  };

  const togglePlayback = () => {
    if (!player) return;

    const wasPlaying = player.playing;
    const currentTime = player.currentTime ?? 0;
    const duration = player.duration ?? 0;
    // Consider video ended if we're within last 0.5s OR >=98% OR native ended state
    const hasEnded =
      duration > 0 && (currentTime >= duration - 0.5 || currentTime / duration >= 0.98);

    if (wasPlaying) {
      // Pause - Medium haptic for important action
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      safePause();
      logPause(currentTime);
      setUserPaused(true);
    } else {
      // Play/Resume - Medium haptic for important action
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (hasEnded) {
        // Force restart from beginning for reliability (some devices keep ct at duration - epsilon)
        try {
          // Attempt clean seek to 0 before replay
          if (currentTime > 0.25) {
            safeSeek(0);
          } else {
            // Ensure internal state resets
            safeSeek(0);
          }
        } catch {}
        // Use safeReplay (has internal fallback) then confirm playback
        safeReplay();
        logStart(selectedQuality, selectedLanguage); // Treat as a new start
      } else {
        safePlay();
        logResume(currentTime);
      }
      setUserPaused(false);
    }

    if (controlTimeoutRef.current) clearTimeout(controlTimeoutRef.current);
  };

  const handleShare = async () => {
    try {
      // Clear auto-hide timer while share sheet is open
      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }

      // Create enhanced deep link with episode-specific URL
      const { buildSmartShareUrl } = await import('../utils/deeplink');
      const shareUrl: string = buildSmartShareUrl('video', { episodeId });

      const episodeName = episodeTitle || t('video_screen.share.fallback_episode_name');
      const fullLabel = seasonPrefix
        ? `${seasonPrefix} ${t('video_screen.episode_counter')} ${episodePosition}`
        : `${t('video_screen.episode_counter')} ${episodePosition}`;
      const episodeInfo = episodePosition ? `${fullLabel}: ${episodeName}` : episodeName;

      const shareMessage = `${t('video_screen.share.check_out_prefix')} ${episodeInfo}!\n\n${shareUrl}`;

      await Share.share({
        message: shareMessage,
        title: episodeTitle || t('video_screen.share.fallback_title'),
      });

      // Share sheet closed - restart overlay auto-hide timer if not paused
      if (overlayVisible && !userPaused) {
        startOverlayAutoHide();
      }
    } catch {
      // Handle share error
      const options = showErrorPopup(
        t('video_screen.share.error_title'),
        t('video_screen.share.error_message')
      );
      showPopupWithAutoClose(options);

      // Restart overlay timer even on error
      if (overlayVisible && !userPaused) {
        startOverlayAutoHide();
      }
    }
  };

  const handleVideoErrorRetry = async () => {
    setVideoErrorRetrying(true);
    try {
      setStreamData(null);
      setVideoStarted(false);
      preLoadedUrlRef.current = null;
      clearError();
      const freshStream = await getCachedOrFetchStream(episodeId, selectedLanguage);
      if (freshStream) {
        setStreamData(freshStream);
      }
      setVideoErrorVisible(false);
    } catch {
      // Keep modal visible on retry failure
    } finally {
      setVideoErrorRetrying(false);
    }
  };

  const handleZoomChange = (zoomed: boolean) => {
    setZoomToFill(zoomed);
    setShowZoomPopup(true);
    Animated.sequence([
      Animated.timing(popupOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.delay(1500),
      Animated.timing(popupOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => setShowZoomPopup(false));
  };

  // Show error modal if stream fails to load for unlocked episodes
  useEffect(() => {
    if (hasError && videoError && !isLocked && !streamData?.stream_url && !loadingStream) {
      setVideoErrorVisible(true);
    }
  }, [hasError, videoError, isLocked, streamData?.stream_url, loadingStream]);

  return (
    <ErrorBoundary>
      {isActive &&
        (zoomToFill ? (
          <StatusBar hidden={true} hideTransitionAnimation="none" />
        ) : (
          <StatusBar style="light" translucent={true} hidden={false} />
        ))}
      <View style={{ flex: 1, backgroundColor: 'black', overflow: 'hidden' }}>
        {/* Back Button */}
        <Animated.View
          style={{
            position: 'absolute',
            top: insets.top > 0 ? insets.top + screenHeight * 0.001 : scaleSize(20),
            left: scaleSize(16),
            zIndex: 99, // Ensure it's on top of other UI
            opacity: overlayOpacity,
          }}
          pointerEvents={overlayVisible ? 'box-none' : 'none'}
        >
          <BackButton
            onPress={() => {
              if (episodesVisible) {
                handleEpisodesModalClose();
              } else {
                if (navigation.canGoBack()) {
                  navigation.goBack();
                }
              }
            }}
            label={episodesVisible ? episodes[0]?.show?.title : ' '}
            color="#FFFFFF"
          />
        </Animated.View>

        {/* Video Progress Tracker Component */}
        <VideoProgressTracker
          player={player}
          episodeId={episodeId}
          duration={duration}
          isActive={isActive}
          onCurrentTimeUpdate={handleCurrentTimeUpdate}
        />

        {/* Video Player — render underneath loader so it initializes early */}
        {player && streamData?.stream_url ? (
          <VideoPlayerWrapper
            player={player}
            isPlaying={isPlaying && !isLocked && !loadingStream} // Don't play if locked or loading
            togglePlayback={isLocked ? () => {} : togglePlayback} // Disable toggle if locked
            onScreenTap={handleScreenTap}
            onTitlePress={() => {
              blockOverlayToggle();
              setEpisodesInitialTab('synopsis');
              setEpisodesVisible(true);
              unblockOverlayToggle();
            }}
            thumbnailUrl={displayThumbnail}
            wordArtUrl={wordArtUrl}
            showTitle={showTitle}
            duration={duration}
            episodeTitle={episodeTitle}
            episodePosition={episodePosition}
            showThumbnailOverlay={isLocked || !videoStarted || pendingPositionRestore !== null} // Show thumbnail until player is actually playing (and during resume seek to hide frame-0 flash)
            suppressPlayButton={
              sourceChangeInProgress || pendingPositionRestore !== null || !playPauseAllowed
            }
            showLoader={sourceChangeInProgress || pendingPositionRestore !== null}
            forceShowPlay={userPaused}
            showOverlayUI={overlayVisible}
            onZoomChange={handleZoomChange}
            initialZoomed={pinchToZoomEnabled ? zoomToFill : true}
            pinchEnabled={pinchToZoomEnabled}
            holdTo2xSpeedEnabled={holdTo2xSpeedEnabled}
            isPinchingShared={isPinchingShared}
            pinchAllowedShared={pinchAllowedShared}
          />
        ) : // Thumbnail fallback while player/stream not yet ready (avoids blank black screen)
        showThumbnail || thumbnailUrl ? (
          <Image
            source={{ uri: showThumbnail || thumbnailUrl }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        ) : null}

        {/* Loading overlay — only during actual data loading (episodes/playback/stream fetch).
            VideoPlayerWrapper's showThumbnailOverlay covers the gap between data-ready
            and first-frame, so no loader needed for pre-warmed videos. */}
        {isLoading && (
          <VideoLoadingScreen
            episodeTitle={episodeTitle || t('video_screen.loading')}
            seasonPrefix={seasonPrefix}
            episodePosition={episodePosition}
            thumbnailUrl={thumbnailUrl || showThumbnail}
            showEpisodeInfo={!!episodeTitle}
            estimatedLoadTime={1200}
          />
        )}

        {/* Non-intrusive network status banner (slides in from top) */}
        <VideoNetworkBanner
          playerStatus={status}
          isPlaying={isPlaying}
          videoStarted={videoStarted}
          isActive={isActive}
        />

        {/* Subtitle Overlay */}
        {captionSettings.enabled && activeCueText && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              zIndex: 12,
              alignItems: 'center',
              paddingHorizontal: 20,
              ...(captionSettings.position === 'bottom' && { bottom: scaleSize(140) }),
              ...(captionSettings.position === 'lower_middle' && { bottom: '30%' }),
              ...(captionSettings.position === 'middle' && { top: '42%' }),
            }}
          >
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 4,
                backgroundColor: captionSettings.showBackground
                  ? 'rgba(0, 0, 0, 0.65)'
                  : 'transparent',
              }}
            >
              <GlobalText
                style={{
                  color: '#FFFFFF',
                  textAlign: 'center',
                  fontSize:
                    captionSettings.fontSize === 'small'
                      ? 14
                      : captionSettings.fontSize === 'large'
                        ? 22
                        : 18,
                  fontWeight: '500',
                  textShadowColor: 'rgba(0, 0, 0, 0.8)',
                  textShadowOffset: { width: 1, height: 1 },
                  textShadowRadius: 2,
                }}
              >
                {activeCueText}
              </GlobalText>
            </View>
          </View>
        )}

        {/* Overlay Controls (My List wired) */}
        {overlayVisible && (
          <OverlayControls
            onSettingsPress={() => {
              blockOverlayToggle();
              setSettingsVisible(true);
              refetchAudioTracks();
              unblockOverlayToggle();
            }}
            onAddToList={() => {
              blockOverlayToggle();
              handleAddToList();
              unblockOverlayToggle();
            }}
            isInList={isInList}
            onShare={async () => {
              blockOverlayToggle();
              await handleShare();
              unblockOverlayToggle();
            }}
            onEpisodesPress={() => {
              blockOverlayToggle();
              setEpisodesInitialTab('episodes');
              setEpisodesVisible(true);
              unblockOverlayToggle();
            }}
            captionsEnabled={captionSettings.enabled}
            onCaptionToggle={() => {
              blockOverlayToggle();
              setCaptionSettings((prev) => ({ ...prev, enabled: !prev.enabled }));
              unblockOverlayToggle();
            }}
          />
        )}

        {/* Settings, Speed, Language, Quality Modals */}
        <SettingsModal
          visible={settingsVisible}
          onClose={() => setSettingsVisible(false)}
          onLanguagePress={() => {
            // Close settings and open language modal
            setSettingsVisible(false);
            setTimeout(() => setLanguageVisible(true), 500);
          }}
          onSpeedPress={() => {
            // Close settings and open speed modal
            setSettingsVisible(false);
            setTimeout(() => setSpeedVisible(true), 500);
          }}
          onQualityPress={() => {
            // Close settings and open quality modal with longer delay
            setSettingsVisible(false);
            setTimeout(() => setQualityVisible(true), 500); // Increased to 500ms
          }}
          onCaptionPress={() => {
            setSettingsVisible(false);
            setTimeout(() => setCaptionSettingsVisible(true), 500);
          }}
          captionsEnabled={captionSettings.enabled}
          playbackSpeed={playbackSpeed}
          selectedLanguage={
            // Get language name from episode audio tracks using current playing language
            // Falls back to user preference if current playing language not yet determined
            audioTracks.find(
              (track) => track.language_code === (currentPlayingLanguage || selectedLanguage)
            )?.language_name ||
            LANGUAGE_NAMES[currentPlayingLanguage || selectedLanguage] ||
            currentPlayingLanguage ||
            selectedLanguage
          }
          selectedQuality={selectedQuality}
          hideLanguage={
            // Hide language option when only 1 active language intersects with episode tracks
            (() => {
              const activeCodes = new Set(activeLanguages.map((l) => l.code));
              const filtered = audioTracks.filter((t) => activeCodes.has(t.language_code));
              return filtered.length <= 1;
            })()
          }
          zoomToFill={zoomToFill}
          onZoomToggle={
            pinchToZoomEnabled
              ? () => {
                  handleZoomChange(!zoomToFill);
                  setSettingsVisible(false);
                }
              : undefined
          }
        />
        <SpeedSelectionModal
          visible={speedVisible}
          onClose={() => setSpeedVisible(false)}
          speeds={PLAYBACK_SPEEDS}
          selectedSpeed={playbackSpeed}
          onSelectSpeed={(speed: number) => {
            const previousSpeed = playbackSpeed;
            setPlaybackSpeed(speed);
            setSpeedVisible(false);
            // Don't reopen settings when a selection is made

            // Track playback speed change analytics
            AnalyticsService.logEvent('video_speed_changed', {
              episode_id: episodeId,
              previous_speed: previousSpeed,
              new_speed: speed,
              timestamp: new Date().toISOString(),
              current_position: currentTime,
            });
          }}
        />
        <LanguageSelectionModal
          visible={languageVisible}
          onClose={() => setLanguageVisible(false)}
          languages={audioTracks
            .filter((track) => {
              // Only show tracks whose language is in the active languages list
              if (activeLanguages.length === 0) return true; // fallback: show all if not loaded
              return activeLanguages.some((l) => l.code === track.language_code);
            })
            .map((track) => ({
              code: track.language_code,
              native: track.language_name, // Use language_name as native
              english: track.language_name,
            }))}
          selectedLanguage={currentPlayingLanguage || selectedLanguage}
          onSelectLanguage={handleLanguageChange}
        />
        {/* Quality Selection Modal */}
        <QualitySelectionModal
          visible={qualityVisible}
          onClose={() => setQualityVisible(false)}
          qualities={availableQualities}
          selectedQuality={selectedQuality}
          onSelectQuality={handleQualityChange}
          isMember={isMember}
          hdQualityEnabled={hdQualityEnabled}
          onUpgradePress={
            membershipEnabled
              ? () => {
                  navigatedToMembershipRef.current = true;
                  navigation.navigate('MembershipList' as never);
                }
              : undefined
          }
        />

        {/* Caption Settings Modal */}
        <CaptionSettingsModal
          visible={captionSettingsVisible}
          onClose={() => setCaptionSettingsVisible(false)}
          settings={captionSettings}
          languages={
            availableSubtitleTracks.length > 0
              ? availableSubtitleTracks.map((t) => ({ code: t.language_code, name: t.label }))
              : CAPTION_LANGUAGES[currentPlayingLanguage || selectedLanguage] ||
                CAPTION_LANGUAGES.en
          }
          onSelectLanguage={(language) => setCaptionSettings((prev) => ({ ...prev, language }))}
          onToggleBackground={(showBackground) =>
            setCaptionSettings((prev) => ({ ...prev, showBackground }))
          }
          onSelectPosition={(position) => setCaptionSettings((prev) => ({ ...prev, position }))}
          onSelectFontSize={(fontSize) => setCaptionSettings((prev) => ({ ...prev, fontSize }))}
        />

        {/* Episodes Drawer */}
        {episodes[0]?.show?.id && (
          <EpisodesModalEnhanced
            visible={episodesVisible}
            onClose={handleEpisodesModalClose}
            showId={episodes[0].show.id}
            selectedSeasonNumberProp={currentEp?.season_number}
            onEpisodePress={(ep) => {
              setEpisodesVisible(false);
              onSelectEpisode?.(ep.id);
            }}
            onRefreshEpisodes={onRefreshEpisodes}
            refreshPlaybackData={refreshPlaybackData}
            onRequestUnlockModal={(episode) => {
              setEpisodesVisible(false);
              setCurrentEpisode(episode);
              if (showLevelUnlockEnabled && !coinSystemEnabled && !membershipEnabled) {
                setEpisodeUnlockSheetVisible(true);
              } else {
                modalStateMachine.transitionToModal('unlock', episode);
              }
            }}
            onShowPress={(showId) => {
              setEpisodesVisible(false);
              navigation.navigate('VideoFeedScreen', { showId });
            }}
            coinSystemEnabled={coinSystemEnabled}
            initialTab={episodesInitialTab}
          />
        )}

        {/* Ticket-mode unlock sheet — shown when both coin and membership systems are off */}
        {showLevelUnlockEnabled &&
          !coinSystemEnabled &&
          !membershipEnabled &&
          (() => {
            const ep = currentEpisode;
            const showObj = ep?.show || episodes[0]?.show;
            const epIndex = episodes.findIndex((e: any) => e.id === ep?.id);
            const epNumber = epIndex >= 0 ? epIndex + 1 : (ep?.episode_number ?? 1);
            const total = episodes.length;
            return (
              <EpisodeUnlockSheet
                visible={episodeUnlockSheetVisible}
                onClose={() => setEpisodeUnlockSheetVisible(false)}
                showTitle={showObj?.title ?? ''}
                genre={showObj?.genre?.name ?? ''}
                episodeNumber={epNumber}
                totalEpisodes={total}
                description={showObj?.description ?? ep?.name ?? ''}
                ticketBalance={0}
                freeEpisodeCount={5}
                episodePrice={2}
                seriesPrice={15}
                seriesOriginalPrice={total * 2}
                seriesDiscountPercent={75}
                onUnlockEpisode={() => handleContentPurchase('episode')}
                onUnlockSeries={() => handleContentPurchase('series')}
                onReferFriends={() => setEpisodeUnlockSheetVisible(false)}
                purchaseLoading={contentPurchaseLoading}
              />
            );
          })()}

        {/* Unlock Episode Modal - Always render, adapts based on coin system status */}
        <UnlockEpisodeModal
          {...modalStateMachine.getModalProps('unlock')}
          episode={modalStateMachine.modalData || currentEpisode}
          userBalance={userBalance ?? 0}
          onClose={handleUnlockModalClose}
          onBuyCoins={() => {
            modalStateMachine.transitionToModal('buyCoins', currentEpisode);
          }}
          onUnlock={handleUnlock}
          unlocking={isUnlocking}
          onOpenEpisodesList={handleOpenEpisodesList}
          onCloseEpisodesModal={handleEpisodesModalClose}
          allEpisodes={episodes}
          showInsufficientMessage={showInsufficientCoinsMessage}
          coinSystemEnabled={coinSystemEnabled}
          membershipEnabled={membershipEnabled}
          onSubscribe={
            membershipEnabled
              ? () => {
                  navigatedToMembershipRef.current = true;
                }
              : undefined
          }
        />

        {coinSystemEnabled && (
          <>
            {/* UnlockSuccessModal integration */}
            <UnlockSuccessModal
              {...modalStateMachine.getModalProps('success')}
              episode={modalStateMachine.modalData || currentEpisode}
              coinsSpent={currentEpisode?.coin_cost || 0}
              newBalance={userBalance ?? 0}
              onClose={handleUnlockSuccessModalClose}
            />

            {/* UnlockErrorModal integration */}
            <UnlockErrorModal
              visible={unlockErrorVisible}
              errorType={unlockErrorData?.errorType || 'api_error'}
              requiredCoins={unlockErrorData?.requiredCoins}
              userBalance={userBalance ?? 0}
              errorMessage={unlockErrorData?.errorMessage}
              onClose={() => setUnlockErrorVisible(false)}
            />

            {/* VideoErrorModal — stream unavailable or player error */}
            <VideoErrorModal
              visible={videoErrorVisible}
              onRetry={handleVideoErrorRetry}
              retrying={videoErrorRetrying}
            />

            {/* BuyCoinsModal integration */}
            <BuyCoinsModal
              {...modalStateMachine.getModalProps('buyCoins')}
              onClose={() => modalStateMachine.closeModal()}
              onPurchaseSuccess={handlePurchaseSuccess}
              userBalance={userBalance ?? 0}
              episodeCost={currentEpisode?.coin_cost}
              membershipEnabled={membershipEnabled}
            />
          </>
        )}

        {showZoomPopup && (
          <Animated.View
            style={{
              position: 'absolute',
              top: insets.top + scaleSize(60),
              alignSelf: 'center',
              backgroundColor: 'rgba(0, 0, 0, 0.8)',
              paddingVertical: scaleSize(12),
              paddingHorizontal: scaleSize(24),
              borderRadius: scaleSize(8),
              zIndex: 100,
              opacity: popupOpacity,
            }}
          >
            <GlobalText
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                fontFamily: 'Roboto_500Medium',
                textAlign: 'center',
              }}
            >
              {isZoomed ? t('video_screen.zoom.zoomed_to_cover') : t('video_screen.zoom.original')}
            </GlobalText>
          </Animated.View>
        )}

        {/* Black fill between seekbar and physical screen bottom (home indicator gap) */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 0,
            width: '100%',
            height: insets.bottom,
            backgroundColor: 'black',
            zIndex: 15,
          }}
        />

        {/* Instagram-style seekbar — drag to seek.
            Outer view is 44px tall (iOS minimum touch target) so the gesture recognizer
            gets a real native hit-test area instead of relying on hitSlop over a 3px view. */}
        <GestureDetector gesture={seekPanGesture}>
          <View
            onLayout={(e) => {
              seekTrackWidthRef.current = e.nativeEvent.layout.width;
              seekTrackXRef.current = e.nativeEvent.layout.x;
              seekTrackWidthShared.value = e.nativeEvent.layout.width;
              seekTrackXShared.value = e.nativeEvent.layout.x;
            }}
            style={{
              position: 'absolute',
              bottom: insets.bottom,
              width: '100%',
              height: 44,
              zIndex: 15,
              justifyContent: 'flex-end',
            }}
          >
            {/* Thin animated track sits at the bottom of the 44px touch zone */}
            <ReAnimated.View
              style={[
                {
                  width: '100%',
                  backgroundColor: 'rgba(255,255,255,0.25)',
                  overflow: 'visible',
                },
                seekTrackHeightStyle,
              ]}
            >
              {/* Progress fill — width owned by seekFillOverrideStyle (Reanimated, no re-render) */}
              <ReAnimated.View
                style={[
                  {
                    height: '100%',
                    backgroundColor: '#FFFFFF',
                    overflow: 'visible',
                  },
                  seekFillOverrideStyle,
                  seekFillRadiusStyle,
                ]}
              >
                {/* White dot thumb — appears on long-press, sits at the right edge of the fill */}
                <ReAnimated.View style={seekThumbStyle} />
              </ReAnimated.View>
            </ReAnimated.View>
          </View>
        </GestureDetector>

        {screenshotModalVisible && (
          <BlurView
            intensity={90}
            tint="dark"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 100,
            }}
          />
        )}

        <ScreenshotPreventionModal
          visible={screenshotModalVisible}
          onClose={handleScreenshotModalClose}
        />

        <ScreenrecordPreventionModal
          visible={screenRecordingModalVisible}
          onClose={handleScreenRecordingModalClose}
        />
      </View>
    </ErrorBoundary>
  );
};

export default VideoScreen;
