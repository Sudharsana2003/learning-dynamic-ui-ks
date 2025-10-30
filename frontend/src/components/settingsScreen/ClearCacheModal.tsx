import React from "react";
import { View, StyleSheet, Pressable, Dimensions } from "react-native";
import GlobalText from '../common/GlobalText';
import Modal from "react-native-modal";
import { typography } from "../../theme/typography";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";

interface ClearCacheModalProps {
  visible: boolean;
  onClose: () => void;
  onConfirm?: () => void;
}

const ClearCacheModal: React.FC<ClearCacheModalProps> = ({
  visible,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const handleClearCache = async () => {
    console.log("Clear cache confirmed");
    if (onConfirm) {
      await onConfirm();
    }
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
          <GlobalText
            style={[
              typography.heading2,
              { textAlign: "center", marginBottom: 30 },
            ]}
          >
            {t("clear_cache_modal.confirmation")}
          </GlobalText>
          <View style={styles.buttonContainer}>
            <Pressable onPress={onClose} style={styles.cancelButton}>
              <GlobalText style={typography.bodyText}>{t("clear_cache_modal.cancel")}</GlobalText>
            </Pressable>
            <Pressable onPress={handleClearCache}>
              <LinearGradient
                colors={["#CF2E4E", "#FF9500"]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.confirmButton}
              >
                <GlobalText style={[typography.bodyText]}>{t("clear_cache_modal.clear")}</GlobalText>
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
    width: Dimensions.get("window").width - 70,
    maxWidth: 350,
  },
  modalContent: {
    backgroundColor: "#212121",
    borderRadius: 8,
    alignItems: "center",
    padding: 24,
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

export default ClearCacheModal;
