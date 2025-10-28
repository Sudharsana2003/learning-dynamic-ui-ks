import React, { useRef } from "react";
import { View, TouchableOpacity, Animated } from "react-native";
import GlobalText from '../common/GlobalText';
import Modal from "react-native-modal";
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
  const bounceAnim = useRef(new Animated.Value(0)).current;

  const handleSwipeMove = (percentageShown: number, gestureState?: any) => {
    // Detect swipe-up and trigger bounce animation
    if (gestureState && gestureState.dy < -20) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Animated.sequence([
        Animated.spring(bounceAnim, {
          toValue: -15,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
        Animated.spring(bounceAnim, {
          toValue: 0,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
      ]).start();
    }
  };

  return (
    <Modal
      onSwipeComplete={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onClose();
      }}
      backdropOpacity={0.5}
      animationInTiming={300}
      animationOutTiming={250}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      isVisible={visible}
      onBackdropPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onClose();
      }}
      onBackButtonPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onClose();
      }}
      onSwipeStart={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      onSwipeMove={handleSwipeMove}
      onModalShow={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      onModalHide={() => {}}
      swipeDirection={["down"]}
      swipeThreshold={50} // Pixels to trigger swipe
      style={{ justifyContent: "flex-end", margin: 0, zIndex: 100 }}
      accessibilityLabel={t("settings_modal.modal_accessibility")}
      useNativeDriver={true}
      hideModalContentWhileAnimating={true}
      avoidKeyboard={false}
      propagateSwipe={false}
    >
      <Animated.View
        style={[
          {
            backgroundColor: "#111",
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 16,
            paddingBottom: 30,
            width: "100%",
          },
          { transform: [{ translateY: bounceAnim }] }
        ]}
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
  <GlobalText style={typography.heading2}>{t("settings_modal.title")}</GlobalText>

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
          accessibilityLabel={t("settings_modal.audio_language_accessibility", { language: selectedLanguage })}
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
          accessibilityLabel={t("settings_modal.video_quality_accessibility", { quality: getQualityDisplayLabel(selectedQuality) })}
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
          accessibilityLabel={t("settings_modal.playback_speed_accessibility", { speed: playbackSpeed.toFixed(1) })}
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
      </Animated.View>
    </Modal>
  );
};

export default SettingsModal;
