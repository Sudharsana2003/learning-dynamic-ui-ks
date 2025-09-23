import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Linking,
  Platform,
  TouchableOpacity,
} from "react-native";
import { useTranslation } from "react-i18next";

const APP_STORE_URL = "https://apps.apple.com/app/idYOUR_APP_ID"; // Replace with your app's App Store URL
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=YOUR_PACKAGE_NAME"; // Replace with your app's Play Store URL

export default function ForcedUpdateScreen() {
  const { t } = useTranslation();
  const handleUpdate = () => {
    const url = Platform.OS === "ios" ? APP_STORE_URL : PLAY_STORE_URL;
    Linking.openURL(url);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("forced_update_screen.title")}</Text>
      <Text style={styles.message}>{t("forced_update_screen.message")}</Text>
      <TouchableOpacity style={styles.button} onPress={handleUpdate}>
        <Text style={styles.buttonText}>
          {t("forced_update_screen.update_button")}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "bold",
    marginBottom: 16,
  },
  message: {
    color: "#fff",
    fontSize: 18,
    textAlign: "center",
    marginBottom: 32,
  },
  button: {
    backgroundColor: "#ff9900",
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 8,
  },
  buttonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "bold",
  },
});
