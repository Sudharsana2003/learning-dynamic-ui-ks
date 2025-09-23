import React from "react";
import { View, Text, TouchableOpacity, FlatList } from "react-native";
import Modal from "react-native-modal";
import TickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import PlaybackSpeedIconWhite from "@assets/videoPlayer/SettingsDrawerIcons/playback-speed-icon-white.svg";
import { typography } from "theme/typography";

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
}) => (
  <Modal
    isVisible={visible}
    onBackdropPress={onClose}
    onBackButtonPress={onClose}
    onSwipeComplete={onClose}
    swipeDirection={["down"]}
    backdropOpacity={0}
    animationInTiming={200}
    animationOutTiming={200}
    animationIn="slideInUp"
    animationOut="slideOutDown"
    style={{ justifyContent: "flex-end", margin: 0 }}
    accessibilityLabel="Speed selection modal"
    useNativeDriver={true}
    hideModalContentWhileAnimating={false}
  >
    <View
      style={{
        backgroundColor: "#000",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 35,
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
          backgroundColor: "#666",
          marginBottom: 12,
        }}
      />

      {/* Header */}
      <View
        style={{ flexDirection: "row", alignItems: "center", marginBottom: 20 }}
      >
        <PlaybackSpeedIconWhite
          width={22}
          height={22}
          style={{ marginRight: 8 }}
        />
        <Text style={typography.heading2}>Playback Speed</Text>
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
              }}
              onPress={() => onSelectSpeed(item)}
              accessibilityRole="button"
              accessibilityLabel={`Select playback speed ${item}x`}
            >
              {isSelected ? (
                <TickIcon width={20} height={20} style={{ marginRight: 8 }} />
              ) : (
                <View style={{ width: 20, marginRight: 10 }} />
              )}
              <Text
                style={[
                  typography.bodyText,
                  { color: "#929596" },
                  isSelected && { fontWeight: "bold", color: "#FFF" },
                ]}
              >
                {item}x
              </Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  </Modal>
);

export default SpeedSelectionModal;
