import React, { useState, useRef, useEffect } from "react";
import { View, Text, Dimensions, Share, ActivityIndicator } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";
import apiClient from "../api/apiClient";

import VideoPlayerWrapper from "../components/video/VideoPlayerWrappers";
import OverlayControls from "../components/video/OverlayControls";
import SettingsModal from "../components/video/SettingsModal";
import SpeedSelectionModal from "../components/video/SpeedSelectionModal";
import LanguageSelectionModal from "../components/video/LanguageSelectionModal";
import QualitySelectionModal from "../components/video/QualitySelectionModal";
import PlaylistIcon from "@assets/videoPlayer/episodPlayIcon.svg";
import EpisodesModal from "@components/video/EpisodesModal";
import { typography } from "theme/typography";

const { width } = Dimensions.get("window");

const LANGUAGES = [
  { code: "Ta", native: "தமிழ்", english: "Tamil" },
  { code: "Te", native: "తెలుగు", english: "Telugu" },
  { code: "Ml", native: "മലയാളം", english: "Malayalam" },
  { code: "Kn", native: "ಕನ್ನಡ", english: "Kannada" },
];

const PLAYBACK_SPEEDS = [0.5, 1.0, 1.5, 2.0];

type VideoScreenProps = {
  episodeId: number;                          // NEW: explicit id
  episodePlayback: any;
  isActive: boolean;
  episodesLength: number;
  currentEpisodeNumber: number;
  episodes: Array<any>;
  onSelectEpisode?: (episodeId: number) => void;

  //cache plumbing
  cachedStream?: any;                          // stream_data if cached
  onCacheStream?: (episodeId: number, streamData: any) => void;
};

const VideoScreen: React.FC<VideoScreenProps> = ({
  episodeId,
  episodePlayback,
  isActive,
  episodesLength,
  currentEpisodeNumber,
  episodes,
  onSelectEpisode,
  cachedStream,
  onCacheStream,
}) => {
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(18);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [languageVisible, setLanguageVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("Ta");

  const [isInList, setIsInList] = useState(false);

  // Prefer cached stream_data first; fallback to playback's stream_data
  const initialStream = cachedStream ?? episodePlayback?.stream_data ?? null;
  const [streamData, setStreamData] = useState<any>(initialStream);
  const [loadingStream, setLoadingStream] = useState(false);

  const controlTimeoutRef = useRef<any>(null);

  // Derived fields
  const thumbnailUrl = streamData?.thumbnail_url;
  const durationSeconds = streamData?.duration_seconds ?? 0;
  const episodeTitle = episodePlayback?.episode_title || "";

  // Create player from stream_url (can be empty string initially)
  const player = useVideoPlayer(streamData?.stream_url ?? "", (p) => {
    p.loop = true;
  });

  // Keep streamData in sync with cache/playback changes
  useEffect(() => {
    // If we already have cached data for this episode, use it and skip API
    if (cachedStream) {
      setStreamData(cachedStream);
      return;
    }

    // If no access, or we already have stream_data from playback, just use it and don't call API
    if (!episodePlayback) return;

    const canAccess = episodePlayback?.has_access === true;

    if (!canAccess) {
      // fallback to any provided stream_data (preview) or nothing
      setStreamData(episodePlayback?.stream_data ?? null);
      return;
    }

    // If we have a valid stream_url already (from playback), just use it and cache it
    if (episodePlayback?.stream_data?.stream_url) {
      setStreamData(episodePlayback.stream_data);
      onCacheStream?.(episodeId, episodePlayback.stream_data);
      return;
    }

    // Otherwise, call API ONCE and cache it
    let cancelled = false;
    const fetchStreamUrl = async () => {
      setLoadingStream(true);
      try {
        const response = await apiClient.post("/user_progress/video/stream/", {
          episode_id: episodePlayback.episode_id ?? episodeId,
          quality: episodePlayback?.stream_data?.quality || "hls",
          duration_seconds: episodePlayback?.stream_data?.duration_seconds || 1800,
          language_code: episodePlayback?.stream_data?.language_code || null,
          platform: "android",
        });
        if (!cancelled) {
          const sd = response.data.stream_data;
          setStreamData(sd);
          onCacheStream?.(episodeId, sd); // cache it so revisits don't re-fetch
        }
      } catch (err) {
        console.error("Error fetching stream URL:", err);
        if (!cancelled) setStreamData(null);
      } finally {
        if (!cancelled) setLoadingStream(false);
      }
    };

    fetchStreamUrl();
    return () => {
      cancelled = true;
    };
    // Re-run when episode changes or a fresh cachedStream arrives
  }, [episodeId, episodePlayback, cachedStream, onCacheStream]);

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });

  // Handle play/pause based on visibility
  useEffect(() => {
    if (isActive) {
      player?.play();
    } else {
      player?.pause();
    }
  }, [isActive]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (player) setCurrentTime(player.currentTime ?? 0);
    }, 500);
    return () => clearInterval(interval);
  }, [player]);

  useEffect(() => {
    setDuration(durationSeconds / 100);
  }, [durationSeconds]);

  useEffect(() => {
    if (player) player.playbackRate = playbackSpeed;
  }, [playbackSpeed, player]);

  const togglePlayback = () => {
    if (!player) return;
    player.playing ? player.pause() : player.play();
    if (controlTimeoutRef.current) clearTimeout(controlTimeoutRef.current);
  };

  const handleAddToList = () => setIsInList((prev) => !prev);

  const handleShare = async () => {
    try {
      await Share.share({ message: streamData?.stream_url || "" });
    } catch (error) {
      console.error("Error sharing:", error);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      {/* Video Player */}
      {loadingStream ? (
        <ActivityIndicator color="#fff" style={{ marginTop: 100 }} />
      ) : (
        player && (
          <VideoPlayerWrapper
            player={player}
            isPlaying={isPlaying}
            togglePlayback={togglePlayback}
            thumbnailUrl={thumbnailUrl}
            paused={!isPlaying}
            duration={duration}
            episodeTitle={episodeTitle}
          />
        )
      )}

      {/* Gradient Overlay */}
      <LinearGradient
        colors={["transparent", "rgba(0,0,0,0.7)"]}
        style={{ position: "absolute", bottom: 0, width: "100%", height: 200, zIndex: 5 }}
      />

      {/* Overlay Controls */}
      <OverlayControls
        onSettingsPress={() => setSettingsVisible(true)}
        onAddToList={handleAddToList}
        isInList={isInList}
        onShare={handleShare}
        onEpisodesPress={() => setEpisodesVisible(true)}
      />

      {/* Settings / Menus */}
      <SettingsModal
        visible={settingsVisible}
        onClose={() => setSettingsVisible(false)}
        onLanguagePress={() => { setSettingsVisible(false); setLanguageVisible(true); }}
        onSpeedPress={() => { setSettingsVisible(false); setSpeedVisible(true); }}
        onQualityPress={() => { setSettingsVisible(false); setQualityVisible(true); }}
        playbackSpeed={playbackSpeed}
        selectedLanguage={selectedLanguage}
        selectedQuality={""}
      />
      <SpeedSelectionModal
        visible={speedVisible}
        onClose={() => setSpeedVisible(false)}
        speeds={PLAYBACK_SPEEDS}
        selectedSpeed={playbackSpeed}
        onSelectSpeed={(speed: number) => { setPlaybackSpeed(speed); setSpeedVisible(false); }}
      />
      <LanguageSelectionModal
        visible={languageVisible}
        onClose={() => setLanguageVisible(false)}
        languages={LANGUAGES}
        selectedLanguage={selectedLanguage}
        onSelectLanguage={(lang: string) => { setSelectedLanguage(lang); setLanguageVisible(false); }}
      />
      <QualitySelectionModal
        visible={qualityVisible}
        onClose={() => setQualityVisible(false)}
        qualities={[]}
        selectedQuality={""}
        onSelectQuality={() => setQualityVisible(false)}
      />

      {/* Episodes Modal (row click uses cache-aware jump) */}
      <EpisodesModal
        visible={episodesVisible}
        onClose={() => setEpisodesVisible(false)}
        episodes={episodes}
        onEpisodePress={(ep) => {
          setEpisodesVisible(false);
          onSelectEpisode?.(ep.id);
        }}
        showTitle={episodes[0]?.show?.title}
        genre={episodes[0]?.genre?.name}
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
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 10 }}>
          <PlaylistIcon width={13} height={13} style={{ marginRight: 3, marginTop: 2 }} />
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
            if (player) player.currentTime = value;
          }}
        />
      </View>
    </View>
  );
};

export default VideoScreen;
