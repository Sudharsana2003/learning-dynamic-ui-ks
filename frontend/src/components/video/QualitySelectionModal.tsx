import React, { useRef, useEffect } from "react";
import { 
  View, 
  Text, 
  TouchableOpacity, 
  FlatList, 
  Animated, 
  Modal,
  TouchableWithoutFeedback,
  PanResponder
} from "react-native";
import * as Haptics from "expo-haptics";
import HDVideoIconWhite from "@assets/videoPlayer/SettingsDrawerIcons/hd-video-icon-white.svg";
import TickIcon from "@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg";
import { typography } from "theme/typography";
import { useTranslation } from "react-i18next";
import { getQualityDisplayLabel } from "../../utils/qualityBandwidthUtils";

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

  const slideAnim = useRef(new Animated.Value(500)).current;
  const bounceAnim = useRef(new Animated.Value(0)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      
      // Start with modal off-screen
      slideAnim.setValue(500);
      backdropAnim.setValue(0);
      
      // Animate in
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          tension: 65,
          friction: 11,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 500,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  const panResponder = useRef(
    PanResponder.create({
      // IMPORTANT: do NOT capture every touch start, otherwise child TouchableOpacity onPress
      // will be delayed or require a second tap. We only want to become responder once a
      // meaningful vertical drag is detected.
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
        
        // Bounce on swipe up
        if (gestureState.dy < -20) {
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
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 50) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onClose();
        } else {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
          }).start();
        }
      },
      // Allow other responders (like press handlers) to take over if needed
      onPanResponderTerminationRequest: () => true,
    })
  ).current;

  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onClose();
      }}>
        <Animated.View style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          justifyContent: 'flex-end',
          opacity: backdropAnim,
          zIndex: 9999,
        }}>
          <TouchableWithoutFeedback>
            <Animated.View
              {...panResponder.panHandlers}
              style={{
                transform: [
                  { translateY: slideAnim },
                  { translateY: bounceAnim }
                ],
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
                  backgroundColor: "#444",
                  marginBottom: 16,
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
                <HDVideoIconWhite width={24} height={24} />
                <Text
                  style={{
                    ...typography.heading2,
                    color: "#fff",
                    marginLeft: 12,
                    flex: 1,
                  }}
                >
                  {t("quality_selection_modal.title")}
                </Text>
              </View>

              {/* Quality Options */}
              <FlatList
                data={qualities}
                keyExtractor={(item) => item}
                renderItem={({ item }) => {
                  const isSelected = item === selectedQuality;
                  return (
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        onSelectQuality(item);
                      }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingVertical: 16,
                        paddingHorizontal: 8,
                      }}
                    >
                      <Text
                        style={{
                          ...typography.bodyText,
                          color: isSelected ? "#fff" : "#999",
                          fontWeight: isSelected ? "600" : "400",
                        }}
                      >
                        {getQualityDisplayLabel(item)}
                      </Text>
                      {isSelected && (
                        <TickIcon width={20} height={20} />
                      )}
                    </TouchableOpacity>
                  );
                }}
              />
            </Animated.View>
          </TouchableWithoutFeedback>
        </Animated.View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

export default QualitySelectionModal;
