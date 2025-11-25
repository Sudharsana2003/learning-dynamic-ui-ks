import React, { useState, useRef, useEffect } from "react";
import { View, Share, BackHandler, Platform } from "react-native";
import GlobalText from "../components/common/GlobalText";
import { useNavigation } from "@react-navigation/native"; // 1. Add useNavigation
import BackButton from "@/components/StyledBackButton"; // 3. Add BackButton
import { scaleSize } from "../utils/responsiveUtils"; // 4. Add scaleSize
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import * as Haptics from "expo-haptics";
import Slider from "@react-native-community/slider";
import { spendCoins } from "../api/coin";
import { MyListStatusManager } from "../utils/myListStatusManager";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { useUserBalance } from "../contexts/UserBalanceContext";
import { useLanguages } from "../contexts/LanguagesContext";
import { useEpisodeAudioTracks } from "../hooks/useEpisodeAudioTracks";
import { usePopup } from "../contexts/PopupContext";
import { showErrorPopup } from "../utils/popupUtils";

import VideoPlayerWrapper from "../components/video/VideoPlayerWrappers";
import OverlayControls from "../components/video/OverlayControls";
import SettingsModal from "../components/video/SettingsModal";
import SpeedSelectionModal from "../components/video/SpeedSelectionModal";
import LanguageSelectionModal from "../components/video/LanguageSelectionModal";
import QualitySelectionModal from "../components/video/QualitySelectionModal";
import VideoLoadingScreen from "../components/video/VideoLoadingScreen";
import PlaylistIcon from "@assets/videoPlayer/episodPlayIcon.svg";
import EpisodesModal from "@components/video/EpisodesModal";
import UnlockEpisodeModal from "@components/video/UnlockEpisodeModal";
import UnlockSuccessModal from "@components/video/UnlockSuccessModal";
import BuyCoinsModal from "@components/video/BuyCoinsModal";
import VideoProgressTracker from "../components/video/VideoProgressTracker";
import { typography } from "theme/typography";
import {
  addEpisodeToMyList,
  getMyListEpisodeStatus,
  getVideoStream,
  switchVideoLanguage,
  sendQualityAnalytics,
} from "api/video";
import { removeEpisodesFromMyList } from "api/mylist";
import { PLAYBACK_SPEEDS, DEFAULT_QUALITY } from "manualData/VideoPlayer";
import {
  QUALITY_BANDWIDTH_MAP,
  getBandwidthHint,
  applyCloudflareQuality,
  applyQualityToBunnyUrl,
  shouldRefreshBeforeQualityChange,
} from "../utils/qualityBandwidthUtils";
import { useVideoAnalytics } from "../hooks/useAnalytics";
import AnalyticsService from "../services/AnalyticsService";
import { usePerformanceAnalytics } from "../hooks/usePerformanceAnalytics";
import { useErrorHandling } from "../hooks/useErrorHandling";
import { useSafeExpoVideoControls } from "../hooks/useSafeExpoVideoControls";
import { useModalStateMachine } from "../hooks/useModalStateMachine";
import { useVideoPlayerDebug } from "../utils/videoDebugUtils";
import { useResumePosition } from "../hooks/useResumePosition";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";

// Import debug utilities in development
if (__DEV__) {
  require("../utils/videoDebugDev");
}

type VideoScreenProps = {
  episodeId: number;
  episodePlayback: any;
  isActive: boolean;
  episodesLength: number;
  currentEpisodeNumber: number;
  episodes: Array<any>;
  onSelectEpisode?: (episodeId: number) => void;

  // stream cache plumbing
  cachedStream?: any;
  onCacheStream?: (episodeId: number, streamData: any) => void;

  // refresh episodes data after unlock
  onRefreshEpisodes?: () => void;

  // refresh playback data for a specific episode
  refreshPlaybackData?: (episodeId: number) => Promise<void>;

  // function to get valid stream data with expiration handling
  getValidStreamData?: (episodeId: number) => Promise<any>;

  // callback to notify parent about modal state changes
  onModalStateChange?: (hasOpenModal: boolean) => void;
};

import { LANGUAGE_NAMES } from "../manualData/VideoPlayer";

const VideoScreen = ({
  episodeId,
  episodePlayback,
  isActive,
  episodesLength,
  currentEpisodeNumber,
  episodes,
  onSelectEpisode,
  cachedStream,
  onCacheStream,
  onRefreshEpisodes,
  refreshPlaybackData,
  getValidStreamData,
  onModalStateChange,
}: VideoScreenProps) => {
  const navigation = useNavigation(); // Get navigation object
  const { showPopupWithAutoClose } = usePopup();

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
  const { startTimer, endTimer, trackScreenLoadTime } =
    usePerformanceAnalytics();

  // Get episode-specific audio tracks dynamically (with caching)
  // This also includes resume_position and watch_percentage from metadata
  const { 
    availableLanguages, 
    defaultLanguage, 
    audioTracks,
    metadata: episodeMetadata,
    isLoading: languagesLoading,
    error: audioTracksError,
    refetch: refetchAudioTracks
  } = useEpisodeAudioTracks(episodeId);

  // Initialize error handling
  const {
    handleError,
    executeWithRetry,
    error: videoError,
    hasError,
    clearError,
  } = useErrorHandling();

  // Track screen load performance
  useEffect(() => {
    trackScreenLoadTime("VideoScreen");
  }, [trackScreenLoadTime]);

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
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  // Track current playing language from stream data (may differ from user preference due to fallback)
  const [currentPlayingLanguage, setCurrentPlayingLanguage] = useState<string | null>(null);

  // --- Modal State Machine (replaces multiple boolean states) ---
  const modalStateMachine = useModalStateMachine();

  // --- Episode state ---
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);
  const [showInsufficientCoinsMessage, setShowInsufficientCoinsMessage] =
    useState(false);

  // Get user balance from context (replaces manual state management)
  const {
    balance: userBalance,
    refreshBalance,
    spendCoins: deductCoins,
  } = useUserBalance();

  // --- My List state (server-backed) ---
  const [isInList, setIsInList] = useState(false);
  const [listBusy, setListBusy] = useState(false);

  const [streamData, setStreamData] = useState<any>(
    cachedStream ?? episodePlayback?.stream_data ?? null
  );
  const [loadingStream, setLoadingStream] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [audioTracksReady, setAudioTracksReady] = useState(false);

  // Quality change state management
  const [pendingPositionRestore, setPendingPositionRestore] = useState<
    number | null
  >(null);
  const [pendingPlaybackRestore, setPendingPlaybackRestore] = useState(false);
  const [pendingAudioTrackRestore, setPendingAudioTrackRestore] =
    useState<any>(null);

  // Track audio track changes to restart slider after language switch
  const [audioTrackChangeTimestamp, setAudioTrackChangeTimestamp] = useState(0);

  const controlTimeoutRef = useRef<any>(null);

  // Derived fields
  const thumbnailUrl = streamData?.thumbnail_url;
  const durationSeconds = streamData?.video_duration_seconds ?? 0;
  const episodeTitle = episodePlayback?.episode_title || "";

  // Resume position functionality
  const {
    resumePosition,
    watchPercentage,
    updateProgress,
    setInitialPosition,
    canResume,
  } = useResumePosition(episodeId, "mobile");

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
  const { safePlay, safePause, safeReplay, safeSeek } =
    useSafeExpoVideoControls(player);

  // Track player initialization state to avoid calling methods on uninitialized player
  const [playerInitialized, setPlayerInitialized] = useState(false);
  const [pendingPlaybackResumption, setPendingPlaybackResumption] = useState(false);

  // Get user preferences from context (replaces SecureStore access)
  const {
    selectedLanguage,
    setSelectedLanguage: setUserLanguage,
    isLoading: preferencesLoading,
  } = useUserPreferences();

  // Initialize selectedLanguage state from context when loaded
  useEffect(() => {
    // Language preference loaded from context
  }, [preferencesLoading, selectedLanguage]);

  //Clear stream data when episode changes to prevent old video audio playing
  useEffect(() => {
    setStreamData(null);
    setLoadingStream(false);
    setCurrentPlayingLanguage(null); // Reset current playing language on episode change
  }, [episodeId]);

  // Reset audio tracks ready state when episode changes or stream URL changes (new video loading)
  useEffect(() => {
    console.log(
      `🔄 Resetting audio tracks for new episode/stream: ${episodeId}`
    );
    setAudioTracksReady(false);
  }, [episodeId, streamData?.stream_url]);

  // Initialize player source when stream data becomes available
  useEffect(() => {
    if (!streamData?.stream_url || !isActive || loadingStream) {
      setPlayerInitialized(false);
      return;
    }

    if (!player) {
      console.error('Player not available for source initialization');
      return;
    }

    const initializePlayerSource = async () => {
      try {
        // Validate player state before any operations
        if (typeof player.replace !== 'function') {
          console.error('Player replace method not available');
          return;
        }

        console.log(`Initializing player source: ${streamData.stream_url.substring(0, 50)}...`);

        // Ensure player is paused before source change
        if (player.playing) {
          safePause();
          await new Promise(resolve => setTimeout(resolve, 100)); // Brief pause for state stabilization
        }

        // Replace source with validation
        console.log(`Replacing video source with stream URL: ${streamData.stream_url}`);
        player.replace(streamData.stream_url);
        
        // Immediately pause after replace to prevent unwanted audio playback
        player.pause();
        console.log('Player paused after source initialization - waiting for correct audio track selection');

        // Reset states for new source
        setAudioTracksReady(false);
        setPlayerInitialized(true); // Mark player as initialized with new source

        console.log('Player source initialized successfully');
      } catch (error) {
        console.error('Failed to initialize player source:', error);
        setPlayerInitialized(false);
      }
    };

    initializePlayerSource();
  }, [
    player,
    streamData?.stream_url,
    episodeId,
    isActive,
    loadingStream,
    safePause,
  ]);

  // Non-blocking MyList status management with smart caching
  useEffect(() => {
    if (!episodeId) return;

    console.log(`📋 Starting MyList status fetch for episode ${episodeId}`);
    const statusManager = MyListStatusManager.getInstance();
    let cancelled = false;

    const { immediate, update } = statusManager.getStatus(
      episodeId.toString(),
      (id) => getMyListEpisodeStatus(parseInt(id))
    );

    // Use immediate cached value if available
    if (immediate !== null) {
      console.log(
        `⚡ MyList status from cache for episode ${episodeId}:`,
        immediate
      );
      setIsInList(immediate);
    }

    // Update with fresh data in background
    console.log(`🔄 Fetching fresh MyList status for episode ${episodeId}`);
    const startTime = Date.now();
    update
      .then((isInList) => {
        if (!cancelled) {
          const fetchTime = Date.now() - startTime;
          console.log(
            `✅ MyList status fetched in ${fetchTime}ms for episode ${episodeId}:`,
            isInList
          );
          setIsInList(isInList);
        }
      })
      .catch((error) => {
        const fetchTime = Date.now() - startTime;
        console.error(
          `❌ Background MyList status update failed after ${fetchTime}ms for episode ${episodeId}:`,
          error
        );
        if (!cancelled) {
          setIsInList(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [episodeId]);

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

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      backAction
    );

    return () => backHandler.remove();
  }, []);

  // Resume playback after player reinitialization (e.g., after language switch)
  useEffect(() => {
    if (playerInitialized && pendingPlaybackResumption && audioTracksReady && !userPaused && !isLocked) {
      setPendingPlaybackResumption(false);
      // The main playback control effect will handle starting playback
    }
  }, [playerInitialized, pendingPlaybackResumption, audioTracksReady, userPaused, isLocked]);

  const addToList = async () => {
    setListBusy(true);
    try {
      await addEpisodeToMyList(episodeId);
      setIsInList(true);
      // Update cache for instant feedback on subsequent loads
      MyListStatusManager.getInstance().updateCache(episodeId.toString(), true);
    } catch (e) {
      handleError(e, "VideoScreen.addToList", {
        showAlert: true,
        fallbackMessage: "Failed to add episode to My List. Please try again.",
        retryCallback: addToList,
      });
    } finally {
      setListBusy(false);
    }
  };

  const removeFromList = async () => {
    setListBusy(true);
    try {
      await removeEpisodesFromMyList([episodeId]);
      setIsInList(false);
      // Update cache for instant feedback on subsequent loads
      MyListStatusManager.getInstance().updateCache(
        episodeId.toString(),
        false
      );
    } catch (e) {
      handleError(e, "VideoScreen.removeFromList", {
        showAlert: true,
        fallbackMessage:
          "Failed to remove episode from My List. Please try again.",
        retryCallback: removeFromList,
      });
    } finally {
      setListBusy(false);
    }
  };

  const handleAddToList = () => {
    if (listBusy) return;
    if (isInList) removeFromList();
    else addToList();
  };

  // Fetches and caches video stream data for active episodes
  useEffect(() => {
    if (!isActive) return; // Only fetch for the active episode
    if (!episodePlayback) return;

    // Use cached stream data if available and it's for the current episode
    if (cachedStream && cachedStream.episode_id === episodeId) {
      setStreamData(cachedStream);
      
      // Initialize current playing language from cached stream data
      if (cachedStream.language?.code) {
        setCurrentPlayingLanguage(cachedStream.language.code);
      }
      
      return;
    }

    const canAccess = episodePlayback?.has_access === true;
    const hasStreamUrl = streamData?.stream_url != null;

    // If episode has access and we have stream data in playback, use it
    if (canAccess && episodePlayback?.stream_data?.stream_url) {
      setStreamData(episodePlayback.stream_data);
      onCacheStream?.(episodeId, episodePlayback.stream_data);
      return;
    }

    // If no access, set stream data to null (locked state)
    if (!canAccess) {
      setStreamData(episodePlayback?.stream_data ?? null);
      return;
    }

    if (hasStreamUrl) {
      return;
    }

    // At this point: has access but no stream URL - fetch it
    let cancelled = false;
    const fetchStreamUrl = async () => {
      console.log(
        `🎬 Starting stream fetch for episode ${episodeId} (has_access: ${canAccess})`
      );
      setLoadingStream(true);

      try {
        const startTime = Date.now();
        const result = await executeWithRetry(
          async () => {
            let streamData;

            // Use expiration-aware stream data fetching if available
            if (getValidStreamData) {
              console.log(
                `📡 Using getValidStreamData for episode ${episodeId}`
              );
              streamData = await getValidStreamData(episodeId);
            } else {
              // Fallback to direct API call for backward compatibility
              console.log(`📡 Using direct API call for episode ${episodeId}`);
              const response = await getVideoStream({
                episode_id: episodePlayback.episode_id ?? episodeId,
              });
              streamData = response.data.stream_data;
            }

            if (!cancelled && streamData) {
              const fetchTime = Date.now() - startTime;
              console.log(
                `✅ Stream data fetched in ${fetchTime}ms for episode ${episodeId}`
              );
              setStreamData(streamData);
              
              // Update current playing language from stream data (handles fallback)
              if (streamData.language?.code) {
                setCurrentPlayingLanguage(streamData.language.code);
              }
              
              onCacheStream?.(episodeId, streamData); // Cache after success
            }

            return streamData;
          },
          "VideoScreen.fetchStreamUrl",
          3 // max retries
        );

        // If result is null, executeWithRetry already handled the error
        if (result === null && !cancelled) {
          console.log(`❌ Stream fetch failed for episode ${episodeId}`);
          setStreamData(null);
        }
      } catch (err) {
        console.error(
          `❌ Failed to fetch stream for episode ${episodeId}:`,
          err
        );
        if (!cancelled) setStreamData(null);
      } finally {
        if (!cancelled) {
          console.log(`🏁 Stream fetch completed for episode ${episodeId}`);
          setLoadingStream(false);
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
    cachedStream,
    streamData, // Add streamData to detect when we need to fetch
    onCacheStream,
    getValidStreamData,
    executeWithRetry,
  ]);

  // Set initial resume position from metadata (already fetched by useEpisodeAudioTracks)
  useEffect(() => {
    if (!episodeId || !streamData?.video_duration_seconds || !episodeMetadata) return;

    // Check if user has previous watch progress
    if (episodeMetadata.resume_position && episodeMetadata.watch_percentage) {
      const resumeSeconds = episodeMetadata.resume_position;
      const watchPercent = episodeMetadata.watch_percentage;

      // Set initial position for resume functionality
      setInitialPosition(resumeSeconds, watchPercent);

      // Only auto-resume if watch progress is between 5% and 95%
      if (watchPercent > 5 && watchPercent < 95) {
        console.log(
          `📺 Auto-resuming episode ${episodeId} at ${Math.round(
            watchPercent
          )}% (${resumeSeconds}s)`
        );

        // Set pending position restore for when player is ready
        setPendingPositionRestore(resumeSeconds);
      }
    }
  }, [episodeId, streamData?.video_duration_seconds, episodeMetadata, setInitialPosition]);

  // Initialize available qualities from frontend quality mapping
  useEffect(() => {
    const qualities = Object.keys(QUALITY_BANDWIDTH_MAP);
    setAvailableQualities(qualities);
  }, []);

  // Handle position restoration after quality change
  useEffect(() => {
    if (
      !player ||
      !pendingPositionRestore ||
      !player.duration ||
      player.duration <= 0
    ) {
      return;
    }
    // Restore position
    safeSeek(pendingPositionRestore);

    // Restore audio track if it was set
    if (pendingAudioTrackRestore) {
      // Safe access to availableAudioTracks
      let availableAudioTracks;
      try {
        availableAudioTracks = player.availableAudioTracks;
      } catch (audioTracksError) {
        console.error(
          "Error accessing availableAudioTracks during restore:",
          audioTracksError
        );
        availableAudioTracks = null;
      }

      if (availableAudioTracks && availableAudioTracks.length > 0) {
        const matchingTrack = availableAudioTracks.find(
          (track) =>
            track.language === pendingAudioTrackRestore.language ||
            track.label === pendingAudioTrackRestore.label
        );
        if (matchingTrack) {
          // Validate matchingTrack is actually an audio track object before setting
          if (
            matchingTrack &&
            typeof matchingTrack === "object" &&
            (matchingTrack.label || matchingTrack.language || matchingTrack.id)
          ) {
            try {
              player.audioTrack = matchingTrack;
            } catch (trackError) {
              console.error("Error restoring audio track:", trackError);
              console.log("Matching track object:", matchingTrack);
            }
          } else {
            console.error(
              "Invalid matching track object found during restore:",
              matchingTrack
            );
          }
        }
      }
    }

    // Restore playback state
    if (pendingPlaybackRestore) {
      safePlay();
    }
    // Clear pending restoration state
    setPendingPositionRestore(null);
    setPendingPlaybackRestore(false);
    setPendingAudioTrackRestore(null);
  }, [
    player,
    player?.duration,
    pendingPositionRestore,
    pendingPlaybackRestore,
    pendingAudioTrackRestore,
    safeSeek,
    safePlay,
  ]);

  // Detect when audio tracks become available and auto-select the correct language BEFORE playback starts
  useEffect(() => {
    if (!player) return;

    const checkAudioTracks = () => {
      try {
        // Validate player is still in usable state before accessing properties
        if (!player || typeof player.play !== "function") {
          return;
        }

        // Test if player is released by attempting to access a property
        try {
          const _ = player.playing;
        } catch (playerStateError) {
          console.error("Player state access failed:", playerStateError);
          return;
        }

        // Now safe to check audio tracks - wrap in try-catch for native access
        let availableAudioTracks;
        try {
          availableAudioTracks = player.availableAudioTracks;
        } catch (audioTracksError) {
          console.error(
            "Error accessing availableAudioTracks property:",
            audioTracksError
          );
          return;
        }

        if (
          availableAudioTracks &&
          availableAudioTracks.length > 0 &&
          !audioTracksReady
        ) {
          console.log(
            `🎵 Audio tracks detected (${availableAudioTracks.length} tracks) for episode ${episodeId}`
          );

          // CRITICAL: Select the correct audio track BEFORE marking as ready
          // This ensures the correct language is set before playback starts
          if (selectedLanguage) {
            console.log(
              "🎯 Pre-selecting audio track before playback:",
              selectedLanguage
            );
            const normalizedLang = selectedLanguage.toLowerCase();

            const targetTrack = availableAudioTracks.find((track) => {
              const trackLabel = track.label?.toLowerCase() || "";
              // Fast check: label starts with "ml ", "kn ", "te ", "ta ", "en ", etc.
              return trackLabel.startsWith(normalizedLang + " ");
            });

            if (targetTrack) {
              // Always set the track, even if it appears to be current
              // This ensures correct audio on initial load
              console.log(
                "✅ Setting audio track BEFORE playback starts:",
                targetTrack.label || targetTrack.language
              );

              // Validate targetTrack is actually an audio track object before setting
              if (
                targetTrack &&
                typeof targetTrack === "object" &&
                (targetTrack.label || targetTrack.language || targetTrack.id)
              ) {
                try {
                  player.audioTrack = targetTrack;
                  setAudioTrackChangeTimestamp(Date.now());

                  // Track analytics for auto-selection
                  AnalyticsService.logAudioTrackChange(
                    episodeId.toString(),
                    "default",
                    selectedLanguage,
                    player.currentTime || 0
                  );
                } catch (trackError) {
                  console.error(
                    "Error setting audio track during auto-selection:",
                    trackError
                  );
                  console.log("Target track object:", targetTrack);
                }
              } else {
                console.error("Invalid audio track object found:", targetTrack);
              }
            } else {
              console.log(
                "⚠️ No matching audio track found for language:",
                selectedLanguage
              );
            }
          }

          // Mark audio tracks as ready AFTER correct track is selected
          // This allows playback to start with the correct audio
          console.log(
            "✅ Audio tracks ready - playback can start with correct language"
          );
          setAudioTracksReady(true);
        }
      } catch (error) {
        // Player is released or in invalid state - silently skip check
        console.error("Error checking audio tracks:", error);
      }
    };

    // Check immediately
    checkAudioTracks();

    // Check more frequently for faster audio track detection (100ms instead of 500ms)
    // This reduces the delay between track availability and selection
    const interval = setInterval(() => {
      // Stop polling if player becomes invalid or tracks are ready
      if (!player || typeof player.play !== "function") {
        clearInterval(interval);
        return;
      }

      if (!audioTracksReady) {
        checkAudioTracks();
      } else {
        clearInterval(interval);
      }
    }, 100); // Faster polling for quicker audio track detection

    return () => clearInterval(interval);
  }, [player, audioTracksReady, selectedLanguage, episodeId]);
  

  // Configure audio track when language selection changes manually (expo-video audio track API)
  useEffect(() => {
    console.log("🎵 Manual language selection effect triggered", {
      episodeId,
      selectedLanguage,
      hasPlayer: !!player,
      availableTracksCount: player?.availableAudioTracks?.length,
      audioTracksReady,
      currentTrack: player?.audioTrack?.language,
    });

    // Safe access to availableAudioTracks
    let availableAudioTracks;
    try {
      availableAudioTracks = player?.availableAudioTracks;
    } catch (audioTracksError) {
      console.error(
        "Error accessing availableAudioTracks in manual selection:",
        audioTracksError
      );
      return;
    }

    if (
      !player ||
      !selectedLanguage ||
      !availableAudioTracks?.length ||
      !audioTracksReady
    ) {
      console.log(
        "🎵 Skipping manual language selection - missing requirements"
      );
      return;
    }

    try {
      // Validate player is still in usable state
      if (typeof player.play !== "function") {
        return;
      }

      // Test if player is released by attempting to access a property
      const _ = player.playing;

      // Enhanced matching logic for multiple track formats - same as auto-selection
      const normalizedLang = selectedLanguage.toLowerCase();

      const targetTrack = availableAudioTracks.find((track) => {
        const trackLabel = track.label?.toLowerCase() || "";
        const trackLanguage = track.language?.toLowerCase() || "";
        const trackId = track.id?.toLowerCase() || "";

        console.log(
          `🔍 Manual selection checking track: id="${trackId}", label="${trackLabel}", language="${trackLanguage}"`
        );

        // Multiple matching strategies - prioritize track ID which seems more reliable
        return (
          trackId.includes(normalizedLang) || // "group_audio:ml" contains "ml" Android
          trackLabel.startsWith(normalizedLang + " ") || // "ml - മലയാളം" iPhone
          trackLabel.startsWith(normalizedLang + "-") || // "ml-IN"
          trackLanguage === normalizedLang || // Direct language code
          trackLanguage.startsWith(normalizedLang + "-") || // "ml-IN"
          trackLabel.includes(normalizedLang) || // Contains language
          trackLanguage.includes(normalizedLang) // Language contains code
        );
      });

      if (targetTrack && player.audioTrack !== targetTrack) {
        console.log("🎵 Manual language change - switching audio track", {
          from: player.audioTrack?.language || "unknown",
          to: targetTrack.label || targetTrack.language,
          episodeId,
          selectedLanguage,
        });

        // Validate targetTrack is actually an audio track object before setting
        if (
          targetTrack &&
          typeof targetTrack === "object" &&
          (targetTrack.label || targetTrack.language || targetTrack.id)
        ) {
          try {
            const wasPlaying = player.playing;

            player.audioTrack = targetTrack;
            setAudioTrackChangeTimestamp(Date.now());

            // Platform-specific playback handling for manual changes
            if (Platform.OS === "android" && wasPlaying) {
              safePause();
              setTimeout(() => safePlay(), 50);
            } else if (Platform.OS === "ios" && wasPlaying) {
              setTimeout(() => safePlay(), 100);
            }

            // Track analytics for manual language changes
            AnalyticsService.logAudioTrackChange(
              episodeId.toString(),
              player.audioTrack?.language || "unknown",
              selectedLanguage,
              player.currentTime || 0
            );
          } catch (trackError) {
            console.error(
              "Error setting audio track during manual change:",
              trackError
            );
            console.log("Target track object:", targetTrack);
          }
        } else {
          console.error(
            "Invalid audio track object found during manual change:",
            targetTrack
          );
        }
      } else if (!targetTrack) {
        console.log(
          "🎵 No matching audio track found for language:",
          selectedLanguage,
          "Available tracks:",
          availableAudioTracks.map((t) => t.label || t.language)
        );
      } else {
        console.log(
          "🎵 Audio track already correct:",
          player.audioTrack?.language
        );
      }
    } catch (error) {
      // Silently skip if player unavailable
      console.error("Error during manual language change:", error);
    }
  }, [
    player,
    selectedLanguage,
    episodeId,
    audioTracksReady,
    safePlay,
    safePause,
  ]);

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

      modalStateMachine.showModal("unlock", currentEp);
      refreshBalance(true);
    } else {
      modalStateMachine.closeModal();
    }
  }, [isActive, episodeId, episodes, refreshBalance]);

  // Safe wrapper for playingChange event to prevent "shared object released" errors
  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: (() => {
      try {
        return player?.playing ?? false;
      } catch (error) {
        // Player in invalid state during transition
        return false;
      }
    })(),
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

    console.log("🎮 Playback control triggered:", {
      episodeId,
      isActive,
      userPaused,
      isLocked,
      hasStreamUrl: !!streamData?.stream_url,
      loadingStream,
      audioTracksReady,
      playerPlaying: player.playing,
      playerInitialized,
    });

    if (isActive) {
      // Only start playback when ALL conditions are met, including audio tracks ready
      const shouldAutoplay = !userPaused &&
        !isLocked &&
        streamData?.stream_url &&
        !loadingStream &&
        audioTracksReady;

      console.log("🎯 Autoplay check:", {
        shouldAutoplay,
        userPaused,
        isLocked,
        hasStreamUrl: !!streamData?.stream_url,
        loadingStream,
        audioTracksReady,
        isCurrentlyPlaying: player.playing,
      });

      if (shouldAutoplay) {
        if (!player.playing) {
          console.log("▶️ Starting autoplay (all conditions met)");
          logState("PLAY_ATTEMPTED");
          safePlay();
          logStart(selectedQuality, selectedLanguage);
        } else {
          console.log("Already playing - autoplay conditions satisfied");
        }
      } else {
        if (
          player.playing &&
          (userPaused ||
            isLocked ||
            loadingStream ||
            !streamData?.stream_url ||
            !audioTracksReady)
        ) {
          logState("PAUSE_CONDITION_MET");
          safePause();
          logPause(currentTime);
        }
      }
    } else {
      // Immediately pause when not active (out of focus/scroll)
      if (player.playing) {
        logState("PAUSE_INACTIVE");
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
    audioTracksReady,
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

      // Track completion when video reaches 95% or near end
      if (progressPercent >= 95 && time > 0) {
        logComplete(player.duration);
      }
    }
  };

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
        if (player && typeof player.currentTime === "number") {
          const newTime = player.currentTime ?? 0;

          // If we have a pending seek, check if the player has reached the target position
          if (pendingSeekValue !== null) {
            const seekTolerance = 0.5; // 0.5 second tolerance
            const hasReachedTarget =
              Math.abs(newTime - pendingSeekValue) <= seekTolerance;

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
          if (player && typeof player.currentTime === "number") {
            const newTime = player.currentTime ?? 0;

            // Apply same logic as main update loop
            if (pendingSeekValue !== null) {
              const seekTolerance = 0.5;
              const hasReachedTarget =
                Math.abs(newTime - pendingSeekValue) <= seekTolerance;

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
  }, [
    player,
    isActive,
    isPlaying,
    audioTrackChangeTimestamp,
    pendingSeekValue,
  ]);

  // Calculates video duration for UI slider
  useEffect(() => {
    setDuration(durationSeconds);
  }, [durationSeconds]);

  // Applies playback speed changes to the video player instance
  useEffect(() => {
    if (player) player.playbackRate = playbackSpeed;
  }, [playbackSpeed, player]);

  // Immediate pause when video becomes inactive (out of focus/scroll)
  useEffect(() => {
    if (!isActive && player && player.playing) {
      console.log("🚫 Immediate pause - video out of focus");
      logState("IMMEDIATE_PAUSE_OUT_OF_FOCUS");
      safePause();
    }
  }, [isActive, player, safePause, logState]);

  // Emergency pause when no stream URL available but player is playing (prevents audio-only)
  useEffect(() => {
    if (player && player.playing && !streamData?.stream_url) {
      console.log("🚨 Emergency pause - no stream URL but player playing");
      logState("EMERGENCY_PAUSE_NO_SOURCE");
      safePause();
    }
  }, [player, streamData?.stream_url, safePause, logState]);

  // Reset userPaused when episode changes & becomes active (optional design choice)
  useEffect(() => {
    if (isActive) setUserPaused(false);
    // Clear any pending seek when episode changes
    setPendingSeekValue(null);
  }, [episodeId, isActive]);

  // Handles episode unlock with coin payment
  const handleUnlock = async () => {
    if (!currentEpisode) return;

    const coinCost = currentEpisode.coin_cost || 0;

    try {
      // Optimistically deduct coins from balance (instant UI feedback)
      deductCoins(coinCost);

      await spendCoins(currentEpisode.id, coinCost);

      modalStateMachine.transitionToModal("success", currentEpisode);

      // Refresh episodes data and WAIT for completion
      await onRefreshEpisodes?.();

      // Refresh playback data for this episode to update has_access flag
      await refreshPlaybackData?.(currentEpisode.id);
    } catch (error: any) {
      // Rollback optimistic balance deduction on failure
      refreshBalance(true);

      handleError(error, "VideoScreen.handleUnlock", {
        showAlert: true,
        fallbackMessage:
          "Failed to unlock episode. Your coins have not been deducted. Please try again.",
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
    modalStateMachine.transitionToModal("unlock", currentEpisode);
  };

  const handleOpenEpisodesList = () => {
    setEpisodesVisible(true);
  };

  const handleEpisodesModalClose = () => {
    setEpisodesVisible(false);
  };

  const handleLanguageChange = async (newLanguage: string) => {
    if (!player) {
      console.error('Cannot change language - player not available');
      return;
    }

    // Validate player object state before proceeding
    try {
      // Check if player methods are available
      if (typeof player.replace !== 'function' || typeof player.pause !== 'function') {
        console.error('Cannot change language - player methods not available');
        return;
      }

      // Test player state access
      const _ = player.playing;
    } catch (playerStateError) {
      console.error('Cannot change language - player in invalid state:', playerStateError);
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
      console.log(`Switching language from ${previousLanguage} to ${newLanguage}`);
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
        
        // Cache the new stream data
        if (onCacheStream) {
          onCacheStream(episodeId, newStreamData);
        }

        // Update stream data to trigger player reinitialization
        if (newStreamData.stream_url) {
          try {
            // Update the stream data state - this will trigger the useEffect above
            // which will properly reinitialize the player with the new source
            setStreamData(newStreamData);
            setPlayerInitialized(false); // Mark as needing reinitialization
            
            // Store playback state for resumption after source loads
            if (wasPlaying) {
              setPendingPlaybackResumption(true);
            }
          } catch (error: any) {
            console.error('Failed to initiate language switch:', error);
            throw new Error(`Language switch error: ${error?.message || 'Unknown error'}`);
          }
        } else {
          console.warn('Cannot switch language - no stream URL in response');
          throw new Error('No stream URL received for language switch');
        }

        // Update user preferences context (handles SecureStore in background)
        await setUserLanguage(newLanguage);
        
        // Track successful language URL switch (different from audio track change)
        AnalyticsService.logEvent("video_language_url_switch", {
          episode_id: episodeId,
          from_language: previousLanguage,
          to_language: newLanguage,
          provider: newStreamData.provider,
          switch_timestamp: new Date().toISOString(),
          current_position: currentPosition,
        });
        
      } else {
        throw new Error("Invalid response from language switch API");
      }

    } catch (error) {
      console.error("Failed to switch language:", error);
      
      // Show error to user
      showErrorPopup(
        "Language Switch Failed",
        "Unable to switch language. Please try again."
      );
      
      // Revert UI state on error
      // selectedLanguage will remain as previous value since setUserLanguage wasn't called
      
    } finally {
      setLoadingStream(false);
    }
  };

  const handleQualityChange = async (newQuality: string) => {
    if (newQuality === selectedQuality) return;

    const previousQuality = selectedQuality;
    const currentPosition = player?.currentTime || 0;
    const wasPlaying = player?.playing || false;
    const currentAudioTrack = player?.audioTrack;

    // Update quality state immediately for UI feedback
    setSelectedQuality(newQuality);
    setQualityVisible(false);

    // Track quality change analytics
    logQualityChange(previousQuality, newQuality, currentPosition);

    try {
      // Decide if we need a backend refresh first (token near expiry)
      let baseStreamUrl = streamData?.stream_url || "";
      if (!baseStreamUrl) throw new Error("No existing stream URL to modify");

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
      const updatedUrl = streamData?.provider === 'bunny' 
        ? applyQualityToBunnyUrl(baseStreamUrl, newQuality)
        : applyCloudflareQuality(baseStreamUrl, newQuality);

      // Prepare restoration states before swapping URL
      setPendingPositionRestore(currentPosition);
      setPendingPlaybackRestore(wasPlaying);
      setPendingAudioTrackRestore(currentAudioTrack);

      // Mutate stream data locally for instant switch
      const newStreamData = {
        ...refreshedData,
        stream_url: updatedUrl,
      };
      setStreamData(newStreamData);
      onCacheStream?.(episodeId, newStreamData);

      const bandwidthHint = getBandwidthHint(newQuality);
      await sendQualityAnalytics({
        episode_id: episodeId,
        quality_chosen: newQuality,
        bandwidth_hint: bandwidthHint,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : 'native',
        network_type: (navigator as any)?.connection?.effectiveType || 'unknown',
      });
    } catch (error) {
      console.error("Quality change failed:", error);
      setSelectedQuality(previousQuality);
      try {
        await sendQualityAnalytics({
          episode_id: episodeId,
          quality_chosen: newQuality,
          bandwidth_hint: getBandwidthHint(newQuality),
          error_message: error instanceof Error ? error.message : 'unknown_error'
        });
      } catch (analyticsError) {
        console.warn("Failed to send quality failure analytics:", analyticsError);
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
      duration > 0 &&
      (currentTime >= duration - 0.5 || currentTime / duration >= 0.98);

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
      // Create enhanced deep link with episode-specific URL
      const { buildSmartShareUrl } = await import("../utils/deeplink");
      const shareUrl: string = buildSmartShareUrl("video", { episodeId });

      const episodeName = episodeTitle || "this KadhaiShorts episode";
      const episodeInfo = currentEpisodeNumber
        ? `Episode ${currentEpisodeNumber}: ${episodeName}`
        : episodeName;

      const shareMessage = `Check out ${episodeInfo}!\n\n${shareUrl}`;

      await Share.share({
        message: shareMessage,
        title: episodeTitle || "KadhaiShorts Episode",
        url: shareUrl, // For platforms that support separate URL sharing
      });
    } catch {
      // Handle share error
      const options = showErrorPopup("Share", "Failed to share episode.");
      showPopupWithAutoClose(options);
    }
  };

  // Show error fallback if stream fails to load for unlocked episodes
  if (
    hasError &&
    videoError &&
    !isLocked &&
    !streamData?.stream_url &&
    !loadingStream
  ) {
    return (
      <View style={{ flex: 1, backgroundColor: "black" }}>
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
      <View style={{ flex: 1, backgroundColor: "black", overflow: "hidden" }}>
        {/* Back Button - Now placed here to be always visible */}
        <View
          style={{
            position: "absolute",
            top: scaleSize(20), // Position below status bar
            left: scaleSize(16),
            zIndex: 99, // Ensure it's on top of other UI
          }}
          pointerEvents="box-none"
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
            label={episodesVisible ? episodes[0]?.show?.title : " "}
            color="#FFFFFF"
          />
        </View>

        {/* Video Progress Tracker Component */}
        <VideoProgressTracker
          player={player}
          episodeId={episodeId}
          duration={duration}
          isActive={isActive}
          onCurrentTimeUpdate={handleCurrentTimeUpdate}
        />

        {/* Video Player */}
        {loadingStream ? (
          <VideoLoadingScreen
            episodeTitle={episodeTitle}
            episodeNumber={currentEpisodeNumber}
            thumbnailUrl={thumbnailUrl}
            showEpisodeInfo={true}
            estimatedLoadTime={1300}
          />
        ) : (
          // Only render player when we have both player and stream URL
          player &&
          streamData?.stream_url && (
            <VideoPlayerWrapper
              player={player}
              isPlaying={isPlaying && !isLocked && !loadingStream} // Don't play if locked or loading
              togglePlayback={isLocked ? () => {} : togglePlayback} // Disable toggle if locked
              thumbnailUrl={displayThumbnail}
              paused={!isPlaying || isLocked || loadingStream} // Always paused if locked or loading
              duration={duration}
              episodeTitle={episodeTitle}
              showThumbnailOverlay={isLocked} // Show thumbnail overlay for locked videos
              // No longer passing back button props here
            />
          )
        )}

        {/* Gradient Overlay */}
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.7)"]}
          style={{
            position: "absolute",
            bottom: 0,
            width: "100%",
            height: 200,
            zIndex: 5,
          }}
        />

        {/* Overlay Controls (My List wired) */}
        <OverlayControls
          onSettingsPress={() => {
            setSettingsVisible(true);
            refetchAudioTracks();
          }}
          onAddToList={handleAddToList}
          isInList={isInList}
          onShare={handleShare}
          onEpisodesPress={() => setEpisodesVisible(true)}
        />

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
            audioTracks.find((track) => track.language_code === (currentPlayingLanguage || selectedLanguage))
              ?.language_name || LANGUAGE_NAMES[currentPlayingLanguage || selectedLanguage] || (currentPlayingLanguage || selectedLanguage)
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
            AnalyticsService.logEvent("video_speed_changed", {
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
        <EpisodesModal
          visible={episodesVisible}
          onClose={handleEpisodesModalClose}
          episodes={episodes}
          onEpisodePress={(ep) => {
            setEpisodesVisible(false);
            onSelectEpisode?.(ep.id);
          }}
          showTitle={episodes[0]?.show?.title}
          genre={episodes[0]?.show?.genre?.name}
          onRefreshEpisodes={onRefreshEpisodes}
          refreshPlaybackData={refreshPlaybackData}
        />

        {/* Unlock Episode Modal */}
        <UnlockEpisodeModal
          {...modalStateMachine.getModalProps("unlock")}
          episode={modalStateMachine.modalData || currentEpisode}
          userBalance={userBalance ?? 0}
          onClose={handleUnlockModalClose}
          onBuyCoins={() => {
            modalStateMachine.transitionToModal("buyCoins", currentEpisode);
          }}
          onUnlock={handleUnlock}
          onOpenEpisodesList={handleOpenEpisodesList}
          allEpisodes={episodes}
          showInsufficientMessage={showInsufficientCoinsMessage}
        />

        {/* UnlockSuccessModal integration */}
        <UnlockSuccessModal
          {...modalStateMachine.getModalProps("success")}
          episode={modalStateMachine.modalData || currentEpisode}
          coinsSpent={currentEpisode?.coin_cost || 0}
          newBalance={userBalance ?? 0}
          onClose={handleUnlockSuccessModalClose}
        />

        {/* BuyCoinsModal integration */}
        <BuyCoinsModal
          {...modalStateMachine.getModalProps("buyCoins")}
          onClose={() => modalStateMachine.closeModal()}
          onPurchaseSuccess={handlePurchaseSuccess}
          userBalance={userBalance ?? 0}
          episodeCost={currentEpisode?.coin_cost}
        />

        {/* Progress Slider */}
        <View
          style={{
            position: "absolute",
            bottom: 20,
            width: "100%",
            backgroundColor: "rgba(0,0,0,0.4)",
            padding: 10,
            zIndex: 15,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 10,
            }}
          >
            <PlaylistIcon
              width={13}
              height={13}
              style={{ marginRight: 3, marginTop: 2 }}
            />
            <GlobalText style={typography.smallText}>
              EP.{currentEpisodeNumber} / EP.{episodesLength}
            </GlobalText>
          </View>
          <Slider
            style={{ width: "100%", height: 40 }}
            minimumValue={0}
            maximumValue={duration}
            value={sliderCurrentTime}
            minimumTrackTintColor="#fff"
            maximumTrackTintColor="#999"
            thumbTintColor="#fff"
            tapToSeek={true}
            onValueChange={(value) => {
              // Provide immediate visual feedback during dragging
              setSliderCurrentTime(value);
            }}
            onSlidingComplete={(value) => {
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
        </View>
      </View>
    </ErrorBoundary>
  );
};

export default VideoScreen;
