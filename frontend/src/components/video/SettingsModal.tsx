import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
} from "react-native";

// Custom SVG icons
import AudioIcon from "@assets/videoPlayer/SettingsDrawerIcons/audio-icon.svg";
import HdVideoIcon from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-Icon.svg";
import PlaybackSpeedIcon from "@assets/videoPlayer/SettingsDrawerIcons/playback-speed-Icon.svg";
import RightArrowIcon from "@assets/videoPlayer/SettingsDrawerIcons/right-arrow-icon.svg";
import { typography } from "theme/typography";

const SettingsModal: React.FC<any> = ({
  visible,
  onClose,
  onLanguagePress,
  onSpeedPress,
  onQualityPress,
  playbackSpeed,
  selectedLanguage,
  selectedQuality,
}) => (
  <Modal visible={visible} animationType="slide" transparent={true}>
    <TouchableWithoutFeedback onPress={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} />
    </TouchableWithoutFeedback>
    <View
      style={{
        backgroundColor: "#111",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 16,
        paddingBottom: 30,
        position: "absolute",
        bottom: 0,
        width: "100%",
      }}
    >
      {/* Drag handle */}
      <View
        style={{
          alignSelf: "center",
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: "#444",
          marginBottom: 10,
        }}
      />
      {/* Header */}
      <Text style={typography.heading2}>Settings</Text>

      {/* Audio Language */}
      <TouchableOpacity
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 14,
        }}
        onPress={onLanguagePress}
      >
        <AudioIcon width={22} height={22} style={{ marginRight: 12 }} />

        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={[typography.smallText, { color: "#929596" }]}>
            Audio Language:
          </Text>
          <Text
            style={[
              typography.smallText,
              { marginLeft: 6, color: "#929596", fontWeight: "bold" },
            ]}
          >
            {selectedLanguage}
          </Text>
        </View>

        <RightArrowIcon width={22} height={22} style={{ marginLeft: "auto" }} />
      </TouchableOpacity>

      {/* Video Quality */}
      <TouchableOpacity
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 14,
        }}
        onPress={onQualityPress}
      >
        <HdVideoIcon width={22} height={22} style={{ marginRight: 12 }} />

        {/* Label + Value in same group */}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={[typography.smallText, { color: "#929596" }]}>
            Video Quality:
          </Text>
          <Text
            style={[
              typography.smallText,
              { marginLeft: 6, color: "#929596", fontWeight: "bold" },
            ]}
          >
            {selectedQuality}
          </Text>
        </View>

        <RightArrowIcon width={22} height={22} style={{ marginLeft: "auto" }} />
      </TouchableOpacity>

      {/* Playback Speed */}
      <TouchableOpacity
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 14,
        }}
        onPress={onSpeedPress}
      >
        <PlaybackSpeedIcon width={22} height={22} style={{ marginRight: 12 }} />

        {/* Label + Value grouped together */}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={[typography.smallText, { color: "#929596" }]}>
            Playback Speed: 
          </Text>
          <Text
            style={[
              typography.smallText,
              { marginLeft: 6, color: "#929596", fontWeight: "bold" },
            ]}
          >
            {playbackSpeed.toFixed(1)}x
          </Text>
        </View>

        {/* Arrow on far right */}
        <RightArrowIcon width={22} height={22} style={{ marginLeft: "auto" }} />
      </TouchableOpacity>
    </View>
  </Modal>
);

export default SettingsModal;
