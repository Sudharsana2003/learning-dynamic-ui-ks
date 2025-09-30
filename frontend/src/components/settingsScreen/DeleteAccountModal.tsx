import React from "react";
import { View, Text, StyleSheet, Pressable, Dimensions } from "react-native";
import Modal from "react-native-modal";
import { typography } from "../../theme/typography";
import { LinearGradient } from "expo-linear-gradient";
import InfoIcon from "@assets/videoPlayer/episodeDrawerIcons/InfoIcon";

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm?: () => void;
}

const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  visible,
  onClose,
  onConfirm,
}) => {
  const handleDeleteAccount = () => {
    // Placeholder function - will be replaced with actual API call
    console.log("Delete account confirmed");
    if (onConfirm) {
      onConfirm();
    }
    onClose();
  };

  const handleCancel = () => {
    onClose();
  };

  const handleBackdropPress = () => {
    onClose();
  };

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      backdropOpacity={0.8}
      style={styles.modal}
    >
      <View style={styles.modalContainer}>
        <View style={styles.modalContent}>
          <Text
            style={[
              typography.heading2,
              { textAlign: "center", marginBottom: 16 },
            ]}
          >
            Are you sure you want to delete your account?
          </Text>
          <View style={styles.descriptionContainer}>
            <InfoIcon size={20} color="#929596" />
            <Text style={[typography.smallText, styles.description]}>
              This will permanently delete your profile and all data
            </Text>
          </View>
          <View style={styles.buttonContainer}>
            <Pressable onPress={handleCancel} style={styles.cancelButton}>
              <Text style={typography.bodyText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={handleDeleteAccount}>
              <LinearGradient
                colors={["#CF2E4E", "#FF9500"]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.confirmButton}
              >
                <Text style={[typography.bodyText]}>Delete</Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "center",
    alignItems: "center",
  },
  modalContainer: {
    width: Dimensions.get("window").width - 100,
    maxWidth: 350,
  },
  modalContent: {
    backgroundColor: "#212121",
    borderRadius: 8,
    alignItems: "center",
    padding: 24,
  },
  descriptionContainer: {
    flexDirection: "row",
    justifyContent: "flex-start",
    alignItems: "flex-start",
    gap: 16,
    marginLeft: 8,
  },
  description: {
    color: "#929596",
    textAlign: "left",
    marginBottom: 24,
  },
  buttonContainer: {
    flexDirection: "row",
    gap: 10,
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderColor: "#fff",
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmButton: {
    paddingVertical: 8,
    paddingHorizontal: 40,
    borderWidth: 1,
    borderColor: "#CF2E4E",
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default DeleteAccountModal;
