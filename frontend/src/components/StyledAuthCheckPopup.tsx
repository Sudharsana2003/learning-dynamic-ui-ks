import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import GlobalText from "./common/GlobalText";
import { LinearGradient } from "expo-linear-gradient";
import Modal from "react-native-modal";
import { typography } from "../theme/typography";
import { scaleSize, scaleFontSize } from "../utils/responsiveUtils";
import { useTranslation } from "react-i18next";

interface StyledAuthCheckPopupProps {
  isVisible: boolean;
  title: string;
  message: string;
  confirmButtonText: string;
  cancelButtonText: string;
  onConfirm: () => void;
  onCancel: () => void;
}

const StyledAuthCheckPopup: React.FC<StyledAuthCheckPopupProps> = ({
  isVisible,
  title,
  message,
  confirmButtonText,
  cancelButtonText,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={onCancel}
      onBackButtonPress={onCancel}
      backdropOpacity={0.5}
      style={styles.modal}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      hideModalContentWhileAnimating={true}
    >
      <View style={styles.container}>
        {/* Title */}
        <GlobalText style={[typography.heading2, styles.title]}>
          {title}
        </GlobalText>

        {/* Message */}
        <GlobalText style={[typography.bodyText, styles.message]}>
          {message}
        </GlobalText>

        {/* Buttons Container */}
        <View style={styles.buttonContainer}>
          {/* Cancel Button - only show if cancelButtonText is provided */}
          {cancelButtonText ? (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onCancel}
              activeOpacity={0.8}
            >
              <GlobalText style={[typography.bodyText]}>
                {cancelButtonText}
              </GlobalText>
            </TouchableOpacity>
          ) : null}

          {/* Confirm Button with Gradient */}
          <TouchableOpacity
            style={[
              styles.logoutButtonContainer,
              !cancelButtonText && styles.singleButtonContainer,
            ]}
            onPress={onConfirm}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={["#CF2E4E", "#FF6B35"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.logoutButton}
            >
              <GlobalText style={[typography.bodyText]}>
                {confirmButtonText}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "center",
    alignItems: "center",
    margin: scaleSize(20),
  },
  container: {
    backgroundColor: "#2A2A2A",
    borderRadius: scaleSize(10),
    padding: scaleSize(24),
    gap: scaleSize(24),
    width: "100%",
    maxWidth: scaleSize(320),
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5,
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
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  singleButtonLayout: {
    justifyContent: "center",
  },
  singleButtonContainer: {
    flex: 1,
  },
  cancelButton: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#ffffff",
    borderRadius: 25,
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: "center",
    justifyContent: "center",
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
  cancelButtonText: {
    color: "#FFFFFF",
    fontSize: scaleFontSize(16),
    fontWeight: "500",
  },
  logoutButtonContainer: {
    minWidth: scaleSize(120),
  },
  logoutButton: {
    borderRadius: scaleSize(25),
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(16),
    alignItems: "center",
    justifyContent: "center",
    minHeight: scaleSize(35),
    minWidth: scaleSize(120),
  },
  logoutButtonText: {
    color: "#FFFFFF",
    fontSize: scaleFontSize(16),
    fontWeight: "500",
  },
});

export default StyledAuthCheckPopup;
