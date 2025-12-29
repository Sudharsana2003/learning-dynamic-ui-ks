import React, { useEffect, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Animated,
  TouchableWithoutFeedback,
} from "react-native";
import GlobalText from "./GlobalText";
import { LinearGradient } from "expo-linear-gradient";
import { typography } from "../../theme/typography";
import { scaleSize } from "../../utils/responsiveUtils";
import { useTranslation } from "react-i18next";

interface ComingSoonPopupProps {
  visible: boolean;
  message: string;
  onClose: () => void;
}

const ComingSoonPopup: React.FC<ComingSoonPopupProps> = ({
  visible,
  message,
  onClose,
}) => {
  const { t } = useTranslation();
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          useNativeDriver: true,
          tension: 100,
          friction: 8,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, scaleAnim, opacityAnim]);

  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.overlay}>
          <TouchableWithoutFeedback>
            <Animated.View
              style={[
                styles.container,
                {
                  opacity: opacityAnim,
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              {/* Title */}
              <GlobalText style={[typography.heading2, styles.title]}>
                {t("common.coming_soon_popup.title")}
              </GlobalText>

              {/* Message */}
              <GlobalText style={[typography.bodyText, styles.message]}>
                {message}
              </GlobalText>

              {/* OK Button */}
              <TouchableOpacity
                style={styles.buttonContainer}
                onPress={onClose}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={["#CF2E4E", "#FF6B35"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.button}
                >
                  <GlobalText style={[typography.bodyText, styles.buttonText]}>
                    {t("common.ok")}
                  </GlobalText>
                </LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "transparent",
  },
  container: {
    backgroundColor: "#2A2A2A",
    borderRadius: scaleSize(10),
    padding: scaleSize(24),
    gap: scaleSize(24),
    width: "85%",
    maxWidth: scaleSize(320),
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 10,
  },
  title: {
    color: "#FFFFFF",
    textAlign: "center",
  },
  message: {
    color: "#CCCCCC",
    textAlign: "center",
    lineHeight: 22,
  },
  buttonContainer: {
    alignItems: "center",
  },
  button: {
    borderRadius: scaleSize(25),
    paddingVertical: scaleSize(10),
    paddingHorizontal: scaleSize(50),
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
});

export default ComingSoonPopup;
