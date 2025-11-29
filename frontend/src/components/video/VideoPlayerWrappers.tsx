import React, { useEffect } from "react";
import { useState, useRef } from "react";
import {
  View,
  TouchableWithoutFeedback,
  Dimensions,
  Image,
  ActivityIndicator,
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
  suppressPlayButton?: boolean;
  showLoader?: boolean;
  forceShowPlay?: boolean;
}

const VideoPlayerWrapper: React.FC<VideoPlayerWrapperProps> = ({
  player,
  isPlaying,
  togglePlayback,
  episodeTitle,
  thumbnailUrl,
  showThumbnailOverlay = false,
  paused = false,
  suppressPlayButton = false,
  showLoader = false,
  forceShowPlay = false,
}) => {
  const insets = useSafeAreaInsets();

  // Debounced play icon: only show the play icon if pause persists
  const [showPlayDebounced, setShowPlayDebounced] = useState(false);
  const playDebounceRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    // If loader or suppression or thumbnail overlay is active, never show play
    if (showLoader || suppressPlayButton || showThumbnailOverlay) {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
      setShowPlayDebounced(false);
      return;
    }

    // If playing, hide immediately
    if (isPlaying) {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
      setShowPlayDebounced(false);
      return;
    }

    // If paused, set a debounce before showing play icon
    if (!isPlaying) {
      if (playDebounceRef.current) clearTimeout(playDebounceRef.current);
      // If caller explicitly requests immediate play icon (user pause), skip debounce
      if (forceShowPlay) {
        setShowPlayDebounced(true);
      } else {
        playDebounceRef.current = setTimeout(() => {
          setShowPlayDebounced(true);
          playDebounceRef.current = null;
        }, 600); // 600ms threshold
      }
    }

    return () => {
      if (playDebounceRef.current) {
        clearTimeout(playDebounceRef.current);
        playDebounceRef.current = null;
      }
    };
  }, [isPlaying, showLoader, suppressPlayButton, showThumbnailOverlay]);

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

      <TouchableWithoutFeedback onPress={suppressPlayButton ? undefined : togglePlayback}>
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
          {/* Show loader overlay during quality changes or explicit loader requests */}
          {showLoader ? (
            <View
              style={{
                position: "absolute",
                top: safeHeight / 2 - 16,
                left: width / 2 - 16,
              }}
            >
              <ActivityIndicator size="large" color="#fff" />
            </View>
          ) : (
            showPlayDebounced && !suppressPlayButton && !showThumbnailOverlay && (
              <View
                style={{
                  position: "absolute",
                  top: safeHeight / 2 - 32,
                  left: width / 2 - 32,
                }}
              >
                <PlayIcon width={64} height={64} />
              </View>
            )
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
