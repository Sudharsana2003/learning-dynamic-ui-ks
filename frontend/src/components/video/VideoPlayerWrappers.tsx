import React, { useEffect } from "react";
import {
  View,
  TouchableWithoutFeedback,
  Dimensions,
  Image,
} from "react-native";
import GlobalText from "../common/GlobalText";
import PlayIcon from "@assets/videoPlayer/Play.svg";
import { VideoView } from "expo-video";
import { typography } from "theme/typography";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const { width, height } = Dimensions.get("window");

interface VideoPlayerWrapperProps {
  player: any;
  isPlaying: boolean;
  togglePlayback: () => void;
  episodeTitle: string;
  thumbnailUrl?: string;
  showThumbnailOverlay?: boolean;
  paused?: boolean;
  duration?: number;
}

const VideoPlayerWrapper: React.FC<VideoPlayerWrapperProps> = ({
  player,
  isPlaying,
  togglePlayback,
  episodeTitle,
  thumbnailUrl,
  showThumbnailOverlay = false,
  paused = false,
}) => {
  const insets = useSafeAreaInsets();

  const safeHeight = height - insets.top - insets.bottom;

  // Validate player is in a usable state and has content before rendering
  // Note: expo-video player doesn't expose source property directly
  // We validate based on player existence and stream data availability
  const isPlayerValid = player && 
    typeof player.play === "function";

  // Debug logging for audio-only issues
  useEffect(() => {
    if (player) {
      console.log("🎬 VideoPlayerWrapper state:", {
        isPlayerValid,
        isPlaying,
        paused
      });
    }
  }, [player, isPlayerValid, isPlaying, paused]);

  return (
    <>
      {isPlayerValid && (
        <VideoView
          style={{
            width: width,
            height: safeHeight,
            backgroundColor: "black",
            alignSelf: "center",
          }}
          player={player}
          nativeControls={false}
        />
      )}

      {/* Thumbnail overlay for locked videos */}
      {showThumbnailOverlay && thumbnailUrl && (
        <>
          <Image
            source={{ uri: thumbnailUrl }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: width,
              height: safeHeight,
              zIndex: 5, // Lower than touch overlay but above video
            }}
            resizeMode="cover"
          />
          {/* Dark overlay to make content more visible */}
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: width,
              height: safeHeight,
              zIndex: 6, // Above thumbnail but below touch overlay
            }}
          />
        </>
      )}

      <TouchableWithoutFeedback onPress={togglePlayback}>
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: width,
            height: safeHeight,
            zIndex: 15,
          }}
        >
          {!isPlaying && (
            <View
              style={{
                position: "absolute",
                top: safeHeight / 2 - 32,
                left: width / 2 - 32,
              }}
            >
              <PlayIcon width={64} height={64} />
            </View>
          )}
        </View>
      </TouchableWithoutFeedback>

      {/* Progress Bar */}
      <View
        style={{
          position: "absolute",
          bottom: 130,
          left: 10,
          backgroundColor: "#5C5C5C",
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 4,
          zIndex: 21,
          marginLeft: 8,
        }}
      >
  <GlobalText style={typography.smallText}>New</GlobalText>
      </View>
      <View
        style={{
          position: "absolute",
          bottom: 100,
          left: 10,
          flexDirection: "row",
          alignItems: "center",
          zIndex: 20,
          marginLeft: 8,
        }}
      >
  <GlobalText style={typography.heading2}>{episodeTitle}</GlobalText>
      </View>
    </>
  );
};

export default VideoPlayerWrapper;
