import React, { useState, useRef, useEffect } from "react";
import { View, Text, Dimensions, Share } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import Slider from "@react-native-community/slider";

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

const EPISODES = [
  {
    id: 1,
    title: "Ep 10 - YouTube Idea Gone Wrong?",
    duration: "3:15",
    locked: false,
    thumbnail: require("@assets/videoPlayer/thumbnails/Image.jpg"),
  },
  {
    id: 2,
    title: "Ep 11 - Is Earning Really Sweet?",
    duration: "2:02",
    locked: false,
    thumbnail: require("@assets/videoPlayer/thumbnails/Image.jpg"),
  },
  {
    id: 3,
    title: "Ep 12 - Kitchen Office Hack",
    locked: true,
    coinsRequired: 14,
    thumbnail: require("@assets/videoPlayer/thumbnails/Image.jpg"),
  },
];

const PLAYBACK_SPEEDS = [0.5, 1.0, 1.5, 2.0];

const VIDEO_SOURCES: Record<string, string> = {
  "144p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "240p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "360p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "480p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "720p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  "1080p":
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  Auto: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4", // your original link
};

const VideoScreen: React.FC<{ videoUrl: string; isActive: boolean }> = ({
  videoUrl,
  isActive,
}) => {
  const [selectedQuality, setSelectedQuality] =
    useState<keyof typeof VIDEO_SOURCES>("Auto");
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [speedVisible, setSpeedVisible] = useState(false);
  const [qualityVisible, setQualityVisible] = useState(false);
  const [episodesVisible, setEpisodesVisible] = useState(false);
  const [languageVisible, setLanguageVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("Ta");

  const [isInList, setIsInList] = useState(false);

  const controlTimeoutRef = useRef<any>(null);

  const player = useVideoPlayer(videoUrl, (p) => {
    p.loop = true;
  });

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
    if (player?.duration && player.duration > 0) setDuration(player.duration);
  }, [player?.duration]);

  useEffect(() => {
    if (player) player.playbackRate = playbackSpeed;
  }, [playbackSpeed, player]);

  const togglePlayback = () => {
    if (!player) return;
    player.playing ? player.pause() : player.play();
    if (controlTimeoutRef.current) clearTimeout(controlTimeoutRef.current);
  };

  const handleAddToList = () => {
    setIsInList((prev) => !prev);
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: videoUrl });
    } catch (error) {
      console.error("Error sharing:", error);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      {/* Video Player */}
      <VideoPlayerWrapper
        player={player}
        isPlaying={isPlaying}
        togglePlayback={togglePlayback}
      />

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

      {/* Overlay Controls */}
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
        selectedLanguage={selectedLanguage}
        selectedQuality={selectedQuality}
      />

      <SpeedSelectionModal
        visible={speedVisible}
        onClose={() => setSpeedVisible(false)}
        speeds={PLAYBACK_SPEEDS}
        selectedSpeed={playbackSpeed}
        onSelectSpeed={(speed: number) => {
          setPlaybackSpeed(speed);
          setSpeedVisible(false);
        }}
      />

      <LanguageSelectionModal
        visible={languageVisible}
        onClose={() => setLanguageVisible(false)}
        languages={LANGUAGES}
        selectedLanguage={selectedLanguage}
        onSelectLanguage={(lang: string) => {
          setSelectedLanguage(lang);
          setLanguageVisible(false);
        }}
      />

      <QualitySelectionModal
        visible={qualityVisible}
        onClose={() => setQualityVisible(false)}
        qualities={Object.keys(VIDEO_SOURCES)}
        selectedQuality={selectedQuality}
        onSelectQuality={(quality: keyof typeof VIDEO_SOURCES) => {
          setSelectedQuality(quality);
          setQualityVisible(false);
        }}
      />
      <EpisodesModal
        visible={episodesVisible}
        onClose={() => setEpisodesVisible(false)}
        episodes={EPISODES}
        onEpisodePress={(ep) => {
          console.log("Play episode:", ep.title);
          setEpisodesVisible(false);
        }}
        showTitle="Home Turf Hijinks"
        category="Comedy"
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
          <PlaylistIcon width={13} height={13} style={{ marginRight: 3, marginTop: 2 }}/>
          <Text style={typography.smallText}>
            EP.1 / EP.50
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
