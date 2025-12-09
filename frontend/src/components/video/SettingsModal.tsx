import React from "react";
import { View, TouchableOpacity } from "react-native";
import GlobalText from "../common/GlobalText";
import BottomSheet from "../common/BottomSheet";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";

// Custom SVG icons
import AudioIcon from "@assets/videoPlayer/SettingsDrawerIcons/audio-icon.svg";
import HdVideoIcon from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-Icon.svg";
import PlaybackSpeedIcon from "@assets/videoPlayer/SettingsDrawerIcons/playback-speed-Icon.svg";
import RightArrowIcon from "@assets/videoPlayer/SettingsDrawerIcons/rightArrowIcon.svg";
import { typography } from "theme/typography";
import { getQualityDisplayLabel } from "../../utils/qualityBandwidthUtils";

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
  const { t } = useTranslation();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={280}
      containerStyle={{ padding: 16, paddingBottom: 30 }}
    >

              {/* Header */}
              <GlobalText style={typography.heading2}>
                {t("settings_modal.title")}
              </GlobalText>

              {/* Audio Language */}
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 16,
                  paddingHorizontal: 4,
                  minHeight: 48,
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onLanguagePress();
                }}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "settings_modal.audio_language_accessibility",
                  { language: selectedLanguage }
                )}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <AudioIcon width={22} height={22} style={{ marginRight: 12 }} />
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <GlobalText style={[typography.bodyText, { color: "#929596" }]}>
                    {t("settings_modal.audio_language")}:
                  </GlobalText>
                  <GlobalText
                    style={[
                      typography.bodyText,
                      { marginLeft: 6, color: "#929596", fontWeight: "bold" },
                    ]}
                  >
                    {selectedLanguage}
                  </GlobalText>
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
                  paddingVertical: 16,
                  paddingHorizontal: 4,
                  minHeight: 48,
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onQualityPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "settings_modal.video_quality_accessibility",
                  { quality: getQualityDisplayLabel(selectedQuality) }
                )}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <HdVideoIcon width={22} height={22} style={{ marginRight: 12 }} />
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <GlobalText style={[typography.bodyText, { color: "#929596" }]}>
                    {t("settings_modal.video_quality")}:
                  </GlobalText>
                  <GlobalText
                    style={[
                      typography.bodyText,
                      { marginLeft: 6, color: "#929596", fontWeight: "bold" },
                    ]}
                  >
                    {getQualityDisplayLabel(selectedQuality)}
                  </GlobalText>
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
                  paddingVertical: 16,
                  paddingHorizontal: 4,
                  minHeight: 48,
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSpeedPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "settings_modal.playback_speed_accessibility",
                  { speed: playbackSpeed.toFixed(1) }
                )}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                activeOpacity={0.7}
              >
                <PlaybackSpeedIcon
                  width={22}
                  height={22}
                  style={{ marginRight: 12 }}
                />
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <GlobalText style={[typography.bodyText, { color: "#929596" }]}>
                    {t("settings_modal.playback_speed")}:
                  </GlobalText>
                  <GlobalText
                    style={[
                      typography.bodyText,
                      { marginLeft: 6, color: "#929596", fontWeight: "bold" },
                    ]}
                  >
                    {playbackSpeed.toFixed(1)}x
                  </GlobalText>
                </View>
                <RightArrowIcon
                  width={20}
                  height={20}
                  style={{ marginLeft: "auto" }}
                />
              </TouchableOpacity>
    </BottomSheet>
  );
};

export default SettingsModal;
