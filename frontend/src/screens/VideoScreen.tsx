import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Share,
  BackHandler,
  Platform,
  Animated,
  LayoutChangeEvent,
  Dimensions,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import GlobalText from '../components/common/GlobalText';
import { useNavigation, useFocusEffect } from '@react-navigation/native'; // 1. Add useNavigation
import BackButton from '@/components/StyledBackButton'; // 3. Add BackButton
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils'; // 4. Add scaleSize
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useEvent } from 'expo';
import { useVideoPlayer } from 'expo-video';
import * as Haptics from 'expo-haptics';
import Slider from '@react-native-community/slider';
import { spendCoins } from '../api/coin';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { useUserBalance } from '../contexts/UserBalanceContext';
import { useShowActions } from '../contexts/ShowActionsContext';
import { useEpisodeAudioTracks } from '../hooks/useEpisodeAudioTracks';
import { usePopup } from '../contexts/PopupContext';
import { showErrorPopup } from '../utils/popupUtils';

import VideoPlayerWrapper from '../components/video/VideoPlayerWrappers';
import OverlayControls from '../components/video/OverlayControls';
import SettingsModal from '../components/video/SettingsModal';
import SpeedSelectionModal from '../components/video/SpeedSelectionModal';
import LanguageSelectionModal from '../components/video/LanguageSelectionModal';
import QualitySelectionModal from '../components/video/QualitySelectionModal';
import VideoLoadingScreen from '../components/video/VideoLoadingScreen';
import PlaylistIcon from '@assets/videoPlayer/episodPlayIcon.svg';
import OuterCircle from '@assets/exploreScreen/OuterCircle.svg';
import SpeedPlayIcon from '@assets/exploreScreen/Play.svg';
import EpisodesModalEnhanced from '@components/video/EpisodesModalEnhanced';
import UnlockEpisodeModal from '@components/video/UnlockEpisodeModal';
import UnlockSuccessModal from '@components/video/UnlockSuccessModal';
import UnlockErrorModal from '@components/video/UnlockErrorModal';
import BuyCoinsModal from '@components/video/BuyCoinsModal';
import VideoProgressTracker from '../components/video/VideoProgressTracker';
import { typography } from 'theme/typography';
import { getVideoStream, switchVideoLanguage, sendQualityAnalytics } from 'api/video';
import { bookmarkShow, unbookmarkShow } from 'api/mylist';
import { PLAYBACK_SPEEDS, DEFAULT_QUALITY } from 'manualData/VideoPlayer';
import FeatureFlagService from '../services/FeatureFlagService';
import {
  QUALITY_BANDWIDTH_MAP,
  getBandwidthHint,
  applyCloudflareQuality,
  applyQualityToBunnyUrl,
  shouldRefreshBeforeQualityChange,
} from '../utils/qualityBandwidthUtils';
import { useVideoAnalytics } from '../hooks/useAnalytics';
import AnalyticsService from '../services/AnalyticsService';
import { trackEvent } from '../services/posthog';
import { usePerformanceAnalytics } from '../hooks/usePerformanceAnalytics';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { useSafeExpoVideoControls } from '../hooks/useSafeExpoVideoControls';
import { useModalStateMachine } from '../hooks/useModalStateMachine';
import { useVideoPlayerDebug } from '../utils/videoDebugUtils';
import { useResumePosition } from '../hooks/useResumePosition';
import { useVideoPlaybackNotification } from '../hooks/useVideoPlaybackNotification';
import { useLiveNotification } from '../contexts/LiveNotificationContext';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { useTranslation } from 'react-i18next';
import ScreenshotPreventionModal from '../components/common/ScreenshotPreventionModal';
import ScreenrecordPreventionModal from '../components/common/ScreenrecordPreventionModal';
import * as ScreenCapture from 'expo-screen-capture';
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

type VideoScreenProps = {
  episodeId: number;
  episodePlayback: any;
  isActive: boolean;
  // Whether this is the next video (activeIndex + 1) — used to pre-warm player
  isNextVideo?: boolean;
  episodesLength: number;
  currentEpisodeNumber: number;
  episodes: Array<any>;
  onSelectEpisode?: (episodeId: number) => void;

  // refresh episodes data after unlock
  onRefreshEpisodes?: () => void;

  // refresh playback data for a specific episode
  refreshPlaybackData?: (episodeId: number) => Promise<void>;

  // callback to notify parent about modal state changes
  onModalStateChange?: (hasOpenModal: boolean) => void;

  // callbacks to notify parent about pinch gesture state
  onPinchStart?: () => void;
  onPinchEnd?: () => void;

  // flag to indicate episodes are still loading
  isLoadingEpisodes?: boolean;

  // flag to indicate playback data is being fetched
  isLoadingPlayback?: boolean;

  // Seconds to rewind when arriving from notification tap (context refresh)
  rewindSeconds?: number;

  // Video cache functions (shared from parent to avoid duplicate caches)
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
};

import { LANGUAGE_NAMES } from '../manualData/VideoPlayer';

const VideoScreen = ({
  episodeId,
  episodePlayback,
  isActive,
  isNextVideo = false,
  episodesLength,
  currentEpisodeNumber,
  episodes,
  onSelectEpisode,
  onRefreshEpisodes,
  refreshPlaybackData,
  onModalStateChange,
  onPinchStart,
  onPinchEnd,
  isLoadingEpisodes = false,
  isLoadingPlayback = false,
  rewindSeconds,
  getStreamData: getCachedOrFetchStream,
  getCachedStream,
  getMetadata,
  getCachedMetadata,
  prefetchNextEpisodes,
  prefetchStreamForNextEpisode,
  showBookmarkState,
  setShowBookmarkState,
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
    logSeek,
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
  const { addBookmarkedShow, removeBookmarkedShow } = useShowActions();

  // Track screen load performance
  useEffect(() => {
    trackScreenLoadTime('VideoScreen');
  }, [trackScreenLoadTime]);

  useEffect(() => {
    const fetchProtectionSettings = async () => {
      try {
        const [screenshotProtection, screenrecordProtection] = await Promise.all([
          FeatureFlagService.isScreenshotProtectionEnabled(),
          FeatureFlagService.isScreenrecordProtectionEnabled(),
        ]);
        setProtectionSettings({
          enable_screenshot_protection: screenshotProtection,
          enable_screenrecord_protection: screenrecordProtection,
        });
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
  const [duration, setDuration] = useState(18);
  const [pendingSeekValue, setPendingSeekValue] = useState<number | null>(null); // Track pending seek target

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [languageVisible, setLanguageVisible] = useState(false);
  // selectedLanguage now comes from context - see useUserPreferences below
  const [selectedQuality, setSelectedQuality] = useState(DEFAULT_QUALITY);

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

  // --- Modal State Machine (replaces multiple boolean states) ---
  const modalStateMachine = useModalStateMachine();

  // --- Episode state ---
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);
  const [showInsufficientCoinsMessage, setShowInsufficientCoinsMessage] = useState(false);

  const [unlockErrorVisible, setUnlockErrorVisible] = useState(false);
  const [unlockErrorData, setUnlockErrorData] = useState<{
    errorType: 'insufficient_coins' | 'api_error';
    requiredCoins?: number;
    errorMessage?: string;
  } | null>(null);
  const navigatedToMembershipRef = useRef(false);

  // Get user balance from context (replaces manual state management)
  const {
    balance: userBalance,
    refreshBalance,
    spendCoins: deductCoins,
    coinSystemEnabled,
  } = useUserBalance();

  const [showId, setShowId] = useState<number | null>(null);
  const [localIsInList, setLocalIsInList] = useState(false);

  useEffect(() => {
    if (showBookmarkState?.showId === showId) {
      setLocalIsInList(showBookmarkState.isBookmarked);
    }
  }, [showBookmarkState, showId]);

  const isInList = localIsInList;
  const [streamData, setStreamData] = useState<any>(episodePlayback?.stream_data ?? null);
  const [loadingStream, setLoadingStream] = useState(false);

  // Unified loading state: once loading starts, keep showing loader until completely done
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false);

  const [userPaused, setUserPaused] = useState(false);
  const [videoStarted, setVideoStarted] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [showZoomPopup, setShowZoomPopup] = useState(false);
  const popupOpacity = useRef(new Animated.Value(0)).current;

  const autoPlayTriggeredRef = useRef(false);

  // Quality change state management
  const [pendingPositionRestore, setPendingPositionRestore] = useState<number | null>(null);
  const [pendingPlaybackRestore, setPendingPlaybackRestore] = useState(false);
  const [sourceChangeInProgress, setSourceChangeInProgress] = useState(false);
  const sourceChangeStartRef = useRef<number | null>(null);

  // Track audio track changes to restart slider after language switch
  const [audioTrackChangeTimestamp, setAudioTrackChangeTimestamp] = useState(0);

  const controlTimeoutRef = useRef<any>(null);
  const videoLayoutRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const lastTapRef = useRef<{ x: number; y: number } | null>(null);

  // Overlay auto-hide state
  const [overlayVisible, setOverlayVisible] = useState(true);

  // Animated opacity for overlay (DO NOT animate yet elsewhere)
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  // Track user interaction (slider, taps, etc.)
  const isInteractingRef = useRef(false);
  const blockOverlayToggleRef = useRef(false);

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

  useEffect(() => {
    return () => {
      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (userPaused) {
      setOverlayVisible(true);

      if (overlayHideTimerRef.current) {
        clearTimeout(overlayHideTimerRef.current);
        overlayHideTimerRef.current = null;
      }
    }
  }, [userPaused]);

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
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }).start(() => {
        setOverlayVisible(false);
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

    const layout = videoLayoutRef.current;
    const tap = lastTapRef.current;

    if (!layout.width || !layout.height || !tap) {
      toggleOverlay(); // fallback safety
      return;
    }

    if (isTouchInRedZone(tap.x, tap.y, layout.width, layout.height)) {
      return; // swallow tap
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

  // Resume position functionality
  const { resumePosition, watchPercentage, updateProgress, setInitialPosition, canResume } =
    useResumePosition(episodeId, 'mobile');

  // Check if current episode is locked
  const currentEp = episodes.find((ep) => ep.id === episodeId);
  const isLocked = currentEp?.locked === true;

  // Display thumbnail for locked episodes, otherwise use video thumbnail
  const showThumbnail = currentEp?.show?.thumbnail;
  const displayThumbnail = isLocked ? showThumbnail : thumbnailUrl;

  // Initialize video player with stable source management
  // Always initialize with null and update source via replace() to avoid state issues
  const player = useVideoPlayer(null, (p) => {
    p.loop = false; // Disable loop - video should stop at end
    p.preservesPitch = true; // Prevent robot voice when changing playback speed
  });

  // Initialize safe video controls to prevent "shared object released" errors
  const { safePlay, safePause, safeReplay, safeSeek } = useSafeExpoVideoControls(player);

  // Track player initialization state to avoid calling methods on uninitialized player
  const [playerInitialized, setPlayerInitialized] = useState(false);
  // Track pre-loaded URL to skip duplicate replaceAsync when becoming active
  const preLoadedUrlRef = useRef<string | null>(null);
  const [pendingPlaybackResumption, setPendingPlaybackResumption] = useState(false);

  // Calculate unified loading state after all dependencies are declared
  const hasStreamData = streamData?.stream_url != null;
  // Keep loader visible until: data loaded AND player initialized (only for active videos)
  const isLoading =
    isActive &&
    !isInitialLoadComplete &&
    (isLoadingEpisodes ||
      isLoadingPlayback ||
      loadingStream ||
      !hasStreamData ||
      !playerInitialized);

  // Get user preferences from context (replaces SecureStore access)
  const {
    selectedLanguage,
    setSelectedLanguage: setUserLanguage,
    isLoading: preferencesLoading,
    autoUnlockEnabled,
  } = useUserPreferences();

  const RED_ZONES = {
    BOTTOM: scaleSize(120), // Slider + episode info
    RIGHT: scaleSize(80), // Settings / episodes / share
  };

  const isTouchInRedZone = (x: number, y: number, width: number, height: number): boolean => {
    if (y >= height - RED_ZONES.BOTTOM) {
      return true;
    }

    // Right-side dead zone (settings / episodes / share)
    if (x >= width - RED_ZONES.RIGHT) {
      return true;
    }

    return false;
  };

  const triggerAutoPlay = useCallback(async () => {
    if (autoPlayTriggeredRef.current) return;
    setUnlockErrorVisible(false);
    setUnlockErrorData(null);

    const currentIndex = episodes.findIndex((ep) => ep.id === episodeId);
    if (currentIndex === -1) {
      return;
    }

    if (currentIndex >= episodes.length - 1) return;

    const nextEp = episodes[currentIndex + 1];
    if (!nextEp) return;

    if (nextEp.locked === true) {
      if (nextEp.has_access === true) {
        console.log('[AutoPlay] Next episode already unlocked, proceeding with autoplay');
        autoPlayTriggeredRef.current = true;
        if (onSelectEpisode) {
          onSelectEpisode(nextEp.id);
        }
        AnalyticsService.logEvent('auto_play_triggered', {
          episode_id: episodeId,
          next_episode_id: nextEp.id,
          was_auto_unlocked: false,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (!autoUnlockEnabled) {
        console.log(
          '[AutoPlay] Next episode locked, auto-unlock disabled - navigating to show unlock modal'
        );
        autoPlayTriggeredRef.current = true;
        if (onSelectEpisode) {
          onSelectEpisode(nextEp.id);
        }
        AnalyticsService.logEvent('auto_play_triggered', {
          episode_id: episodeId,
          next_episode_id: nextEp.id,
          was_auto_unlocked: false,
          auto_unlock_disabled: true,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const coinCost = nextEp.coin_cost || 0;

      // Debug balance check
      console.log('[AutoPlay] Balance check:', {
        userBalance,
        coinCost,
        hasAccess: nextEp.has_access,
        locked: nextEp.locked,
        checkResult: (userBalance ?? 0) < coinCost,
      });

      if ((userBalance ?? 0) < coinCost) {
        // Navigate to next episode first, then show error modal
        autoPlayTriggeredRef.current = true;
        if (onSelectEpisode) {
          onSelectEpisode(nextEp.id);
        }

        // Show error modal after navigation (small delay for smooth transition)
        setTimeout(() => {
          setUnlockErrorData({
            errorType: 'insufficient_coins',
            requiredCoins: coinCost,
          });
          setUnlockErrorVisible(true);
        }, 300);

        AnalyticsService.logEvent('auto_unlock_failed', {
          episode_id: episodeId,
          next_episode_id: nextEp.id,
          required_coins: coinCost,
          user_balance: userBalance ?? 0,
          reason: 'insufficient_coins',
          timestamp: new Date().toISOString(),
        });

        return;
      }

      try {
        deductCoins(coinCost);
        await spendCoins(nextEp.id, coinCost);
        await onRefreshEpisodes?.();
        await refreshPlaybackData?.(nextEp.id);

        AnalyticsService.logEvent('auto_unlock_success', {
          episode_id: episodeId,
          next_episode_id: nextEp.id,
          coins_spent: coinCost,
          new_balance: (userBalance ?? 0) - coinCost,
          timestamp: new Date().toISOString(),
        });

        setTimeout(() => {
          autoPlayTriggeredRef.current = true;
          if (onSelectEpisode) {
            onSelectEpisode(nextEp.id);
          }

          AnalyticsService.logEvent('auto_play_triggered', {
            episode_id: episodeId,
            next_episode_id: nextEp.id,
            was_auto_unlocked: true,
            timestamp: new Date().toISOString(),
          });
        }, 500);

        return;
      } catch (error: any) {
        // Navigate to next episode first, then show error modal
        autoPlayTriggeredRef.current = true;
        if (onSelectEpisode) {
          onSelectEpisode(nextEp.id);
        }

        refreshBalance(true);

        // Show error modal after navigation (small delay for smooth transition)
        setTimeout(() => {
          setUnlockErrorData({
            errorType: 'api_error',
            errorMessage: 'Failed to unlock next episode. Your coins have not been deducted.',
          });
          setUnlockErrorVisible(true);
        }, 300);

        AnalyticsService.logEvent('auto_unlock_failed', {
          episode_id: episodeId,
          next_episode_id: nextEp.id,
          required_coins: coinCost,
          user_balance: userBalance ?? 0,
          reason: 'api_error',
          error_message: error.message || 'Unknown error',
          timestamp: new Date().toISOString(),
        });

        return;
      }
    }

    autoPlayTriggeredRef.current = true;
    if (onSelectEpisode) {
      onSelectEpisode(nextEp.id);
    }

    AnalyticsService.logEvent('auto_play_triggered', {
      episode_id: episodeId,
      next_episode_id: nextEp.id,
      was_auto_unlocked: false,
      timestamp: new Date().toISOString(),
    });
  }, [
    episodes,
    episodeId,
    onSelectEpisode,
    autoUnlockEnabled,
    userBalance,
    deductCoins,
    refreshBalance,
    onRefreshEpisodes,
    refreshPlaybackData,
    showPopupWithAutoClose,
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
    autoPlayTriggeredRef.current = false;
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
    if (!streamData?.stream_url || !isActive || loadingStream) {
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

        // Ensure player is paused before source change
        const wasPlayingBeforeReplace = !!player.playing;

        // Always call replaceAsync when becoming active so VideoView properly attaches
        // to the player and renders frames. Pre-warm still helps by having the HLS
        // manifest cached, making this replaceAsync faster than a cold load.
        await player.replaceAsync(streamData.stream_url);
        preLoadedUrlRef.current = streamData.stream_url;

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
  }, [player, streamData?.stream_url, episodeId, isActive, loadingStream, safePause]);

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

    // Optimistic update: update local state immediately for instant UI feedback
    setLocalIsInList(true);

    // Also update shared parent state (applies to all episodes)
    if (setShowBookmarkState) {
      setShowBookmarkState({ showId, isBookmarked: true });
    }

    // Call API in background
    try {
      await bookmarkShow(showId);
      addBookmarkedShow(showId);
      await trackEvent('show_bookmarked_from_video', {
        show_id: showId,
        episode_id: episodeId,
      });
    } catch (e) {
      // Revert on failure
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

    // Optimistic update: update local state immediately for instant UI feedback
    setLocalIsInList(false);

    // Also update shared parent state (applies to all episodes)
    if (setShowBookmarkState) {
      setShowBookmarkState({ showId, isBookmarked: false });
    }

    // Call API in background
    try {
      await unbookmarkShow(showId);
      removeBookmarkedShow(showId);
      await trackEvent('show_unbookmarked_from_video', {
        show_id: showId,
        episode_id: episodeId,
      });
    } catch (e) {
      // Revert on failure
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

    // Check cache first using new video cache system
    const cachedStreamData = getCachedStream(episodeId);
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
            // Use new video cache system to get stream data
            const streamData = await getCachedOrFetchStream(episodeId);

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
    getCachedStream,
    getCachedOrFetchStream,
  ]);

  // Pre-warm Step 1: Populate streamData from cache for next video only.
  // Only runs on the single N+1 video (isNextVideo) to avoid OOM from multiple players.
  useEffect(() => {
    if (!isNextVideo || isActive) return;
    if (streamData?.stream_url) return;

    const cachedStreamData = getCachedStream(episodeId);
    if (cachedStreamData?.stream_url) {
      setStreamData(cachedStreamData);
      return;
    }

    // Poll since prefetch runs asynchronously on the active video's side
    const pollInterval = setInterval(() => {
      const cached = getCachedStream(episodeId);
      if (cached?.stream_url) {
        setStreamData(cached);
        clearInterval(pollInterval);
      }
    }, 1000);

    return () => clearInterval(pollInterval);
  }, [isNextVideo, isActive, episodeId, streamData?.stream_url, getCachedStream]);

  // Pre-warm Step 2: Load source into the next video's player (no playback).
  // Only runs on the single N+1 video — calls replaceAsync to parse HLS manifest
  // and configure decoder WITHOUT playing. Eliminates ~100-300ms when becoming active.
  useEffect(() => {
    if (!isNextVideo || isActive) return;
    if (!streamData?.stream_url) return;
    if (!player) return;
    if (preLoadedUrlRef.current === streamData.stream_url) return;

    let cancelled = false;

    const preWarmPlayer = async () => {
      try {
        if (typeof player.replaceAsync !== 'function') return;

        try {
          if (player.playing) player.pause();
        } catch {}

        await player.replaceAsync(streamData.stream_url);

        if (!cancelled) {
          preLoadedUrlRef.current = streamData.stream_url;
          try {
            if (player.playing) player.pause();
          } catch {}
        }
      } catch {
        // Silent fail — active-mode effect will load normally
      }
    };

    preWarmPlayer();
    return () => {
      cancelled = true;
    };
  }, [isNextVideo, isActive, streamData?.stream_url, player, episodeId]);

  // Set initial resume position from metadata (already fetched by useEpisodeAudioTracks)
  useEffect(() => {
    if (!episodeId || !streamData?.video_duration_seconds || !episodeMetadata) return;

    // Check if user has previous watch progress
    if (episodeMetadata.resume_position && episodeMetadata.watch_percentage) {
      let resumeSeconds = episodeMetadata.resume_position;
      const watchPercent = episodeMetadata.watch_percentage;

      if (rewindSeconds && rewindSeconds > 0) {
        resumeSeconds = Math.max(0, resumeSeconds - rewindSeconds);
      }

      // Set initial position for resume functionality
      setInitialPosition(resumeSeconds, watchPercent);

      const shouldRestorePosition = rewindSeconds ? true : watchPercent > 5 && watchPercent < 95;
      if (shouldRestorePosition) {
        // Set pending position restore for when player is ready
        setPendingPositionRestore(resumeSeconds);
      } else {
        console.log(
          '[VideoScreen] NOT auto-resuming (watchPercent:',
          watchPercent,
          'is outside 5-95% range, and no rewindSeconds)'
        );
      }
    }
  }, [
    episodeId,
    streamData?.video_duration_seconds,
    episodeMetadata,
    setInitialPosition,
    rewindSeconds,
  ]);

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
      setPendingPositionRestore(null);
      setPendingPlaybackRestore(false);
      setSourceChangeInProgress(false);
      sourceChangeStartRef.current = null;
      if (resume) {
        setTimeout(() => {
          if (!cancelled) {
            safePlay();
          }
        }, 0);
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

  // Check if episode is locked and show unlock modal
  useEffect(() => {
    if (!isActive) return;

    const currentEp = episodes.find((ep) => ep.id === episodeId);
    if (!currentEp) return;

    // Check if episode is locked based on either:
    // 1. Episode data has locked: true
    // 2. Playback data shows has_access: false
    const isLocked = currentEp.locked === true;

    if (isLocked) {
      setCurrentEpisode(currentEp);
      const episodeCost = currentEp.coin_cost || 0;
      const hasInsufficientCoins = (userBalance || 0) < episodeCost;
      setShowInsufficientCoinsMessage(hasInsufficientCoins);

      modalStateMachine.showModal('unlock', currentEp);
      refreshBalance(true);
    } else {
      modalStateMachine.closeModal();
    }
  }, [isActive, episodeId, episodes, refreshBalance, coinSystemEnabled, userBalance, navigation]);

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

  useEffect(() => {
    if (!isActive || !player || !player.duration) return;

    const currentTime = player.currentTime ?? 0;
    const duration = player.duration ?? 0;
    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
    const isAtEnd = duration > 0 && currentTime >= duration - 2;
    const hasEnded = (status === 'idle' && isAtEnd) || progressPercent >= 98;

    if (hasEnded && !autoPlayTriggeredRef.current) {
      triggerAutoPlay().catch((error) => {
        console.error('[AutoPlay] Error in triggerAutoPlay:', error);
      });
    }
  }, [status, isActive, player, triggerAutoPlay]);

  // Show "Now Playing" notification with progress while video is playing
  // Uses show thumbnail (series image) which is more stable than episode-specific thumbnails
  useVideoPlaybackNotification({
    episodeId,
    episodeTitle: episodeTitle || 'Video',
    showTitle: episodes[0]?.show?.title,
    thumbnailUrl,
    showThumbnailUrl: episodes[0]?.show?.thumbnail, // Series thumbnail for notification
    isPlaying,
    isActive,
    currentTime,
    duration,
  });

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
      const shouldAutoplay =
        !userPaused &&
        !isLocked &&
        streamData?.stream_url &&
        !loadingStream &&
        !sourceChangeInProgress &&
        pendingPositionRestore === null;

      if (shouldAutoplay) {
        if (!player.playing) {
          logState('PLAY_ATTEMPTED');
          safePlay();
          logStart(selectedQuality, selectedLanguage);
          // Mark video as started once playback begins
          setVideoStarted(true);
          showOverlay();
        } else {
          setVideoStarted(true);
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
  ]);

  // Receives playback position updates from VideoProgressTracker component for tracking only
  const handleCurrentTimeUpdate = (time: number) => {
    setCurrentTime(time);

    // Track video progress for analytics
    if (player?.duration) {
      const progressPercent = (time / player.duration) * 100;
      logProgress(time, player.duration);

      // Update resume position for continue watching functionality
      updateProgress(time, player.duration);

      // Track completion when video reaches 98% or near end
      if (progressPercent >= 98 && time > 0) {
        logComplete(player.duration);

        if (!autoPlayTriggeredRef.current) {
          triggerAutoPlay().catch((error) => {
            console.error('[AutoPlay] Error in triggerAutoPlay:', error);
          });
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
          triggerAutoPlay().catch((error) => {
            console.error('[AutoPlay] Error in triggerAutoPlay:', error);
          });
        }
      } catch (error) {
        console.log('[AutoPlay] Error during completion check:', error);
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
      // Prefetch stream URL for the immediate next episode
      prefetchStreamForNextEpisode(episodeId, episodes);
    }, 2000);

    return () => {
      clearTimeout(prefetchTimer);
    };
  }, [
    isActive,
    videoStarted,
    episodeId,
    episodes,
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
          prefetchStreamForNextEpisode(episodeId, episodes);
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
    prefetchStreamForNextEpisode,
  ]);

  // Real-time slider position updates without intervals
  // Resilient to player reinitialization (e.g., during language/quality changes)
  // Uses isPlaying event to restart loop after audio track or quality changes
  useEffect(() => {
    if (!isActive || !player) return;

    let animationFrame: number;
    let fallbackInterval: NodeJS.Timeout;
    let stopped = false;
    let lastUpdateTime = Date.now();

    const updateSliderPosition = () => {
      if (stopped) return;

      try {
        // Always read from current player reference to handle reinitialization
        if (player && typeof player.currentTime === 'number') {
          const newTime = player.currentTime ?? 0;

          // If we have a pending seek, check if the player has reached the target position
          if (pendingSeekValue !== null) {
            const seekTolerance = 0.5; // 0.5 second tolerance
            const hasReachedTarget = Math.abs(newTime - pendingSeekValue) <= seekTolerance;

            if (hasReachedTarget) {
              // Seek completed - clear pending state and resume normal updates
              setPendingSeekValue(null);
              setSliderCurrentTime(newTime);
            } else {
              // Seek still in progress - keep slider at target position
              setSliderCurrentTime(pendingSeekValue);
            }
          } else {
            // No pending seek - normal automatic updates
            setSliderCurrentTime(newTime);
          }

          lastUpdateTime = Date.now();
        }

        // Continue loop only if not stopped and player is playing
        // Use isPlaying from event to detect state changes after reinitialization
        if (!stopped && isPlaying) {
          animationFrame = requestAnimationFrame(updateSliderPosition);
        }
      } catch (error) {
        // Player was released or reinitialized; stop loop gracefully
        stopped = true;
      }
    };

    // Fallback: Periodic check in case RAF loop stops (e.g., after audio track change)
    // This ensures slider continues updating even if RAF chain breaks
    fallbackInterval = setInterval(() => {
      if (stopped) return;

      const timeSinceLastUpdate = Date.now() - lastUpdateTime;

      // If RAF hasn't updated in over 2 seconds and player is playing, force update
      if (timeSinceLastUpdate > 2000 && isPlaying) {
        try {
          if (player && typeof player.currentTime === 'number') {
            const newTime = player.currentTime ?? 0;

            // Apply same logic as main update loop
            if (pendingSeekValue !== null) {
              const seekTolerance = 0.5;
              const hasReachedTarget = Math.abs(newTime - pendingSeekValue) <= seekTolerance;

              if (hasReachedTarget) {
                setPendingSeekValue(null);
                setSliderCurrentTime(newTime);
              } else {
                setSliderCurrentTime(pendingSeekValue);
              }
            } else {
              setSliderCurrentTime(newTime);
            }

            lastUpdateTime = Date.now();

            // Restart RAF loop
            if (animationFrame) cancelAnimationFrame(animationFrame);
            updateSliderPosition();
          }
        } catch (error) {
          // Fallback update failed, stop trying
        }
      }
    }, 1000);

    // Start the update loop when player is playing
    if (isPlaying) {
      updateSliderPosition();
    }

    return () => {
      stopped = true;
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
    };
  }, [player, isActive, isPlaying, pendingSeekValue]);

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

  // Immediate pause when video becomes inactive (out of focus/scroll)
  useEffect(() => {
    if (!isActive && player && player.playing) {
      logState('IMMEDIATE_PAUSE_OUT_OF_FOCUS');
      safePause();
    }
  }, [isActive, player, safePause, logState]);

  // Emergency pause when no stream URL available but player is playing (prevents audio-only)
  useEffect(() => {
    if (player && player.playing && !streamData?.stream_url) {
      logState('EMERGENCY_PAUSE_NO_SOURCE');
      safePause();
    }
  }, [player, streamData?.stream_url, safePause, logState]);

  // Reset userPaused when episode changes & becomes active (optional design choice)
  useEffect(() => {
    if (isActive) {
      setUserPaused(false);
      autoPlayTriggeredRef.current = false;
    }
    // Clear any pending seek when episode changes
    setPendingSeekValue(null);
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
    if (!currentEpisode) {
      return;
    }

    const coinCost = currentEpisode.coin_cost || 0;

    try {
      // Optimistically deduct coins from balance (instant UI feedback)
      deductCoins(coinCost);

      await spendCoins(currentEpisode.id, coinCost);

      modalStateMachine.transitionToModal('success', currentEpisode);

      // Refresh episodes data and WAIT for completion
      await onRefreshEpisodes?.();

      // Refresh playback data for this episode to update has_access flag
      await refreshPlaybackData?.(currentEpisode.id);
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

    if (streamData?.provider === 'bunny' && newQuality === '1080p') {
      console.warn('[QualityChange] BunnyCDN does not support 1080p, falling back to 720p');
      newQuality = '720p';
    }

    const previousQuality = selectedQuality;
    const currentPosition = sliderCurrentTime;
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
      const episodeInfo = currentEpisodeNumber
        ? `${t('video_screen.share.episode_label')} ${currentEpisodeNumber}: ${episodeName}`
        : episodeName;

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

  const handleZoomChange = (zoomed: boolean) => {
    setIsZoomed(zoomed);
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

  // Show error fallback if stream fails to load for unlocked episodes
  if (hasError && videoError && !isLocked && !streamData?.stream_url && !loadingStream) {
    return (
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        <NetworkErrorFallback
          error={videoError}
          onRetry={() => {
            clearError();
            // Trigger stream data refetch by clearing cached stream
            setStreamData(null);
          }}
        />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'black' }} edges={['left', 'right']}>
        <View
          style={{ flex: 1, backgroundColor: 'black', overflow: 'hidden', maxHeight: screenHeight }}
        >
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

          {/* Speed Control Button - Top Right */}
          <Animated.View
            style={{
              position: 'absolute',
              top: insets.top > 0 ? insets.top + screenHeight * 0.001 : scaleSize(20),
              right: scaleSize(16),
              zIndex: 99,
              opacity: overlayOpacity,
              alignItems: 'center',
            }}
            pointerEvents={overlayVisible ? 'box-none' : 'none'}
          >
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                blockOverlayToggle();
                setSpeedVisible(true);
                unblockOverlayToggle();
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              accessibilityRole="button"
              accessibilityLabel={t('overlay_controls.speed')}
            >
              <View style={{ width: scaleSize(24), height: scaleSize(24) }}>
                <OuterCircle
                  width={scaleSize(21.5)}
                  height={scaleSize(21.5)}
                  style={{ position: 'absolute', top: scaleSize(1.25), left: scaleSize(1.25) }}
                />
                <SpeedPlayIcon
                  width={scaleSize(7)}
                  height={scaleSize(8)}
                  style={{ position: 'absolute', top: scaleSize(8), left: scaleSize(9) }}
                />
              </View>
              <GlobalText
                style={{
                  fontSize: scaleFontSize(16),
                  fontWeight: '400',
                  color: '#FFFFFF',
                  lineHeight: scaleFontSize(16),
                }}
              >
                {t('overlay_controls.speed')}
              </GlobalText>
            </TouchableOpacity>
          </Animated.View>

          {/* Video Progress Tracker Component */}
          <VideoProgressTracker
            player={player}
            episodeId={episodeId}
            duration={duration}
            isActive={isActive}
            onCurrentTimeUpdate={handleCurrentTimeUpdate}
          />

          {/* Video Player - shows consistent loading screen for entire loading sequence */}
          {isLoading ? (
            <VideoLoadingScreen
              episodeTitle={episodeTitle || t('video_screen.loading')}
              episodeNumber={currentEpisodeNumber}
              thumbnailUrl={thumbnailUrl}
              showEpisodeInfo={!!episodeTitle}
              estimatedLoadTime={1200}
            />
          ) : (
            // Only render player when we have both player and stream URL
            player &&
            streamData?.stream_url && (
              <VideoPlayerWrapper
                player={player}
                isPlaying={isPlaying && !isLocked && !loadingStream} // Don't play if locked or loading
                togglePlayback={isLocked ? () => {} : togglePlayback} // Disable toggle if locked
                onScreenTap={handleScreenTap}
                onTouch={(e) => {
                  lastTapRef.current = {
                    x: e.nativeEvent.locationX,
                    y: e.nativeEvent.locationY,
                  };
                }}
                onLayout={(e) => {
                  const { width, height } = e.nativeEvent.layout;
                  videoLayoutRef.current = { width, height };
                }}
                thumbnailUrl={displayThumbnail}
                duration={duration}
                episodeTitle={episodeTitle}
                showThumbnailOverlay={isLocked || !videoStarted} // Show thumbnail until video starts or if locked
                suppressPlayButton={sourceChangeInProgress || pendingPositionRestore !== null}
                showLoader={sourceChangeInProgress}
                forceShowPlay={userPaused}
                showOverlayUI={overlayVisible}
                onZoomChange={handleZoomChange}
                onPinchStart={onPinchStart}
                onPinchEnd={onPinchEnd}
              />
            )
          )}

          <Animated.View
            style={[
              {
                position: 'absolute',
                bottom: 0,
                width: '100%',
                height: Platform.OS === 'android' ? 200 + Math.max(insets.bottom, 10) : 200,
                zIndex: 5,
              },
              { opacity: overlayOpacity },
            ]}
          >
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.7)']}
              style={{ width: '100%', height: '100%' }}
            />
          </Animated.View>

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
                setEpisodesVisible(true);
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
            languages={audioTracks.map((track) => ({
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
          />

          {/* Episodes Drawer */}
          {episodes[0]?.show?.id && (
            <EpisodesModalEnhanced
              visible={episodesVisible}
              onClose={handleEpisodesModalClose}
              showId={episodes[0].show.id}
              onEpisodePress={(ep) => {
                setEpisodesVisible(false);
                onSelectEpisode?.(ep.id);
              }}
              onRefreshEpisodes={onRefreshEpisodes}
              refreshPlaybackData={refreshPlaybackData}
              onRequestUnlockModal={(episode) => {
                setEpisodesVisible(false);
                setCurrentEpisode(episode);
                modalStateMachine.transitionToModal('unlock', episode);
              }}
              onShowPress={(showId) => {
                setEpisodesVisible(false);
                navigation.navigate('VideoFeedScreen', { showId });
              }}
              coinSystemEnabled={coinSystemEnabled}
            />
          )}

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
            onOpenEpisodesList={handleOpenEpisodesList}
            onCloseEpisodesModal={handleEpisodesModalClose}
            allEpisodes={episodes}
            showInsufficientMessage={showInsufficientCoinsMessage}
            coinSystemEnabled={coinSystemEnabled}
            onSubscribe={() => {
              navigatedToMembershipRef.current = true;
            }}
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

              {/* BuyCoinsModal integration */}
              <BuyCoinsModal
                {...modalStateMachine.getModalProps('buyCoins')}
                onClose={() => modalStateMachine.closeModal()}
                onPurchaseSuccess={handlePurchaseSuccess}
                userBalance={userBalance ?? 0}
                episodeCost={currentEpisode?.coin_cost}
              />
            </>
          )}

          {showZoomPopup && (
            <Animated.View
              style={{
                position: 'absolute',
                top: Platform.OS === 'android' ? insets.top + scaleSize(60) : scaleSize(60),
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
                {isZoomed
                  ? t('video_screen.zoom.zoomed_to_cover')
                  : t('video_screen.zoom.original')}
              </GlobalText>
            </Animated.View>
          )}

          {/* Progress Slider */}
          <Animated.View
            style={[
              {
                position: 'absolute',
                bottom: Platform.OS === 'android' ? Math.max(insets.bottom, 10) : 20,
                width: '100%',
                backgroundColor: 'rgba(0,0,0,0.4)',
                padding: 10,
                zIndex: 15,
              },
              { opacity: overlayOpacity },
            ]}
          >
            <View
              pointerEvents={overlayPointerEvents}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 10,
              }}
            >
              <PlaylistIcon width={13} height={13} style={{ marginRight: 3, marginTop: 2 }} />
              <GlobalText style={[typography.smallText, { color: '#FFFFFF' }]}>
                {t('video_screen.episode_counter')}
                {currentEpisodeNumber} / {t('video_screen.episode_counter')}
                {episodesLength}
              </GlobalText>
            </View>

            <Slider
              style={{ width: '100%', height: 40 }}
              minimumValue={0}
              maximumValue={duration}
              value={sliderCurrentTime}
              minimumTrackTintColor="#fff"
              maximumTrackTintColor="#999"
              thumbTintColor="#fff"
              tapToSeek={true}
              onSlidingStart={() => {
                isInteractingRef.current = true;
                blockOverlayToggle();
              }}
              onValueChange={(value) => {
                // Provide immediate visual feedback during dragging
                setSliderCurrentTime(value);
              }}
              onSlidingComplete={(value) => {
                isInteractingRef.current = false;
                unblockOverlayToggle();

                if (player) {
                  const oldTime = sliderCurrentTime;

                  // Haptic feedback for seek completion
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

                  // Set pending seek value to prevent slider snap-back
                  setPendingSeekValue(value);

                  // Perform the seek operation
                  safeSeek(value);

                  // Keep the slider at the user's chosen position
                  setSliderCurrentTime(value);

                  // Log the seek operation
                  logSeek(oldTime, value);

                  // Safety fallback: clear pending seek after 3 seconds if not cleared by position detection
                  // This prevents the slider from getting stuck if seek detection fails
                  setTimeout(() => {
                    setPendingSeekValue(null);
                  }, 3000);
                }
              }}
            />
          </Animated.View>
        </View>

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
      </SafeAreaView>
    </ErrorBoundary>
  );
};

export default VideoScreen;
