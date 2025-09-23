import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import Modal from "react-native-modal";

// Custom SVG icons
import AudioIcon from "@assets/videoPlayer/SettingsDrawerIcons/audio-icon.svg";
import HdVideoIcon from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-Icon.svg";
import PlaybackSpeedIcon from "@assets/videoPlayer/SettingsDrawerIcons/playback-speed-Icon.svg";
import RightArrowIcon from "@assets/videoPlayer/SettingsDrawerIcons/rightArrowIcon.svg";
import { typography } from "theme/typography";
import { getQualityLabel } from "manualData/VideoPlayer";

type Props = {
  visible: boolean;
  onClose: () => void;
  onLanguagePress: () => void;
  onSpeedPress: () => void;
  onQualityPress: () => void;
  playbackSpeed: number;
  selectedLanguage: string;
  selectedQuality: string;
};

const SettingsModal: React.FC<Props> = ({
  visible,
  onClose,
  onLanguagePress,
  onSpeedPress,
  onQualityPress,
  playbackSpeed,
  selectedLanguage,
  selectedQuality,
}) => {
  return (
    <Modal
      onSwipeComplete={onClose}
      backdropOpacity={0}
      animationInTiming={200}
      animationOutTiming={200}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      swipeDirection={["down"]}
      style={{ justifyContent: "flex-end", margin: 0 }}
      accessibilityLabel="Settings modal"
      useNativeDriver={true}
      hideModalContentWhileAnimating={false}
    >
      <View
        style={{
          backgroundColor: "#111",
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          padding: 16,
          paddingBottom: 30,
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
            backgroundColor: "#0F0F0F",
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
          accessibilityRole="button"
          accessibilityLabel={`Audio language ${selectedLanguage}`}
        >
          <AudioIcon width={22} height={22} style={{ marginRight: 12 }} />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              Audio Language:
            </Text>
            <Text
              style={[
                typography.bodyText,
                { marginLeft: 6, color: "#929596", fontWeight: "bold" },
              ]}
            >
              {selectedLanguage}
            </Text>
          </View>
          <RightArrowIcon
            width={22}
            height={22}
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>

        {/* Video Quality */}
        <TouchableOpacity
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 14,
          }}
          onPress={onQualityPress}
          accessibilityRole="button"
          accessibilityLabel={`Video quality ${selectedQuality}`}
        >
          <HdVideoIcon width={22} height={22} style={{ marginRight: 12 }} />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              Video Quality:
            </Text>
            <Text
              style={[
                typography.bodyText,
                { marginLeft: 6, color: "#929596", fontWeight: "bold" },
              ]}
            >
              {getQualityLabel(selectedQuality)}
            </Text>
          </View>
          <RightArrowIcon
            width={22}
            height={22}
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>

        {/* Playback Speed */}
        <TouchableOpacity
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingVertical: 14,
          }}
          onPress={onSpeedPress}
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${playbackSpeed.toFixed(1)}x`}
        >
          <PlaybackSpeedIcon
            width={22}
            height={22}
            style={{ marginRight: 12 }}
          />
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={[typography.bodyText, { color: "#929596" }]}>
              Playback Speed:
            </Text>
            <Text
              style={[
                typography.bodyText,
                { marginLeft: 6, color: "#929596", fontWeight: "bold" },
              ]}
            >
              {playbackSpeed.toFixed(1)}x
            </Text>
          </View>
          <RightArrowIcon
            width={20}
            height={20}
            style={{ marginLeft: "auto" }}
          />
        </TouchableOpacity>
      </View>
    </Modal>
  );
};

export default SettingsModal;
