import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
  FlatList,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import HDVideoIconWhite from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-icon-white.svg";
import TickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import { typography } from "theme/typography";

const QualitySelectionModal: React.FC<any> = ({
  visible,
  onClose,
  qualities,
  selectedQuality,
  onSelectQuality,
}) => (
  <Modal visible={visible} animationType="slide" transparent={true}>
    {/* Click outside to close */}
    <TouchableWithoutFeedback onPress={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} />
    </TouchableWithoutFeedback>

    {/* Bottom sheet */}
    <View
      style={{
        backgroundColor: "#000",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 35,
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
          backgroundColor: "#666",
          marginBottom: 12,
        }}
      />

      {/* Header */}
      <View
        style={{ flexDirection: "row", alignItems: "center", marginBottom: 20 }}
      >
        <HDVideoIconWhite width={22} height={22} style={{ marginRight: 8 }} />
        <Text style={typography.heading2}>Video Quality</Text>
      </View>

      {/* Quality options */}
      <FlatList
        data={qualities}
        keyExtractor={(item) => item}
        renderItem={({ item }) => {
          const isSelected = item === selectedQuality;
          return (
            <TouchableOpacity
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 14,
              }}
              onPress={() => onSelectQuality(item)}
            >
              {/* Tick icon on left */}
              {isSelected ? (
                <TickIcon width={20} height={20} style={{ marginRight: 10 }} />
              ) : (
                <View style={{ width: 20, marginRight: 10 }} /> // keeps alignment consistent
              )}

              {/* Quality text */}
              <Text
                style={[
                  typography.bodyText, // base font style
                  { color: "#929596" }, // base color
                  isSelected && { fontWeight: "bold" }, // conditional style
                ]}
              >
                {item}
              </Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  </Modal>
);

export default QualitySelectionModal;
