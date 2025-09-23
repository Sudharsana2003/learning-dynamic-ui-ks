import React from "react";
import { View, Text, TouchableOpacity, FlatList } from "react-native";
import Modal from "react-native-modal";
import AudioIcon from "@assets/videoPlayer/audioIcon-White.svg";
import SelectedTickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";

type LanguageItem = {
  code: string;
  native: string;
  english: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  languages: LanguageItem[];
  selectedLanguage: string;
  onSelectLanguage: (lang: string) => void;
};

const LanguageSelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  languages,
  selectedLanguage,
  onSelectLanguage,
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
      accessibilityLabel={t("language_selection_modal.accessibility_label")}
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
        {/* Drag indicator */}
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

        {/* Title with icon */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: 15,
          }}
        >
          <AudioIcon width={22} height={22} style={{ marginRight: 8 }} />
          <Text style={typography.heading2}>
            {t("language_selection_modal.title")}
          </Text>
        </View>

        {/* Language list */}
        <FlatList
          data={languages}
          keyExtractor={(item) => item.code}
          renderItem={({ item }) => {
            const isSelected = selectedLanguage === item.code;
            return (
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingVertical: 12,
                }}
                onPress={() => onSelectLanguage(item.code)}
                accessibilityRole="button"
                accessibilityLabel={t(
                  "language_selection_modal.select_language_accessibility_label",
                  { language: item.english }
                )}
              >
                {/* Tick column — fixed width */}
                <View
                  style={{ width: 24, alignItems: "center", marginRight: 8 }}
                >
                  {isSelected ? (
                    <SelectedTickIcon width={20} height={20} />
                  ) : null}
                </View>

                <Text
                  style={[
                    typography.bodyText,
                    { color: "#929596" },
                    isSelected && { fontWeight: "bold" },
                  ]}
                >
                  {item.native} - {item.english}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>
    </Modal>
  );
};

export default LanguageSelectionModal;
