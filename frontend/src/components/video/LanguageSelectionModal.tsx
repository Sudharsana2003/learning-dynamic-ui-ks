import React, { useRef } from "react";
import { View, TouchableOpacity, FlatList, Animated } from "react-native";
import GlobalText from '../common/GlobalText';
import Modal from "react-native-modal";
import * as Haptics from "expo-haptics";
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
  const bounceAnim = useRef(new Animated.Value(0)).current;

  const handleSwipeMove = (_percentageShown: number, gestureState?: any) => {
    // Detect swipe-up (negative dy) and trigger bounce animation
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
      swipeDirection={["down"]}
      swipeThreshold={50}
      style={{ justifyContent: "flex-end", margin: 0, zIndex: 1000 }}
      accessibilityLabel="Language selection modal"
      useNativeDriver={true}
      hideModalContentWhileAnimating={true}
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
          <GlobalText style={typography.heading2}>
            {t("language_selection_modal.title")}
          </GlobalText>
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
                  paddingVertical: 14,
                  paddingHorizontal: 8,
                  borderRadius: 8,
                  backgroundColor: "transparent",
                }}
                onPress={() => {
                  if (item.code) {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onSelectLanguage(item.code);
                  }
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Select language ${item.native}`}
              >
                {/* Tick column — fixed width */}
                <View
                  style={{ width: 24, alignItems: "center", marginRight: 8 }}
                >
                  {isSelected ? (
                    <SelectedTickIcon width={20} height={20} />
                  ) : null}
                </View>

                <GlobalText
                  style={[
                    typography.bodyText,
                    { color: "#929596" },
                    isSelected && { fontFamily: "Roboto_700Bold", color: "#fff" },
                  ]}
                >
                  {item.native} - {item.english}
                </GlobalText>
              </TouchableOpacity>
            );
          }}
        />
      </Animated.View>
    </Modal>
  );
};

export default LanguageSelectionModal;
