import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, Switch } from "react-native"; // removed direct Linking, Alert
import { useNavigation } from "@react-navigation/native";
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
import openExternalLink from '@/utils/externalLinking';
import { getCacheSize, clearAllCache, performCacheCleanup } from '@/utils/cacheManager';

import ClearCacheModal from "@/components/settingsScreen/ClearCacheModal";
import DeleteAccountModal from "@/components/settingsScreen/DeleteAccountModal";
type SettingsScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const SettingsScreen = () => {
  const navigation = useNavigation<SettingsScreenNavigationProp>();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [clearCacheModalVisible, setClearCacheModalVisible] = useState(false);
  const [deleteAccountModalVisible, setDeleteAccountModalVisible] =
    useState(false);
  const [cacheSize, setCacheSize] = useState<string>('568 MB');

  // Load cache size on component mount and perform cleanup
  useEffect(() => {
    loadCacheSize();
    performCacheCleanup().catch(console.error);
  }, []);

  const loadCacheSize = async () => {
    try {
      const size = await getCacheSize();
      setCacheSize(size);
    } catch (error) {
      console.error('Error loading cache size:', error);
      setCacheSize('0 MB');
    }
  };

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleNotificationToggle = (value: boolean) => {
    setNotificationsEnabled(value);
  };

  const handleLanguagePress = () => {
    console.log("Language settings pressed");
  };

  const handleClearCachePress = () => {
    setClearCacheModalVisible(true);
  };

  const handleTermsPress = () => {
    openExternalLink("https://calm-forest-0dc84d200.1.azurestaticapps.net/terms");
  };

  const handlePrivacyPress = () => {
    openExternalLink("https://calm-forest-0dc84d200.1.azurestaticapps.net/privacy");
  };

  const handleDeleteAccountPress = () => {
    setDeleteAccountModalVisible(true);
  };

  const handleClearCacheConfirm = async () => {
    try {
      await clearAllCache();
      await loadCacheSize(); // Refresh cache size display
      console.log('Cache cleared successfully');
    } catch (error) {
      console.error('Error clearing cache:', error);
    }
  };

  const handleDeleteAccountConfirm = () => {
    console.log("Account deletion initiated");
  };

  return (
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
            value={notificationsEnabled}
            onValueChange={handleNotificationToggle}
            trackColor={{ false: "#929596", true: "#CF2E4E" }}
            thumbColor={notificationsEnabled ? "#FFFFFF" : "#f4f3f4"}
          />
        </View>

        <Pressable style={styles.menuItem} onPress={handleLanguagePress}>
          <View style={styles.menuItemText}>
            <LanguageIcon />
            <Text style={[typography.bodyText, styles.menuText]}>Language</Text>
          </View>
          <View style={styles.menuItemRight}>
            <Text style={[typography.bodyText, styles.menuValue]}>Tamil</Text>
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
            <Text style={[typography.bodyText, styles.menuValue]}>{cacheSize}</Text>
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
        onConfirm={handleDeleteAccountConfirm}
      />
    </View>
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
