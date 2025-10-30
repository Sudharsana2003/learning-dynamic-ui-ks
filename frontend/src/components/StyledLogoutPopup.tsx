import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import GlobalText from './common/GlobalText';
import { LinearGradient } from "expo-linear-gradient";
import Modal from "react-native-modal";
import { typography } from "../theme/typography";
import { scaleSize, scaleFontSize } from "../utils/responsiveUtils";
import { useTranslation } from "react-i18next";

interface StyledLogoutPopupProps {
  isVisible: boolean;
  onCancel: () => void;
  onLogout: () => void;
}

const StyledLogoutPopup: React.FC<StyledLogoutPopupProps> = ({
  isVisible,
  onCancel,
  onLogout,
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
          {t("profile_screen.logout_message")}
  </GlobalText>

        {/* Buttons Container */}
        <View style={styles.buttonContainer}>
          {/* Cancel Button */}
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={onCancel}
            activeOpacity={0.8}
          >
            <GlobalText style={[typography.bodyText]}>
              {t("profile_screen.cancel")}
            </GlobalText>
          </TouchableOpacity>

          {/* Logout Button with Gradient */}
          <TouchableOpacity
            style={styles.logoutButtonContainer}
            onPress={onLogout}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={["#CF2E4E", "#FF6B35"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.logoutButton}
            >
              <GlobalText style={[typography.bodyText]}>
                {t("profile_screen.logout")}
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
  buttonContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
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

export default StyledLogoutPopup;
