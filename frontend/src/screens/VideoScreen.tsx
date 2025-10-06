import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  View,
  Text,
  Share,
  ActivityIndicator,
  Alert,
  BackHandler,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";
import { spendCoins } from "../api/coin";
import { MyListStatusManager } from "../utils/myListStatusManager";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { useUserBalance } from "../contexts/UserBalanceContext";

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
import {
  LANGUAGES,
  PLAYBACK_SPEEDS,
  DEFAULT_QUALITY,
} from "manualData/VideoPlayer";
import { useVideoAnalytics, useCommerceAnalytics } from "../hooks/useAnalytics";
import AnalyticsService from "../services/AnalyticsService";
import { useErrorBoundary } from "../hooks/useErrorBoundary";
import { usePerformanceAnalytics } from "../hooks/usePerformanceAnalytics";
import {
  getBandwidthHint,
  validateQuality,
  QUALITY_BANDWIDTH_MAP,
} from "../utils/qualityBandwidthUtils";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";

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
  const { logEpisodeUnlock, logPurchaseStart, logPurchaseComplete } =
    useCommerceAnalytics();

  // Initialize error and performance analytics
  const { logCriticalError, logNetworkError, logAsyncError } =
    useErrorBoundary();
  const { startTimer, endTimer, trackScreenLoadTime } =
    usePerformanceAnalytics();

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

  const navigation = useNavigation<any>();
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [sliderCurrentTime, setSliderCurrentTime] = useState(0);
  const [duration, setDuration] = useState(18);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [languageVisible, setLanguageVisible] = useState(false);
  // selectedLanguage now comes from context - see useUserPreferences below
  const [selectedQuality, setSelectedQuality] = useState(DEFAULT_QUALITY);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [availableLanguages, setAvailableLanguages] = useState<
    { code: string; name: string }[]
  >([]);
  const [loadingMetadata, setLoadingMetadata] = useState(false);
  const showTitle = episodes?.[0]?.show?.title || "";

  // --- Unlock Episode Modal state ---
  const [unlockModalVisible, setUnlockModalVisible] = useState(false);
  const [unlockSuccessModalVisible, setUnlockSuccessModalVisible] =
    useState(false);
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);

  // Get user balance from context (replaces manual state management)
  const {
    balance: userBalance,
    refreshBalance,
    spendCoins: deductCoins,
  } = useUserBalance();
  const [showBuyCoinsModal, setShowBuyCoinsModal] = useState(false);

  // --- My List state (server-backed) ---
  const [isInList, setIsInList] = useState(false);
  const [listBusy, setListBusy] = useState(false);

  const [streamData, setStreamData] = useState<any>(
    cachedStream ?? episodePlayback?.stream_data ?? null,
  );
  const [loadingStream, setLoadingStream] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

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

  // Initialize video player with stream URL
  const player = useVideoPlayer(streamData?.stream_url ?? "", (p) => {
    p.loop = false; // Disable loop - video should stop at end
  });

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
    const hasOpenModal =
      settingsVisible ||
      speedVisible ||
      languageVisible ||
      qualityVisible ||
      episodesVisible ||
      unlockModalVisible ||
      unlockSuccessModalVisible ||
      showBuyCoinsModal;
    onModalStateChange?.(hasOpenModal);
  }, [
    settingsVisible,
    speedVisible,
    languageVisible,
    qualityVisible,
    episodesVisible,
    unlockModalVisible,
    unlockSuccessModalVisible,
    showBuyCoinsModal,
    onModalStateChange,
  ]);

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

  // Fetch episode metadata to get available audio tracks from backend
  useEffect(() => {
    if (!episodeId || !isActive) return;
    if (availableLanguages.length > 0) return; // Already loaded
    if (loadingMetadata) return; // Already loading

    const fetchMetadata = async () => {
      setLoadingMetadata(true);
      try {
        const response = await getEpisodeMetadata(episodeId);
        const metadata = response.data;

        // Extract audio tracks from backend metadata
        if (metadata?.audio_tracks && Array.isArray(metadata.audio_tracks)) {
          const tracks = metadata.audio_tracks
            .filter(
              (track: any) =>
                track.is_ready && track.processing_status === "ready",
            )
            .map((track: any) => ({
              code: track.language_code,
              name: track.track_label || track.language_name,
            }));

          if (tracks.length > 0) {
            console.log(
              "[VideoScreen] Loaded audio tracks from backend:",
              tracks,
            );
            setAvailableLanguages(tracks);
          } else {
            // Fallback to hardcoded languages if no ready tracks
            console.log(
              "[VideoScreen] No ready tracks, using fallback languages",
            );
            setAvailableLanguages(
              LANGUAGES.map((lang) => ({
                code: lang.code,
                name: lang.english,
              })),
            );
          }
        } else {
          // Fallback to hardcoded languages if metadata doesn't have tracks
          console.log(
            "[VideoScreen] No audio_tracks in metadata, using fallback",
          );
          setAvailableLanguages(
            LANGUAGES.map((lang) => ({ code: lang.code, name: lang.english })),
          );
        }
      } catch (error) {
        console.error("[VideoScreen] Failed to fetch episode metadata:", error);
        // Fallback to hardcoded languages on error
        setAvailableLanguages(
          LANGUAGES.map((lang) => ({ code: lang.code, name: lang.english })),
        );
      } finally {
        setLoadingMetadata(false);
      }
    };

    fetchMetadata();
  }, [episodeId, isActive, availableLanguages.length, loadingMetadata]);

  // Initialize available qualities from frontend quality mapping
  useEffect(() => {
    const qualities = Object.keys(QUALITY_BANDWIDTH_MAP);
    setAvailableQualities(qualities);
  }, []);

  // Configure audio track when language selection changes (expo-video audio track API)
  useEffect(() => {
    if (!player || !selectedLanguage || !player.availableAudioTracks?.length)
      return;

    // Normalize to lowercase for case-insensitive comparison
    const normalizedLang = selectedLanguage.toLowerCase();

    console.log("[VideoScreen] Audio track selection attempt:", {
      selectedLanguage: normalizedLang,
      currentTrack: player.audioTrack?.language,
      currentLabel: player.audioTrack?.label,
      availableTracks: player.availableAudioTracks.map((t) => ({
        language: t.language,
        label: t.label,
      })),
    });

    // Find track by matching label (which contains our language code)
    // Cloudflare generates random language IDs, so we match on label instead
    const targetTrack = player.availableAudioTracks.find((track) => {
      const trackLabel = track.label?.toLowerCase() || "";
      const trackLanguage = track.language?.toLowerCase() || "";

      // Match if label starts with our language code (e.g., "ml" matches "ml - മലയാളം")
      // OR if language field exactly matches (fallback for simple cases)
      return (
        trackLabel.startsWith(normalizedLang + " ") ||
        trackLabel.startsWith(normalizedLang + "-") ||
        trackLabel === normalizedLang ||
        trackLanguage === normalizedLang
      );
    });

    if (targetTrack) {
      if (player.audioTrack !== targetTrack) {
        // Match found and different from current - switch to selected language
        console.log("[VideoScreen] Switching audio track:", {
          from: {
            language: player.audioTrack?.language,
            label: player.audioTrack?.label,
          },
          to: { language: targetTrack.language, label: targetTrack.label },
        });

        player.audioTrack = targetTrack;

        // Track analytics for language change
        AnalyticsService.logAudioTrackChange(
          episodeId.toString(),
          player.audioTrack?.language || "unknown",
          selectedLanguage,
          player.currentTime || 0,
        );
      } else {
        // Already on the requested track
        console.log("[VideoScreen] Already using requested audio track:", {
          language: targetTrack.language,
          label: targetTrack.label,
        });
      }
    } else {
      // No matching track found - player continues with current/default
      console.log(
        "[VideoScreen] Language not available, using player default:",
        {
          requestedLanguage: normalizedLang,
          currentTrack: {
            language: player.audioTrack?.language,
            label: player.audioTrack?.label,
          },
          availableLabels: player.availableAudioTracks.map((t) => t.label),
        },
      );
    }
  }, [player, selectedLanguage, episodeId]);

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
      setUnlockModalVisible(true);
      // Refresh balance from context (uses cache if fresh)
      refreshBalance();
    } else {
      setUnlockModalVisible(false);
    }
  }, [isActive, episodeId, episodePlayback, episodes, refreshBalance]);

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });

  // Controls video playback based on screen visibility
  // Manage play/pause based on active state & user intent
  useEffect(() => {
    if (!player) return;
    if (isActive) {
      if (!userPaused && !isLocked && streamData?.stream_url) {
        if (!player.playing) {
          player.play();
          logStart(selectedQuality, selectedLanguage);
        }
      } else {
        if (player.playing && (userPaused || isLocked)) {
          player.pause();
          logPause(currentTime);
        }
      }
    } else {
      if (player.playing) {
        player.pause();
        logPause(currentTime);
      }
    }
  }, [
    isActive,
    userPaused,
    isLocked,
    streamData?.stream_url,
    player,
    logStart,
    logPause,
    selectedQuality,
    selectedLanguage,
    currentTime,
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
  useEffect(() => {
    if (!isActive || !player) return;

    let animationFrame: number;

    const updateSliderPosition = () => {
      if (player) {
        const newTime = player.currentTime ?? 0;
        setSliderCurrentTime(newTime);
      }

      if (player.playing) {
        animationFrame = requestAnimationFrame(updateSliderPosition);
      }
    };

    updateSliderPosition();

    return () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, [player, player?.playing, isActive]);

  // Calculates video duration for UI slider
  useEffect(() => {
    setDuration(durationSeconds);
  }, [durationSeconds]);

  // Applies playback speed changes to the video player instance
  useEffect(() => {
    if (player) player.playbackRate = playbackSpeed;
  }, [playbackSpeed, player]);

  // Reset userPaused when episode changes & becomes active (optional design choice)
  useEffect(() => {
    if (isActive) setUserPaused(false);
  }, [episodeId, isActive]);

  // Handles episode unlock with coin payment
  const handleUnlock = async () => {
    if (!currentEpisode) return;

    const coinCost = currentEpisode.coin_cost || 0;

    try {
      // Optimistically deduct coins from balance (instant UI feedback)
      deductCoins(coinCost);

      await spendCoins(currentEpisode.id, coinCost);
      setUnlockModalVisible(false);

      // Small delay to ensure smooth transition and avoid modal overlap
      setTimeout(() => {
        setUnlockSuccessModalVisible(true);
      }, 100);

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
    setUnlockModalVisible(false);
  };

  const handleUnlockSuccessModalClose = () => {
    setUnlockSuccessModalVisible(false);
  };

  // Handle after successful coin purchase
  const handlePurchaseSuccess = () => {
    // Refresh user balance from context (force refresh to get latest)
    refreshBalance(true);
    setShowBuyCoinsModal(false);
    setUnlockModalVisible(true); // Return to unlock modal
  };

  const handleOpenEpisodesList = () => {
    setEpisodesVisible(true);
  };

  const handleEpisodesModalClose = () => {
    setEpisodesVisible(false);
    // Don't automatically show unlock modal again - let the useEffect handle it
    // This prevents conflicts when user navigates to different episodes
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
    setSelectedQuality(newQuality);
    setQualityVisible(false);

    // Track quality change analytics
    logQualityChange(previousQuality, newQuality, currentTime);

    // Send analytics to backend about quality choice and bandwidth
    const bandwidthHint = getBandwidthHint(newQuality);
    try {
      await sendQualityAnalytics({
        episode_id: episodeId,
        quality_chosen: newQuality,
        bandwidth_hint: bandwidthHint,
        user_agent: navigator.userAgent,
        network_type:
          (navigator as any)?.connection?.effectiveType || "unknown",
      });
    } catch (error) {
      console.warn("Failed to send quality analytics:", error);
    }

    // For adaptive streaming, frontend can update video player bandwidth hint
    // This is a UI preference only - actual quality adaptation happens client-side
  };

  const togglePlayback = () => {
    if (!player) return;

    const wasPlaying = player.playing;

    if (wasPlaying) {
      player.pause();
      logPause(currentTime);
      setUserPaused(true);
    } else {
      player.play();
      logResume(currentTime);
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
          player && (
            <VideoPlayerWrapper
              player={player}
              isPlaying={isPlaying && !isLocked} // Don't play if locked
              togglePlayback={isLocked ? () => {} : togglePlayback} // Disable toggle if locked
              thumbnailUrl={displayThumbnail}
              paused={!isPlaying || isLocked} // Always paused if locked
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
            // Try to find language name from metadata first, fallback to LANGUAGES constant
            availableLanguages.find((lang) => lang.code === selectedLanguage)
              ?.name ||
            LANGUAGES.find((l) => l.code === selectedLanguage)?.english ||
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
          languages={useMemo(() => {
            // Use backend audio track data if available, otherwise fallback to LANGUAGES
            if (availableLanguages.length > 0) {
              console.log(
                "[VideoScreen] Using backend audio tracks:",
                availableLanguages,
              );
              return availableLanguages.map((lang) => ({
                code: lang.code,
                native: lang.name,
                english: lang.name,
              }));
            }
            console.log("[VideoScreen] Using fallback LANGUAGES constant");
            return LANGUAGES;
          }, [availableLanguages])}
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
          visible={unlockModalVisible}
          episode={currentEpisode}
          userBalance={userBalance ?? 0}
          onClose={handleUnlockModalClose}
          onBuyCoins={() => {
            setUnlockModalVisible(false);
            setShowBuyCoinsModal(true);
          }}
          onUnlock={handleUnlock}
          onOpenEpisodesList={handleOpenEpisodesList}
        />

        {/* UnlockSuccessModal integration */}
        <UnlockSuccessModal
          visible={unlockSuccessModalVisible}
          episode={currentEpisode}
          coinsSpent={currentEpisode?.coin_cost || 0}
          newBalance={userBalance ?? 0}
          onClose={handleUnlockSuccessModalClose}
        />

        {/* BuyCoinsModal integration */}
        <BuyCoinsModal
          visible={showBuyCoinsModal}
          onClose={() => setShowBuyCoinsModal(false)}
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
            onSlidingComplete={(value) => {
              if (player) {
                const oldTime = sliderCurrentTime;
                player.currentTime = value;
                setSliderCurrentTime(value);
                logSeek(oldTime, value);
              }
            }}
          />
        </View>
      </View>
    </ErrorBoundary>
  );
};

export default VideoScreen;
