import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, Switch } from "react-native";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types/navigation";
import { typography } from "../theme/typography";
import RightArrow from "../assets/profilePage/RightArrow.svg";
import BackButton from "@/components/StyledBackButton";
import NotificationIcon from "@/assets/settingsPage/notification.svg";
import LanguageIcon from "@/assets/settingsPage/globe.svg";
import DocumentIcon from "@/assets/settingsPage/document.svg";
import PrivacyIcon from "@/assets/settingsPage/privacyPolicy.svg";
import DeleteIcon from "@/assets/settingsPage/delete.svg";
import CacheIcon from "@/assets/settingsPage/clearCache.svg";
import { getUserProfile } from "../api/user";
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
  getNotificationPreferenceFromServer
} from '@/utils/notificationPreferences';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';

import ClearCacheModal from "@/components/settingsScreen/ClearCacheModal";
import DeleteAccountModal from "@/components/settingsScreen/DeleteAccountModal";
type SettingsScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const SettingsScreen = () => {
  const navigation = useNavigation<SettingsScreenNavigationProp>();
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean | null>(null);
  const [clearCacheModalVisible, setClearCacheModalVisible] = useState(false);
  const [deleteAccountModalVisible, setDeleteAccountModalVisible] =
    useState(false);
  const [currentLanguage, setCurrentLanguage] = useState<string>("Tamil");
  const [cacheSize, setCacheSize] = useState<string>("568 MB");
  
  // Initialize error handling
  const { handleError, error: settingsError, hasError, clearError } = useErrorHandling();

  const fetchUserLanguage = async () => {
    try {
      const response = await getUserProfile();
      const audioLanguage = response.data.audio_language;

      if (audioLanguage?.name) {
        setCurrentLanguage(audioLanguage.name);
      }
    } catch (error) {
      console.error("Failed to fetch user profile:", error);
      handleError(error, 'SettingsScreen.fetchUserLanguage', {
        showAlert: false, // Silent failure - keep default language
        fallbackMessage: 'Unable to load language preference.'
      });
    }
  };

   // Load cache size and notification preference on component mount
  useEffect(() => {
    loadCacheSize();
    loadNotificationPreference();
    performCacheCleanup().catch(console.error);
  }, []);

  const loadCacheSize = async () => {
    try {
      const size = await getCacheSize();
      setCacheSize(size);
    } catch (error) {
      console.error("Error loading cache size:", error);
      setCacheSize("0 MB");
      handleError(error, 'SettingsScreen.loadCacheSize', {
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
        console.warn('Could not sync notification preference from server:', serverError);
        handleError(serverError, 'SettingsScreen.syncNotificationPreference', {
          showAlert: false, // Silent failure - use local preference
        });
      }
    } catch (error) {
      console.error('Error loading notification preference:', error);
      setNotificationsEnabled(true); // Default to enabled
      handleError(error, 'SettingsScreen.loadNotificationPreference', {
        showAlert: false, // Silent failure - default to enabled
      });
    }
  };

  useEffect(() => {
    fetchUserLanguage();
    // Load cache size on component mount and perform cleanup
    loadCacheSize();
    performCacheCleanup().catch(console.error);
  }, []);

  // Re-fetch when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      fetchUserLanguage();
    }, [])
  );

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleNotificationToggle = (value: boolean) => {
    const previousValue = notificationsEnabled;
    setNotificationsEnabled(value);
    toggleNotificationPreference(value)
      .then((result) => {
        // API call succeeded
        console.log('Notification preference updated:', result);
      })
      .catch((error) => {
        // API call failed - revert UI state
        console.error('Failed to update notification preference:', error);
        setNotificationsEnabled(previousValue);
        handleError(error, 'SettingsScreen.handleNotificationToggle', {
          showAlert: true,
          fallbackMessage: 'Failed to update notification preference. Please try again.',
          retryCallback: () => handleNotificationToggle(value)
        });
      });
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
    try {
      await clearAllCache();
      await loadCacheSize(); // Refresh cache size display
      console.log("Cache cleared successfully");
    } catch (error) {
      console.error("Error clearing cache:", error);
      handleError(error, 'SettingsScreen.handleClearCacheConfirm', {
        showAlert: true,
        fallbackMessage: 'Failed to clear cache. Please try again.',
        retryCallback: handleClearCacheConfirm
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
          label="Settings"
          labelStyle={[typography.heading1]}
        />
        <NetworkErrorFallback
          error={settingsError}
          onRetry={() => {
            clearError();
            // Retry loading settings
            fetchUserLanguage();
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
          label="Settings"
          labelStyle={[typography.heading1]} // label styles not applied
        />
        <View style={styles.menuContainer}>
          <View style={styles.menuItem}>
            <View style={styles.menuItemText}>
              <NotificationIcon />
              <Text style={[typography.bodyText, styles.menuText]}>
                Notification
              </Text>
            </View>
            <Switch
              value={notificationsEnabled ?? true}
              onValueChange={handleNotificationToggle}
              trackColor={{ 
                false: "#929596", 
                true: "#CF2E4E" 
              }}
              thumbColor={
                notificationsEnabled
                    ? "#FFFFFF" 
                    : "#f4f3f4"
              }
            />
          </View>

          <Pressable style={styles.menuItem} onPress={handleLanguagePress}>
            <View style={styles.menuItemText}>
              <LanguageIcon />
              <Text style={[typography.bodyText, styles.menuText]}>Language</Text>
            </View>
            <View style={styles.menuItemRight}>
              <Text style={[typography.bodyText, styles.menuValue]}>
                {currentLanguage}
              </Text>
              <RightArrow width={6} height={10} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleClearCachePress}>
            <View style={styles.menuItemText}>
              <CacheIcon />
              <Text style={[typography.bodyText, styles.menuText]}>
                Clear cache
              </Text>
            </View>
            <View style={styles.menuItemRight}>
              <Text style={[typography.bodyText, styles.menuValue]}>
                {cacheSize}
              </Text>
              <RightArrow width={6} height={10} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleTermsPress}>
            <View style={styles.menuItemText}>
              <DocumentIcon />
              <Text style={[typography.bodyText, styles.menuText]}>
                Terms & Conditions
              </Text>
            </View>
            <RightArrow width={6} height={10} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handlePrivacyPress}>
            <View style={styles.menuItemText}>
              <PrivacyIcon />
              <Text style={[typography.bodyText, styles.menuText]}>
                Privacy Policy
              </Text>
            </View>
            <RightArrow width={6} height={10} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleDeleteAccountPress}>
            <View style={styles.menuItemText}>
              <DeleteIcon />
              <Text style={[typography.bodyText, styles.menuText]}>
                Delete Account
              </Text>
            </View>
            <RightArrow width={6} height={10} />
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
    paddingVertical: 30,
    paddingHorizontal: 20,
    flex: 1,
    backgroundColor: "#000",
  },
  menuContainer: {
    marginTop: 30,
    flexDirection: "column",
  },
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",

    marginVertical: 20,
  },
  menuItemText: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemRight: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  menuText: {
    marginLeft: 10,
  },
  menuValue: {
    color: "#929596",
    marginRight: 15,
  },
});

export default SettingsScreen;
