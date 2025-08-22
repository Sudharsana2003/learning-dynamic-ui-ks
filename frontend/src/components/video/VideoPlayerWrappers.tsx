import React from "react";
import {
  View,
  TouchableWithoutFeedback,
  Dimensions,
  Text,
  Image,
} from "react-native";
import PlayIcon from "@assets/videoPlayer/Play.svg";
import { VideoView } from "expo-video";
import { typography } from "theme/typography";

const { width, height } = Dimensions.get("window");

const VideoPlayerWrapper: React.FC<any> = ({
  player,
  isPlaying,
  togglePlayback,
  episodeTitle,
}) => (
  <>
    {player && (
      <VideoView
        style={{ width, height, backgroundColor: "black" }}
        player={player}
        allowsFullscreen={true}
        nativeControls={false}
      />
    )}
    <TouchableWithoutFeedback onPress={togglePlayback}>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          zIndex: 15,
        }}
      >
        {!isPlaying && (
          <View
            style={{
              position: "absolute",
              top: height / 2 - 32,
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
      <Text style={typography.smallText}>New</Text>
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
      <Text style={typography.heading2}>{episodeTitle}</Text>
    </View>
  </>
);

export default VideoPlayerWrapper;
