import React, { useState, useRef, useEffect } from "react";
import { View, Text, Share, Alert, BackHandler, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";
import { spendCoins } from "../api/coin";
import { MyListStatusManager } from "../utils/myListStatusManager";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { useUserBalance } from "../contexts/UserBalanceContext";
import { useLanguages } from "../contexts/LanguagesContext";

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
import BackButton from "@/components/StyledBackButton";
import {
  addEpisodeToMyList,
  getMyListEpisodeStatus,
  getVideoStream,
  sendQualityAnalytics,
  getEpisodeMetadata,
} from "api/video";
import { removeEpisodesFromMyList } from "api/mylist";
import { PLAYBACK_SPEEDS, DEFAULT_QUALITY } from "manualData/VideoPlayer";
import {
  QUALITY_BANDWIDTH_MAP,
  getBandwidthHint,
} from "../utils/qualityBandwidthUtils";
import { useVideoAnalytics } from "../hooks/useAnalytics";
import AnalyticsService from "../services/AnalyticsService";
import { usePerformanceAnalytics } from "../hooks/usePerformanceAnalytics";
import { useErrorHandling } from "../hooks/useErrorHandling";
import { useSafeExpoVideoControls } from "../hooks/useSafeExpoVideoControls";
import { useModalStateMachine } from "../hooks/useModalStateMachine";
import { useVideoPlayerDebug } from "../utils/videoDebugUtils";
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

  // function to get valid stream data with expiration handling
  getValidStreamData?: (episodeId: number) => Promise<any>;

  // callback to notify parent about modal state changes
  onModalStateChange?: (hasOpenModal: boolean) => void;
};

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
  getValidStreamData,
  onModalStateChange,
}: VideoScreenProps) => {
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

  // Get languages from global context (fetched once on app startup)
  const { languages: availableLanguages, isLoading: languagesLoading } =
    useLanguages();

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

  // --- Modal State Machine (replaces multiple boolean states) ---
  const modalStateMachine = useModalStateMachine();

  // --- Episode state ---
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);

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
    cachedStream ?? episodePlayback?.stream_data ?? null,
  );
  const [loadingStream, setLoadingStream] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [audioTracksReady, setAudioTracksReady] = useState(false);

  const [audioTrackMapping, setAudioTrackMapping] = useState<
    Map<string, string>
  >(new Map());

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

  // Check if current episode is locked
  const currentEp = episodes.find((ep) => ep.id === episodeId);
  const isLocked = currentEp?.locked === true;

  // Display thumbnail for locked episodes, otherwise use video thumbnail
  const showThumbnail = currentEp?.show?.thumbnail;
  const displayThumbnail = isLocked ? showThumbnail : thumbnailUrl;

  // Initialize video player with stream URL (only when available and ready)
  const player = useVideoPlayer(
    streamData?.stream_url && !loadingStream && isActive ? streamData.stream_url : null, 
    (p) => {
      p.loop = false; // Disable loop - video should stop at end
    }
  );

  // Initialize safe video controls to prevent "shared object released" errors
  const { safePlay, safePause, safeReplay, safeSeek } = useSafeExpoVideoControls(player);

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

  // Reset audio tracks ready state when stream URL changes (new video loading)
  useEffect(() => {
    setAudioTracksReady(false);
  }, [streamData?.stream_url]);

  // Update player source when stream URL changes (prevents "shared object released" errors)
  useEffect(() => {
    if (!player || !streamData?.stream_url || loadingStream || !isActive) return;

    try {
      console.log("🔄 Updating player source:", {
        episodeId,
        hasStreamUrl: !!streamData?.stream_url,
        isActive,
        loadingStream,
        newSource: streamData.stream_url
      });
      
      // Pause before changing source to prevent audio-only states
      if (player.playing) {
        safePause();
      }
      
      // Use replace() to update video source without recreating player
      player.replace(streamData.stream_url);
      
    } catch (error) {
      console.error("Failed to update player source:", error);
    }
  }, [player, streamData?.stream_url, episodeId, isActive, loadingStream, safePause]);

  // Non-blocking MyList status management with smart caching
  useEffect(() => {
    if (!episodeId) return;

    const statusManager = MyListStatusManager.getInstance();
    let cancelled = false;

    const { immediate, update } = statusManager.getStatus(
      episodeId.toString(),
      (id) => getMyListEpisodeStatus(parseInt(id)),
    );

    // Use immediate cached value if available
    if (immediate !== null) {
      setIsInList(immediate);
    }

    // Update with fresh data in background
    update
      .then((isInList) => {
        if (!cancelled) {
          setIsInList(isInList);
        }
      })
      .catch((error) => {
        console.error("Background MyList status update failed:", error);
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
      backAction,
    );

    return () => backHandler.remove();
  }, []);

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
        false,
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

  // Fetch episode metadata with audio track mappings on episode change
  useEffect(() => {
    if (!episodeId || !isActive) {
      return;
    }

    let cancelled = false;

    const fetchMetadata = async () => {
      try {
        const response = await getEpisodeMetadata(episodeId);

        if (cancelled) return;

        const metadata = response.data;

        // Build mapping: language_code -> cloudflare_track_id
        const mapping = new Map<string, string>();

        if (metadata?.audio_tracks && Array.isArray(metadata.audio_tracks)) {
          metadata.audio_tracks.forEach((track: any) => {
            if (track.language_code && track.cloudflare_track_id) {
              const langCode = track.language_code.toLowerCase();
              const trackId = track.cloudflare_track_id.toLowerCase();
              mapping.set(langCode, trackId);
            }
          });
        }

        setAudioTrackMapping(mapping);
      } catch (error: any) {
        console.error("Failed to fetch episode metadata:", error);

        // Set empty mapping so we know fetch completed (even with error)
        setAudioTrackMapping(new Map());
      }
    };

    fetchMetadata();

    return () => {
      cancelled = true;
    };
  }, [episodeId, isActive]);

  // Fetches and caches video stream data for active episodes
  useEffect(() => {
    if (!isActive) return; // Only fetch for the active episode
    if (!episodePlayback) return;

    // Use cached stream data if available
    if (cachedStream) {
      setStreamData(cachedStream);
      return;
    }

    const canAccess = episodePlayback?.has_access === true;

    if (!canAccess) {
      setStreamData(episodePlayback?.stream_data ?? null);
      return;
    }

    // Cache existing stream URL if available
    if (episodePlayback?.stream_data?.stream_url) {
      setStreamData(episodePlayback.stream_data);
      onCacheStream?.(episodeId, episodePlayback.stream_data);
      return;
    }

    // Fetch stream data with automatic expiration handling
    let cancelled = false;
    const fetchStreamUrl = async () => {
      setLoadingStream(true);

      try {
        const result = await executeWithRetry(
          async () => {
            let streamData;

            // Use expiration-aware stream data fetching if available
            if (getValidStreamData) {
              streamData = await getValidStreamData(episodeId);
            } else {
              // Fallback to direct API call for backward compatibility
              const response = await getVideoStream({
                episode_id: episodePlayback.episode_id ?? episodeId,
              });
              streamData = response.data.stream_data;
            }

            if (!cancelled && streamData) {
              setStreamData(streamData);
              onCacheStream?.(episodeId, streamData); // Cache after success
            }

            return streamData;
          },
          "VideoScreen.fetchStreamUrl",
          3, // max retries
        );

        // If result is null, executeWithRetry already handled the error
        if (result === null && !cancelled) {
          setStreamData(null);
        }
      } catch (err) {
        console.error(`Failed to fetch stream for episode ${episodeId}:`, err);
        if (!cancelled) setStreamData(null);
      } finally {
        if (!cancelled) setLoadingStream(false);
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
    onCacheStream,
    getValidStreamData,
  ]);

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
    if (pendingAudioTrackRestore && player.availableAudioTracks?.length > 0) {
      const matchingTrack = player.availableAudioTracks.find(
        (track) =>
          track.language === pendingAudioTrackRestore.language ||
          track.label === pendingAudioTrackRestore.label,
      );
      if (matchingTrack) {
        player.audioTrack = matchingTrack;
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

  // Detect when audio tracks become available (after video loads)
  useEffect(() => {
    if (!player) return;

    const checkAudioTracks = () => {
      try {
        // Validate player is still in usable state before accessing properties
        if (!player || typeof player.play !== "function") {
          return;
        }

        // Test if player is released by attempting to access a property
        const _ = player.playing;

        // Now safe to check audio tracks
        if (
          player.availableAudioTracks &&
          player.availableAudioTracks.length > 0
        ) {
          setAudioTracksReady(true);
        }
      } catch (error) {
        // Player is released or in invalid state - silently skip check
        // This can happen during logout/login or quality changes
        if (__DEV__) {
          console.log("Audio tracks check skipped - player unavailable");
        }
      }
    };

    // Check immediately
    checkAudioTracks();

    // Also check periodically until tracks are available (video might still be loading)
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
    }, 500);

    return () => clearInterval(interval);
  }, [player, audioTracksReady]);

  // Configure audio track when language selection changes (expo-video audio track API)
  useEffect(() => {
    if (
      !player ||
      !selectedLanguage ||
      !player.availableAudioTracks?.length ||
      !audioTracksReady
    ) {
      return;
    }

    // CRITICAL: Wait for mapping to be populated (Android timing fix)
    if (audioTrackMapping.size === 0) {
      return;
    }

    try {
      // Validate player is still in usable state before track matching
      if (typeof player.play !== "function") {
        return;
      }

      // Test if player is released by attempting to access a property
      const _ = player.playing;

      // Normalize to lowercase for case-insensitive comparison
      const normalizedLang = selectedLanguage.toLowerCase();

      let targetTrack = null;
      let matchMethod = "none";

      // **Primary Method: Match by Cloudflare track ID (platform-independent)**
      const expectedTrackId = audioTrackMapping.get(normalizedLang);

      if (expectedTrackId) {
        // Try multiple matching strategies for the Cloudflare track ID

        // Strategy 1: Exact match on language field
        targetTrack = player.availableAudioTracks.find((track) => {
          const trackLanguage = track.language?.toLowerCase() || "";
          return trackLanguage === expectedTrackId;
        });

        if (targetTrack) {
          matchMethod = "exact_language_match";
        }

        // Strategy 2: Exact match on label field
        if (!targetTrack) {
          targetTrack = player.availableAudioTracks.find((track) => {
            const trackLabel = track.label?.toLowerCase() || "";
            return trackLabel === expectedTrackId;
          });

          if (targetTrack) {
            matchMethod = "exact_label_match";
          }
        }

        // Strategy 3: Contains match (for iOS formatted labels like "ml - English (A65E2483)")
        if (!targetTrack) {
          // Extract just the ID suffix (last 8 chars) for matching
          const trackIdSuffix = expectedTrackId.slice(-8); // e.g., "a65e2483" from "en-a65e2483"

          targetTrack = player.availableAudioTracks.find((track) => {
            const trackLanguage = track.language?.toLowerCase() || "";
            const trackLabel = track.label?.toLowerCase() || "";

            return (
              trackLanguage.includes(trackIdSuffix) ||
              trackLabel.includes(trackIdSuffix) ||
              trackLanguage.includes(expectedTrackId) ||
              trackLabel.includes(expectedTrackId)
            );
          });

          if (targetTrack) {
            matchMethod = "contains_match";
          }
        }

        // Strategy 4: Android-specific - match by track index based on language order
        // On Android ExoPlayer, tracks might not expose Cloudflare IDs at all
        if (!targetTrack) {
          // Get all languages from mapping in order
          const mappingLanguages = Array.from(audioTrackMapping.keys());
          const requestedIndex = mappingLanguages.indexOf(normalizedLang);

          // Try to get track at the same index position
          if (
            requestedIndex >= 0 &&
            requestedIndex < player.availableAudioTracks.length
          ) {
            targetTrack = player.availableAudioTracks[requestedIndex];
            matchMethod = "android_index_match";
          }
        }
      }

      // **Fallback Method: Match by label prefix (iOS-style labels)**
      if (!targetTrack) {
        targetTrack = player.availableAudioTracks.find((track) => {
          const trackLabel = track.label?.toLowerCase() || "";
          const trackLanguage = track.language?.toLowerCase() || "";

          return (
            trackLabel.startsWith(normalizedLang + " ") ||
            trackLabel.startsWith(normalizedLang + "-") ||
            trackLabel === normalizedLang ||
            trackLanguage === normalizedLang
          );
        });

        if (targetTrack) {
          matchMethod = "label_prefix_fallback";
        }
      }

      if (targetTrack) {
        if (player.audioTrack !== targetTrack) {
          // Match found and different from current - switch to selected language
          try {
            // Track if video was playing before audio track switch
            const wasPlaying = player.playing;

            player.audioTrack = targetTrack;

            // Trigger slider restart after audio track change
            setAudioTrackChangeTimestamp(Date.now());

            // Platform-specific playback handling after track switch
            if (Platform.OS === "android" && wasPlaying) {
              // Android workaround: Force track switch by briefly pausing
              safePause();
              setTimeout(() => {
                safePlay();
              }, 50);
            } else if (Platform.OS === "ios" && wasPlaying) {
              // iOS: Resume playback after track switch (iOS pauses automatically on track change)
              setTimeout(() => {
                safePlay();
              }, 100);
            }
          } catch (error) {
            console.error("Failed to switch audio track:", error);
          }

          // Track analytics for language change
          AnalyticsService.logAudioTrackChange(
            episodeId.toString(),
            player.audioTrack?.language || "unknown",
            selectedLanguage,
            player.currentTime || 0,
          );
        }
      }
    } catch (error) {
      // Player is released or in invalid state during track matching
      // This can happen during logout/login, quality changes, or unmounting
      if (__DEV__) {
        console.log(
          "Audio track selection skipped - player unavailable:",
          error,
        );
      }
    }
  }, [
    player,
    selectedLanguage,
    episodeId,
    audioTracksReady,
    audioTrackMapping,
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
    console.log("Unlock Modal Check:", {
      episodeId,
      isActive,
      isLocked,
      currentEp: currentEp.name,
      locked: currentEp.locked,
      hasAccess: episodePlayback?.has_access,
    });

    if (isLocked) {
      setCurrentEpisode(currentEp);
      modalStateMachine.showModal('unlock', currentEp);
      // Refresh balance from context (uses cache if fresh)
      refreshBalance();
    } else {
      modalStateMachine.closeModal();
    }
  }, [isActive, episodeId, episodePlayback, episodes, refreshBalance]);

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

  // Controls video playback based on screen visibility
  // Manage play/pause based on active state & user intent
  useEffect(() => {
    if (!player) return;
    
    console.log("🎮 Playback control triggered:", {
      episodeId,
      isActive,
      userPaused,
      isLocked,
      hasStreamUrl: !!streamData?.stream_url,
      loadingStream,
      playerPlaying: player.playing
    });

    if (isActive) {
      if (!userPaused && !isLocked && streamData?.stream_url && !loadingStream) {
        if (!player.playing) {
          console.log("▶️ Starting playback");
          logState("PLAY_ATTEMPTED");
          safePlay();
          logStart(selectedQuality, selectedLanguage);
        }
      } else {
        if (player.playing && (userPaused || isLocked || loadingStream || !streamData?.stream_url)) {
          console.log("⏸️ Pausing playback (user paused, locked, loading, or no stream URL)");
          logState("PAUSE_CONDITION_MET");
          safePause();
          logPause(currentTime);
        }
      }
    } else {
      // Immediately pause when not active (out of focus/scroll)
      if (player.playing) {
        console.log("⏸️ Pausing playback (not active)");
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
    player,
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

    console.log("🎬 Slider update loop started", {
      isPlaying,
      audioTrackChangeTimestamp,
      playerExists: !!player,
    });

    const updateSliderPosition = () => {
      if (stopped) return;

      try {
        // Always read from current player reference to handle reinitialization
        if (player && typeof player.currentTime === "number") {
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
        console.log(
          "⏸️ Skipped slider update (player released or reinitialized)",
        );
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
        console.log("⚠️ Slider RAF stalled, using fallback update");
        try {
          if (player && typeof player.currentTime === "number") {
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
          console.log("Fallback slider update failed:", error);
        }
      }
    }, 1000);

    // Start the update loop when player is playing
    if (isPlaying) {
      updateSliderPosition();
    }

    return () => {
      console.log("🛑 Slider update loop stopped");
      stopped = true;
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
    };
  }, [player, isActive, isPlaying, audioTrackChangeTimestamp, pendingSeekValue]);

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
      
      // Transition to success modal (no delays needed)
      modalStateMachine.transitionToModal('success', currentEpisode);

      // Refresh episodes data
      onRefreshEpisodes?.();
    } catch (error) {
      console.error("Failed to unlock episode:", error);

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
    // Refresh user balance from context (force refresh to get latest)
    refreshBalance(true);
    // Transition back to unlock modal
    modalStateMachine.transitionToModal('unlock', currentEpisode);
  };

  const handleOpenEpisodesList = () => {
    setEpisodesVisible(true);
  };

  const handleEpisodesModalClose = () => {
    setEpisodesVisible(false);
  };

  const handleLanguageChange = async (newLanguage: string) => {
    if (newLanguage === selectedLanguage) return;

    const previousLanguage = selectedLanguage;
    setLanguageVisible(false);

    // Track audio track change analytics
    logAudioTrackChange(previousLanguage, newLanguage, currentTime);

    // Update user preferences context (handles SecureStore in background)
    try {
      await setUserLanguage(newLanguage);
      console.log("Language preference updated:", newLanguage);
    } catch (error) {
      console.error("Failed to save language preference:", error);
      // UI will be updated by context, so user experience is not affected
    }

    // Language changes affect UI and analytics
    // Stream URLs are universal and language selection happens at playback level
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
      // Step 1: Request new stream URL with quality parameter (background)
      const streamResponse = await getVideoStream({
        episode_id: episodeId,
        quality: newQuality,
      });

      if (!streamResponse?.data?.stream_data?.stream_url) {
        throw new Error("Invalid stream response for quality change");
      }

      const newStreamData = streamResponse.data.stream_data;

      // Step 2: Update stream data to trigger URL change (seamless background loading)

      // Set pending restoration state before updating stream data
      setPendingPositionRestore(currentPosition);
      setPendingPlaybackRestore(wasPlaying);
      setPendingAudioTrackRestore(currentAudioTrack);

      // Update stream data - this will trigger useEffect to reload video with new quality
      setStreamData(newStreamData);
      onCacheStream?.(episodeId, newStreamData);

      // Step 3: Send analytics about successful quality change
      const bandwidthHint = getBandwidthHint(newQuality);

      await sendQualityAnalytics({
        episode_id: episodeId,
        quality_chosen: newQuality,
        bandwidth_hint: bandwidthHint,
        user_agent: navigator.userAgent,
        network_type:
          (navigator as any)?.connection?.effectiveType || "unknown",
      });
    } catch (error) {
      console.error(" Quality change failed:", error);

      // Revert quality selection on failure
      setSelectedQuality(previousQuality);

      // Send analytics
      try {
        await sendQualityAnalytics({
          episode_id: episodeId,
          quality_chosen: newQuality,
          bandwidth_hint: getBandwidthHint(newQuality),
        });
      } catch (analyticsError) {
        console.warn(
          "Failed to send quality failure analytics:",
          analyticsError,
        );
      }
    }
  };

  const togglePlayback = () => {
    if (!player) return;

    const wasPlaying = player.playing;
    const currentTime = player.currentTime ?? 0;
    const duration = player.duration ?? 0;
    const hasEnded = duration > 0 && currentTime >= duration * 0.95; // Consider 95%+ as "ended"

    if (wasPlaying) {
      safePause();
      logPause(currentTime);
      setUserPaused(true);
    } else {
      if (hasEnded) {
        // Video has ended - restart from beginning
        safeReplay();
        logStart(selectedQuality, selectedLanguage); // Log as new start
      } else {
        // Video paused mid-way - resume normally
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
      Alert.alert("Share", "Failed to share episode.");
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
        {/* Temporary Hidden - Back Button */}
        {/* <View
        style={{
          position: "absolute",
          top: 48,
          left: 16,
          zIndex: 99,
        }}
        pointerEvents="box-none"
      >
        <BackButton
          onPress={() => {
            if (episodesVisible) {
              setEpisodesVisible(false);
            } else {
              navigation.goBack?.();
            }
          }}
          label={episodesVisible ? showTitle : " "}
          color="#FFFFFF"
        />
      </View> */}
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
            showEpisodeInfo={true}
            spinnerColor="#E50914"
          />
        ) : (
          // Only render player when we have both player and stream URL
          player && streamData?.stream_url && (
            <VideoPlayerWrapper
              player={player}
              isPlaying={isPlaying && !isLocked && !loadingStream} // Don't play if locked or loading
              togglePlayback={isLocked ? () => {} : togglePlayback} // Disable toggle if locked
              thumbnailUrl={displayThumbnail}
              paused={!isPlaying || isLocked || loadingStream} // Always paused if locked or loading
              duration={duration}
              episodeTitle={episodeTitle}
              showThumbnailOverlay={isLocked} // Show thumbnail overlay for locked videos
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
          onSettingsPress={() => setSettingsVisible(true)}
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
            // Get language name from global languages context
            availableLanguages.find((lang) => lang.code === selectedLanguage)
              ?.name || selectedLanguage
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
          languages={availableLanguages.map((lang) => ({
            code: lang.code,
            native: lang.native_name,
            english: lang.name,
          }))}
          selectedLanguage={selectedLanguage}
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
          genre={episodes[0]?.genre?.name}
          onRefreshEpisodes={onRefreshEpisodes}
        />

        {/* Unlock Episode Modal */}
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
        />

        {/* UnlockSuccessModal integration */}
        <UnlockSuccessModal
          {...modalStateMachine.getModalProps('success')}
          episode={modalStateMachine.modalData || currentEpisode}
          coinsSpent={currentEpisode?.coin_cost || 0}
          newBalance={userBalance ?? 0}
          onClose={handleUnlockSuccessModalClose}
        />

        {/* BuyCoinsModal integration */}
        <BuyCoinsModal
          {...modalStateMachine.getModalProps('buyCoins')}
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
            <Text style={typography.smallText}>
              EP.{currentEpisodeNumber} / EP.{episodesLength}
            </Text>
          </View>
          <Slider
            style={{ width: "100%", height: 40 }}
            minimumValue={0}
            maximumValue={duration}
            value={sliderCurrentTime}
            minimumTrackTintColor="#fff"
            maximumTrackTintColor="#999"
            thumbTintColor="#fff"
            onValueChange={(value) => {
              // Provide immediate visual feedback during dragging
              setSliderCurrentTime(value);
            }}
            onSlidingComplete={(value) => {
              if (player) {
                const oldTime = sliderCurrentTime;
                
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
