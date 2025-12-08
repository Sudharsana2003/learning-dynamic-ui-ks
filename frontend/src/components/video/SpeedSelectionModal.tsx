import React, { useRef } from "react";
import { View, TouchableOpacity, FlatList, Animated } from "react-native";
import GlobalText from "../common/GlobalText";
import Modal from "react-native-modal";
import * as Haptics from "expo-haptics";
import TickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import PlaybackSpeedIconWhite from "@assets/videoPlayer/SettingsDrawerIcons/playback-speed-icon-white.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";

type Props = {
  visible: boolean;
  onClose: () => void;
  speeds: number[];
  selectedSpeed: number;
  onSelectSpeed: (speed: number) => void;
};

const SpeedSelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  speeds,
  selectedSpeed,
  onSelectSpeed,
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
      backdropOpacity={0}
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
      swipeThreshold={50}
      style={{ justifyContent: "flex-end", margin: 0, zIndex: 1000 }}
      accessibilityLabel="Speed selection modal"
      useNativeDriver={true}
      hideModalContentWhileAnimating={true}
      propagateSwipe={false}
    >
      <Animated.View
        style={[
          {
            backgroundColor: "#000",
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            paddingHorizontal: 20,
            paddingTop: 20,
            paddingBottom: 35,
            width: "100%",
          },
          { transform: [{ translateY: bounceAnim }] },
        ]}
      >
        {/* Drag handle */}
        <View
          style={{
            alignSelf: "center",
            width: 40,
            height: 4,
            borderRadius: 2,
            backgroundColor: "#666",
            marginBottom: 12,
          }}
        />

        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 20,
          }}
        >
          <PlaybackSpeedIconWhite
            width={22}
            height={22}
            style={{ marginRight: 8 }}
          />
          <GlobalText style={typography.heading2}>
            {t("settings_modal.playback_speed")}
          </GlobalText>
        </View>

        {/* Speed options */}
        <FlatList
          data={speeds}
          keyExtractor={(item) => item.toString()}
          renderItem={({ item }) => {
            const isSelected = item === selectedSpeed;
            return (
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 14,
                  paddingHorizontal: 8,
                  borderRadius: 8,
                  backgroundColor: isSelected
                    ? "rgba(255, 255, 255, 0.1)"
                    : "transparent",
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  onSelectSpeed(item);
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "settings_modal.playback_speed_accessibility",
                  { speed: item }
                )}
              >
                {isSelected ? (
                  <TickIcon width={20} height={20} style={{ marginRight: 8 }} />
                ) : (
                  <View style={{ width: 20, marginRight: 10 }} />
                )}
                <GlobalText
                  style={[
                    typography.bodyText,
                    { color: "#929596" },
                    isSelected && { fontWeight: "bold", color: "#FFF" },
                  ]}
                >
                  {item}x
                </GlobalText>
              </TouchableOpacity>
            );
          }}
        />
      </Animated.View>
    </Modal>
  );
};

export default SpeedSelectionModal;
