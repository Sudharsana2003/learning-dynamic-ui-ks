import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
  FlatList,
} from "react-native";

import AudioIcon from "@assets/videoPlayer/audioIcon-White.svg";
import SelectedTickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import { typography } from "theme/typography";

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
        style={{ flexDirection: "row", alignItems: "center", marginBottom: 15 }}
      >
        <AudioIcon width={22} height={22} style={{ marginRight: 8 }} />
        <Text style={typography.heading2}>Audio Language</Text>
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
            >
              {/* Tick column — always fixed width */}
              <View style={{ width: 24, alignItems: "center", marginRight: 8 }}>
                {isSelected ? (
                  <SelectedTickIcon width={20} height={20} />
                ) : null}
              </View>

              {/* Language text */}
              <Text
                style={[
                  typography.bodyText, // base font style
                  { color: "#929596" }, // base color
                  isSelected && { fontWeight: "bold" }, // conditional style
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

export default LanguageSelectionModal;
