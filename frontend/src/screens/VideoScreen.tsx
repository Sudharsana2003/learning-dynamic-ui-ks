import React, { useState, useRef, useEffect } from "react";
import { View, Text, Share, ActivityIndicator, Alert } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";
import { getUserPaymentDashboard } from "../api/payment";
import { spendCoins } from "../api/coin";
import * as SecureStore from "expo-secure-store";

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
  getValidStreamData?: (
    episodeId: number,
    quality?: string,
    language_code?: string
  ) => Promise<any>;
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
  const [selectedLanguage, setSelectedLanguage] = useState("ta"); // Default fallback, will be updated from user profile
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

  // Load available video qualities on component mount
  useEffect(() => {
    const loadQualities = async () => {
      try {
        const response = await getVideoQualities();
        const qualities = response.data.qualities || [];
        setAvailableQualities(qualities.map((q: any) => q.key));

        // Set default quality if not already set
        if (!selectedQuality && response.data.default) {
          setSelectedQuality(response.data.default);
        }
      } catch (error) {
        console.error("Failed to load video qualities:", error);
        // Set fallback qualities
        setAvailableQualities(["auto", "1080p", "720p", "480p", "360p"]);
      }
    };

    loadQualities();
  }, []);

  // Load user's preferred language from SecureStore
  useEffect(() => {
    const loadUserLanguagePreference = async () => {
      try {
        const storedLanguage = await SecureStore.getItemAsync("userLanguages");
        
        if (storedLanguage) {
          console.log("Setting user's preferred language from storage:", storedLanguage);
          setSelectedLanguage(storedLanguage);
        }
      } catch (error) {
        console.error("Failed to load user language preference from storage:", error);
        // Keep the default fallback language
      }
    };

    loadUserLanguagePreference();
  }, []);

  // Manages episode status in user's saved list
  useEffect(() => {
    let cancelled = false;
    const fetchStatus = async () => {
      if (!episodeId) return;
      try {
        const res = await getMyListEpisodeStatus(episodeId);
        if (!cancelled) setIsInList(!!res.data?.in_list);
      } catch {
        if (!cancelled) setIsInList(false);
      }
    };
    fetchStatus();
    return () => {
      cancelled = true;
    };
  }, [episodeId]);

  const addToList = async () => {
    setListBusy(true);
    try {
      await addEpisodeToMyList(episodeId);
      setIsInList(true);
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
          streamData = await getValidStreamData(
            episodeId,
            selectedQuality || "auto",
            // selectedLanguage
          );
        } else {
          // Fallback to direct API call for backward compatibility
          const response = await getVideoStream({
            episode_id: episodePlayback.episode_id ?? episodeId,
            quality: selectedQuality || "auto",
            // language_code: selectedLanguage,
            platform: "android",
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

  const handleQualityChange = async (newQuality: string) => {
    if (newQuality === selectedQuality) return;

    const previousQuality = selectedQuality;
    setSelectedQuality(newQuality);
    setQualityVisible(false);
    
    // Track quality change analytics
    logQualityChange(previousQuality, newQuality, currentTime);

    // If we have access to the episode, refetch stream with new quality
    if (streamData && !isLocked) {
      setLoadingStream(true);
      
      // Start performance timer for quality change
      const performanceId = `quality_change_${episodeId}_${Date.now()}`;
      startTimer(performanceId);
      
      try {
        const response = await getVideoStream({
          episode_id: episodeId,
          quality: newQuality,
          // language_code: selectedLanguage,
          platform: "android",
        });

        const newStreamData = response.data.stream_data;
        setStreamData(newStreamData);
        onCacheStream?.(episodeId, newStreamData);

        // Update player source
        if (player && newStreamData?.stream_url) {
          player.replace(newStreamData.stream_url);
        }
        
        // Track successful quality change performance
        endTimer(performanceId, 'api_call', {
          episode_id: episodeId,
          old_quality: previousQuality,
          new_quality: newQuality,
          success: true
        });
      } catch (error) {
        console.error("Failed to change video quality:", error);
        
        // Enhanced error analytics
        logAsyncError('video_quality_change', error as Error, {
          episode_id: episodeId,
          attempted_quality: newQuality,
          previous_quality: previousQuality,
          is_locked: isLocked
        });
        
        // Track failed quality change performance
        endTimer(performanceId, 'api_call', {
          episode_id: episodeId,
          old_quality: previousQuality,
          new_quality: newQuality,
          success: false,
          error: (error as Error).message
        });
        
        // Revert quality selection on error
        setSelectedQuality(selectedQuality);
      } finally {
        setLoadingStream(false);
      }
    }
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
        onSelectLanguage={(lang: string) => {
          const previousLanguage = selectedLanguage;
          setSelectedLanguage(lang);
          setLanguageVisible(false);
          
          // Track audio track change analytics
          if (previousLanguage !== lang) {
            logAudioTrackChange(previousLanguage, lang, currentTime);
          }
        }}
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
