import AppLanguageIcon from "@assets/settingsPage/globe.svg"; // Reuse globe icon for App Language
import React, { useState, useEffect, useCallback } from "react";
import { View, StyleSheet, Pressable, Switch, Platform } from "react-native";
import GlobalText from "../components/common/GlobalText";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types/navigation";
import { useTranslation } from "react-i18next";
import { typography } from "../theme/typography";
import RightArrow from "../assets/profilePage/RightArrow.svg";
import { scaleSize } from "../utils/responsiveUtils";
import BackButton from "@/components/StyledBackButton";
import NotificationIcon from "@/assets/settingsPage/notification.svg";
import LanguageIcon from "@/assets/settingsPage/globe.svg";
import DocumentIcon from "@/assets/settingsPage/document.svg";
import PrivacyIcon from "@/assets/settingsPage/privacyPolicy.svg";
import DeleteIcon from "@/assets/settingsPage/delete.svg";
import CacheIcon from "@/assets/settingsPage/clearCache.svg";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { useLanguages } from "../contexts/LanguagesContext";
import openExternalLink from "@/utils/externalLinking";
import {
  getCacheSize,
  clearAllCache,
  performCacheCleanup,
} from "@/utils/cacheManager";
import {
  getNotificationPreference,
  setNotificationPreference,
  toggleNotificationPreference,
  getNotificationPreferenceFromServer,
} from "@/utils/notificationPreferences";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";
import { trackEvent, trackScreenView } from "@/services/posthog";

import ClearCacheModal from "@/components/settingsScreen/ClearCacheModal";
import DeleteAccountModal from "@/components/settingsScreen/DeleteAccountModal";
type SettingsScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const SettingsScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<SettingsScreenNavigationProp>();
  const [notificationsEnabled, setNotificationsEnabled] = useState<
    boolean | null
  >(null);
  const [clearCacheModalVisible, setClearCacheModalVisible] = useState(false);
  const [deleteAccountModalVisible, setDeleteAccountModalVisible] =
    useState(false);
  const [cacheSize, setCacheSize] = useState<string>("568 MB");

  const handleAppLanguagePress = () => {
    navigation.navigate("AppLanguageScreen", { fromSettings: true });
  };

  // Get cached language data from contexts
  const { selectedLanguage, appUiLanguage } = useUserPreferences();
  const { languages } = useLanguages();

  // Get display name for current language
  const audioLanguageName =
    languages.find((l) => l.code === selectedLanguage)?.name || "Tamil";
  const appLanguageName =
    languages.find((l) => l.code === appUiLanguage)?.name || "English";

  // Initialize error handling
  const {
    handleError,
    error: settingsError,
    hasError,
    clearError,
  } = useErrorHandling();

  // Load cache size and notification preference on component mount
  useEffect(() => {
    loadCacheSize();
    loadNotificationPreference();
    performCacheCleanup().catch(console.error);
  }, []);

  // Track screen view
  useEffect(() => {
    const trackScreen = async () => {
      await trackScreenView("Settings", {
        notifications_enabled: notificationsEnabled,
        current_language: selectedLanguage,
        cache_size: cacheSize,
        platform: Platform.OS,
      });
    };
    trackScreen();
  }, []);

  const loadCacheSize = async () => {
    try {
      const size = await getCacheSize();
      setCacheSize(size);
    } catch (error) {
      console.error("Error loading cache size:", error);
      setCacheSize("0 MB");
      handleError(error, "SettingsScreen.loadCacheSize", {
        showAlert: false, // Silent failure - show 0 MB
      });
    }
  };

  const loadNotificationPreference = async () => {
    try {
      // First try to get from local storage
      let enabled = await getNotificationPreference();
      setNotificationsEnabled(enabled);

      // Then sync from server to ensure consistency
      try {
        const serverEnabled = await getNotificationPreferenceFromServer();
        if (serverEnabled !== enabled) {
          // Update local storage if server has different value
          await setNotificationPreference(serverEnabled);
          setNotificationsEnabled(serverEnabled);
        }
      } catch (serverError) {
        console.warn(
          "Could not sync notification preference from server:",
          serverError
        );
        handleError(serverError, "SettingsScreen.syncNotificationPreference", {
          showAlert: false, // Silent failure - use local preference
        });
      }
    } catch (error) {
      console.error("Error loading notification preference:", error);
      setNotificationsEnabled(true); // Default to enabled
      handleError(error, "SettingsScreen.loadNotificationPreference", {
        showAlert: false, // Silent failure - default to enabled
      });
    }
  };

  useEffect(() => {
    // Load cache size on component mount and perform cleanup
    loadCacheSize();
    performCacheCleanup().catch(console.error);
  }, []);

  // Re-fetch cache size when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadCacheSize();
    }, [])
  );

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleNotificationToggle = async (value: boolean) => {
    const previousValue = notificationsEnabled;
    setNotificationsEnabled(value);
    try {
      const result = await toggleNotificationPreference(value);
      // API call succeeded
      console.log("Notification preference updated:", result);

      // Track notification preference change
      await trackEvent("notification_preference_changed", {
        enabled: value,
        previous_value: previousValue,
        platform: Platform.OS,
      });
    } catch (error) {
      // API call failed - revert UI state
      console.error("Failed to update notification preference:", error);
      setNotificationsEnabled(previousValue);
      handleError(error, "SettingsScreen.handleNotificationToggle", {
        showAlert: true,
        fallbackMessage:
          "Failed to update notification preference. Please try again.",
        retryCallback: () => handleNotificationToggle(value),
      });
    }
  };

  const handleLanguagePress = () => {
    navigation.navigate("SelectLanguageScreen", { fromSettings: true });
  };

  const handleClearCachePress = () => {
    setClearCacheModalVisible(true);
  };

  const handleTermsPress = () => {
    openExternalLink(
      "https://calm-forest-0dc84d200.1.azurestaticapps.net/terms"
    );
  };

  const handlePrivacyPress = () => {
    openExternalLink(
      "https://calm-forest-0dc84d200.1.azurestaticapps.net/privacy"
    );
  };

  const handleDeleteAccountPress = () => {
    setDeleteAccountModalVisible(true);
  };

  const handleClearCacheConfirm = async () => {
    const previousCacheSize = cacheSize;
    try {
      await clearAllCache();
      await loadCacheSize(); // Refresh cache size display
      console.log("Cache cleared successfully");

      // Track cache clearing
      await trackEvent("cache_cleared", {
        previous_size: previousCacheSize,
        platform: Platform.OS,
      });
    } catch (error) {
      console.error("Error clearing cache:", error);
      handleError(error, "SettingsScreen.handleClearCacheConfirm", {
        showAlert: true,
        fallbackMessage: "Failed to clear cache. Please try again.",
        retryCallback: handleClearCacheConfirm,
      });
    }
  };

  const handleDeleteAccountConfirm = () => {
    console.log("Account deletion initiated");
  };

  // Show error fallback if critical settings fail to load
  if (hasError && settingsError) {
    return (
      <View style={styles.body}>
        <BackButton
          onPress={handleGoBack}
          color="#FFFFFF"
          label={t("settings_screen.title")}
          labelStyle={[typography.heading1]}
        />
        <NetworkErrorFallback
          error={settingsError}
          onRetry={() => {
            clearError();
            // Retry loading settings
            loadCacheSize();
            loadNotificationPreference();
          }}
        />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.body}>
        <BackButton
          onPress={handleGoBack}
          color="#FFFFFF"
          label={t("settings_screen.title")}
          labelStyle={[typography.heading1]} // label styles not applied
        />
        <View style={styles.menuContainer}>
          <View style={styles.menuItem}>
            <View style={styles.menuItemText}>
              <NotificationIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.notification")}
              </GlobalText>
            </View>
            <View style={styles.switchContainer}>
              <Switch
                value={notificationsEnabled ?? true}
                onValueChange={handleNotificationToggle}
                trackColor={{
                  false: "#929596",
                  true: "#CF2E4E",
                }}
                thumbColor={notificationsEnabled ? "#FFFFFF" : "#f4f3f4"}
              />
            </View>
          </View>

          <Pressable style={styles.menuItem} onPress={handleLanguagePress}>
            <View style={styles.menuItemText}>
              <LanguageIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.language")}
              </GlobalText>
            </View>
            <View style={styles.menuItemRight}>
              <GlobalText style={[typography.bodyText, styles.menuValue]}>
                {audioLanguageName}
              </GlobalText>
              <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
            </View>
          </Pressable>

          {/* App Language (UI language) */}
          <Pressable style={styles.menuItem} onPress={handleAppLanguagePress}>
            <View style={styles.menuItemText}>
              <AppLanguageIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.app_language")}
              </GlobalText>
            </View>
            <View style={styles.menuItemRight}>
              <GlobalText style={[typography.bodyText, styles.menuValue]}>
                {appLanguageName}
              </GlobalText>
              <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleClearCachePress}>
            <View style={styles.menuItemText}>
              <CacheIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.clear_cache")}
              </GlobalText>
            </View>
            <View style={styles.menuItemRight}>
              <GlobalText style={[typography.bodyText, styles.menuValue]}>
                {cacheSize}
              </GlobalText>
              <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleTermsPress}>
            <View style={styles.menuItemText}>
              <DocumentIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.terms_conditions")}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handlePrivacyPress}>
            <View style={styles.menuItemText}>
              <PrivacyIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.privacy_policy")}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleDeleteAccountPress}>
            <View style={styles.menuItemText}>
              <DeleteIcon />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t("settings_screen.delete_account")}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} />
          </Pressable>
        </View>

        <ClearCacheModal
          visible={clearCacheModalVisible}
          onClose={() => setClearCacheModalVisible(false)}
          onConfirm={handleClearCacheConfirm}
        />

        <DeleteAccountModal
          visible={deleteAccountModalVisible}
          onClose={() => setDeleteAccountModalVisible(false)}
        />
      </View>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  body: {
    paddingVertical: scaleSize(30),
    paddingHorizontal: scaleSize(20),
    flex: 1,
    backgroundColor: "#0f0f0f",
  },
  menuContainer: {
    marginTop: scaleSize(50),
    flexDirection: "column",
    gap: scaleSize(35),
  },
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  menuItemText: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(8),
  },
  menuItemRight: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  menuText: {
    marginLeft: scaleSize(10),
  },
  menuValue: {
    color: "#929596",
    marginRight: scaleSize(15),
  },
  switchContainer: {
    justifyContent: "center",
    alignItems: "center",
    height: scaleSize(18),
  },
});

export default SettingsScreen;
