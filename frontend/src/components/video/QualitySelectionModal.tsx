import React from "react";
import { View, Text, TouchableOpacity, FlatList } from "react-native";
import Modal from "react-native-modal";
import HDVideoIconWhite from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-icon-white.svg";
import TickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import { typography } from "theme/typography";
import { getQualityLabel } from "manualData/VideoPlayer";
import { useTranslation } from "react-i18next";

type Props = {
  visible: boolean;
  onClose: () => void;
  qualities: string[];
  selectedQuality: string;
  onSelectQuality: (quality: string) => void;
};

const QualitySelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  qualities,
  selectedQuality,
  onSelectQuality,
}) => {
  const { t } = useTranslation();
  return (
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
      accessibilityLabel={t("quality_selection_modal.accessibility_label")}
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
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 20,
          }}
        >
          <HDVideoIconWhite width={22} height={22} style={{ marginRight: 8 }} />
          <Text style={typography.heading2}>
            {t("quality_selection_modal.title")}
          </Text>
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
                accessibilityRole="button"
                accessibilityLabel={t(
                  "quality_selection_modal.select_quality_accessibility_label",
                  { quality: item }
                )}
              >
                {isSelected ? (
                  <TickIcon
                    width={20}
                    height={20}
                    style={{ marginRight: 10 }}
                  />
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
                  {getQualityLabel(item)}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
};

export default QualitySelectionModal;
