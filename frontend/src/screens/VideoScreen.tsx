import React, { useState, useRef, useEffect } from "react";
import { View, Text, Share, ActivityIndicator, Alert } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";
import { getUserPaymentDashboard } from "../api/payment";
import { spendCoins } from "../api/coin";
import { getCachedVideoQualities } from "../utils/videoQualityCache";
import { MyListStatusManager } from "../utils/myListStatusManager";
import { useUserPreferences } from "../contexts/UserPreferencesContext";

import VideoPlayerWrapper from "../components/video/VideoPlayerWrappers";
import OverlayControls from "../components/video/OverlayControls";
import SettingsModal from "../components/video/SettingsModal";
import SpeedSelectionModal from "../components/video/SpeedSelectionModal";
import LanguageSelectionModal from "../components/video/LanguageSelectionModal";
import QualitySelectionModal from "../components/video/QualitySelectionModal";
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
  getVideoQualities,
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
    logProgress
  } = useVideoAnalytics(String(episodeId));
  const { logEpisodeUnlock, logPurchaseStart, logPurchaseComplete } = useCommerceAnalytics();
  
  // Initialize error and performance analytics
  const { logCriticalError, logNetworkError, logAsyncError } = useErrorBoundary();
  const { startTimer, endTimer, trackScreenLoadTime } = usePerformanceAnalytics();
  
  // Track screen load performance
  useEffect(() => {
    trackScreenLoadTime('VideoScreen');
  }, [trackScreenLoadTime]);
  
  const navigation = useNavigation<any>();
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(18);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [languageVisible, setLanguageVisible] = useState(false);
  // selectedLanguage now comes from context - see useUserPreferences below
  const [selectedQuality, setSelectedQuality] = useState(DEFAULT_QUALITY);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const showTitle = episodes?.[0]?.show?.title || "";

  // --- Unlock Episode Modal state ---
  const [unlockModalVisible, setUnlockModalVisible] = useState(false);
  const [unlockSuccessModalVisible, setUnlockSuccessModalVisible] =
    useState(false);
  const [userBalance, setUserBalance] = useState(0);
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);
  const [showBuyCoinsModal, setShowBuyCoinsModal] = useState(false);

  // --- My List state (server-backed) ---
  const [isInList, setIsInList] = useState(false);
  const [listBusy, setListBusy] = useState(false);

  const [streamData, setStreamData] = useState<any>(
    cachedStream ?? episodePlayback?.stream_data ?? null
  );
  const [loadingStream, setLoadingStream] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

  const controlTimeoutRef = useRef<any>(null);

  // Derived fields
  const thumbnailUrl = streamData?.thumbnail_url;
  const durationSeconds = streamData?.duration_seconds ?? 0;
  const episodeTitle = episodePlayback?.episode_title || "";

  // Check if current episode is locked
  const currentEp = episodes.find((ep) => ep.id === episodeId);
  const isLocked = currentEp?.locked === true;

  // Display thumbnail for locked episodes, otherwise use video thumbnail
  const showThumbnail = currentEp?.show?.thumbnail;
  const displayThumbnail = isLocked ? showThumbnail : thumbnailUrl;

  // Initialize video player with stream URL
  const player = useVideoPlayer(streamData?.stream_url ?? "", (p) => {
    p.loop = true;
  });

  // Get user preferences from context (replaces SecureStore access)
  const { selectedLanguage, setSelectedLanguage: setUserLanguage, isLoading: preferencesLoading } = useUserPreferences();
  
  // Load available video qualities with daily caching
  useEffect(() => {
    const loadQualities = async () => {
      try {
        const { qualities, defaultQuality } = await getCachedVideoQualities();
        setAvailableQualities(qualities);

        // Set default quality if not already set
        if (!selectedQuality) {
          setSelectedQuality(defaultQuality);
        }
      } catch (error) {
        console.error("Failed to load video qualities:", error);
        // Fallback qualities are handled by getCachedVideoQualities
      }
    };

    loadQualities();
  }, [selectedQuality]);

  // Initialize selectedLanguage state from context when loaded
  useEffect(() => {
    if (!preferencesLoading && selectedLanguage) {
      console.log('[VideoScreen] User language loaded from context:', selectedLanguage);
    }
  }, [preferencesLoading, selectedLanguage]);

  // Non-blocking MyList status management with smart caching
  useEffect(() => {
    if (!episodeId) return;

    const statusManager = MyListStatusManager.getInstance();
    let cancelled = false;

    const { immediate, update } = statusManager.getStatus(
      episodeId.toString(),
      (id) => getMyListEpisodeStatus(parseInt(id))
    );

    // Use immediate cached value if available
    if (immediate !== null) {
      setIsInList(immediate);
    }

    // Update with fresh data in background
    update.then(isInList => {
      if (!cancelled) {
        setIsInList(isInList);
      }
    }).catch(error => {
      console.error('Background MyList status update failed:', error);
      if (!cancelled) {
        setIsInList(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [episodeId]);

  const addToList = async () => {
    setListBusy(true);
    try {
      await addEpisodeToMyList(episodeId);
      setIsInList(true);
      // Update cache for instant feedback on subsequent loads
      MyListStatusManager.getInstance().updateCache(episodeId.toString(), true);
    } catch (e) {
      Alert.alert("My List", "Failed to add episode.");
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
      MyListStatusManager.getInstance().updateCache(episodeId.toString(), false);
    } catch {
      Alert.alert("My List", "Failed to remove episode.");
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
    selectedLanguage,
  ]);

  // Configure audio track when language selection changes (expo-video audio track API)
  useEffect(() => {
    if (player && selectedLanguage && player.availableAudioTracks?.length > 0) {
      console.log('[VideoScreen] Configuring audio track for language:', selectedLanguage);
      console.log('[VideoScreen] Available audio tracks:', player.availableAudioTracks);
      
      // Find matching audio track by language code
      const targetTrack = player.availableAudioTracks.find(
        track => track.language === selectedLanguage
      );
      
      if (targetTrack && player.audioTrack !== targetTrack) {
        console.log('[VideoScreen] Switching to audio track:', targetTrack);
        player.audioTrack = targetTrack;
        
        // Track language change in analytics
        AnalyticsService.logAudioTrackChange(
          episodeId.toString(),
          player.audioTrack?.language || 'unknown',
          selectedLanguage,
          player.currentTime || 0
        );
      } else if (!targetTrack) {
        console.warn(`[VideoScreen] Audio track for language ${selectedLanguage} not found`);
        // Fallback to first available track if selected language is not available
        if (player.availableAudioTracks.length > 0 && !player.audioTrack) {
          player.audioTrack = player.availableAudioTracks[0];
          console.log('[VideoScreen] Fallback to first available audio track:', player.audioTrack);
        }
      }
    }
  }, [player, selectedLanguage, player?.availableAudioTracks, player?.audioTrack, episodeId]);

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

    const fetchUserBalance = async () => {
      try {
        const res = await getUserPaymentDashboard();
        setUserBalance(res.data.current_coins || 0);
      } catch {
        setUserBalance(0);
      }
    };

    if (isLocked) {
      setCurrentEpisode(currentEp);
      setUnlockModalVisible(true);
      // Fetch user balance for unlock modal
      fetchUserBalance();
    } else {
      setUnlockModalVisible(false);
    }
  }, [isActive, episodeId, episodePlayback, episodes]);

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
  }, [isActive, userPaused, isLocked, streamData?.stream_url, player, logStart, logPause, selectedQuality, selectedLanguage, currentTime]);

  // Receives playback position updates from VideoProgressTracker component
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

  // Calculates video duration for UI slider
  useEffect(() => {
    setDuration(durationSeconds / 100);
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

    try {
      await spendCoins(currentEpisode.id, currentEpisode.coin_cost || 0);
      setUserBalance((prev) => prev - (currentEpisode.coin_cost || 0));
      setUnlockModalVisible(false);

      // Small delay to ensure smooth transition and avoid modal overlap
      setTimeout(() => {
        setUnlockSuccessModalVisible(true);
      }, 100);

      // Refresh episodes data
      onRefreshEpisodes?.();
    } catch (error) {
      console.error("Failed to unlock episode:", error);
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
    // Refresh user balance
    getUserPaymentDashboard().then((res) =>
      setUserBalance(res.data.current_coins || 0)
    );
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
    
    // Note: Quality selection is UI-only. Cloudflare Stream uses adaptive bitrate streaming.
    // For manual quality control, clientBandwidthHint parameter can be added to stream URLs
    // in the backend cloudflare_utils.py using VideoQualityManager.get_bandwidth_hint()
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

  return (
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
        <ActivityIndicator color="#fff" style={{ marginTop: 100 }} />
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
          setSettingsVisible(false);
          setLanguageVisible(true);
        }}
        onSpeedPress={() => {
          setSettingsVisible(false);
          setSpeedVisible(true);
        }}
        onQualityPress={() => {
          setSettingsVisible(false);
          setQualityVisible(true);
        }}
        playbackSpeed={playbackSpeed}
        selectedLanguage={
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
          
          // Track playback speed change analytics
          AnalyticsService.logEvent("video_speed_changed", {
            episode_id: episodeId,
            previous_speed: previousSpeed,
            new_speed: speed,
            timestamp: new Date().toISOString(),
            current_position: currentTime
          });
        }}
      />
      <LanguageSelectionModal
        visible={languageVisible}
        onClose={() => setLanguageVisible(false)}
        languages={LANGUAGES}
        selectedLanguage={selectedLanguage}
        onSelectLanguage={handleLanguageChange}
      />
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
        userBalance={userBalance}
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
        newBalance={userBalance}
        onClose={handleUnlockSuccessModalClose}
      />

      {/* BuyCoinsModal integration */}
      <BuyCoinsModal
        visible={showBuyCoinsModal}
        onClose={() => setShowBuyCoinsModal(false)}
        onPurchaseSuccess={handlePurchaseSuccess}
        userBalance={userBalance}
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
          value={currentTime}
          minimumTrackTintColor="#fff"
          maximumTrackTintColor="#999"
          thumbTintColor="#fff"
          onSlidingComplete={(value) => {
            if (player) {
              const oldTime = currentTime;
              player.currentTime = value;
              logSeek(oldTime, value);
            }
          }}
        />
      </View>
    </View>
  );
};

export default VideoScreen;
