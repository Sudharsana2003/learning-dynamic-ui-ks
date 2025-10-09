import React, { useState, useEffect, useContext } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Image,
  Alert,
  Clipboard,
  ActivityIndicator,
} from "react-native";
import { useTranslation } from "react-i18next";
import { typography } from "../theme/typography";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types/navigation";
import { AuthContext } from "../../App";
import { usePurchaseToast } from "../hooks/usePurchaseToast";
import { useUserBalance } from "../contexts/UserBalanceContext";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import StyledPurchaseSuccessfulToast from "../components/common/StyledPurchaseSuccessfulToast";
import Logo from "../assets/topBar/Logo.svg";
import CoinIcon from "../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import DualCoinIcon from "../assets/profilePage/DualCoinIcon.svg";
import CopyIcon from "../assets/profilePage/CopyIcon.svg";
import SettingsIcon from "../assets/profilePage/Settings.svg";
import QuestionMark from "../assets/profilePage/QuestionMark.svg";
import RightArrow from "../assets/profilePage/RightArrow.svg";
import MyCoinsCardBG from "../assets/profilePage/MyCoinsCardBG.svg";
import CoinPurchaseModal from "../components/home/CoinPurchaseModal";
import openExternalLink from "@/utils/externalLinking";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";
import { useScreenAnalytics, useEngagementAnalytics } from "../hooks/useAnalytics";

type ProfileScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const ProfileScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const { signOut } = useContext(AuthContext);
  const [isCoinPurchaseModalVisible, setIsCoinPurchaseModalVisible] =
    useState(false);

  // Get cached profile data from UserPreferencesContext (no API call needed)
  const { userProfile, isProfileLoading } = useUserPreferences();

  // Get coin balance from global context (cached, instant display)
  const { balance: coinBalance, refreshBalance } = useUserBalance();

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } =
    usePurchaseToast();

  // Initialize analytics
  useScreenAnalytics('ProfileScreen');
  const { logUserInteraction } = useEngagementAnalytics();

  // Error handling
  const { handleError, error: profileError, hasError } = useErrorHandling('ProfileScreen');

  const handleGetMoreCoins = () => {
    setIsCoinPurchaseModalVisible(true);
  };

  const handleCloseCoinPurchaseModal = () => {
    setIsCoinPurchaseModalVisible(false);
    // Refresh coin balance from context (faster than full profile refetch)
    refreshBalance(true);
  };

  const handlePurchaseSuccess = (
    coinAmount: number,
    price: number,
    currency: string
  ) => {
    // Show success toast with purchase details
    const currencySymbol = currency === "INR" ? "₹" : "$";
    showToast(
      t("profile_screen.purchase_successful"),
      t("profile_screen.purchase_successful_message", {
        coinAmount,
        currencySymbol,
        price,
      })
    );

    // Close the modal after successful purchase
    setIsCoinPurchaseModalVisible(false);

    // Refresh coin balance from context (instant update)
    refreshBalance(true);
  };

  const handleSettings = () => {
    // Navigate to settings screen
    navigation.navigate("SettingsScreen");
  };

  const handleHelpAndFeedback = () => {
    openExternalLink(
      "https://calm-forest-0dc84d200.1.azurestaticapps.net/help"
    );
  };

  const handleLogout = () => {
    Alert.alert(
      t("profile_screen.logout_title"),
      t("profile_screen.logout_message"),
      [
        { text: t("profile_screen.cancel"), style: "cancel" },
        {
          text: t("profile_screen.logout"),
          style: "destructive",
          onPress: async () => {
            try {
              await signOut();
            } catch (error) {
              console.error("Logout error:", error);
              Alert.alert(t("profile_screen.error"), t("profile_screen.logout_error"));
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const handleCopyId = async () => {
    try {
      if (userProfile?.id) {
        await Clipboard.setString(userProfile.id.toString());
        Alert.alert(t("profile_screen.copied"), t("profile_screen.id_copied"));
      }
    } catch (error) {
      Alert.alert(t("profile_screen.error"), t("profile_screen.copy_error"));
    }
  };

  // Show error fallback if profile failed to load
  if (hasError && profileError && !isProfileLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <NetworkErrorFallback
          error={profileError}
          onRetry={() => {
            // Profile error would be from AuthSync, so just inform user
            Alert.alert(
              t("profile_screen.profile_error"),
              t("profile_screen.profile_error_message")
            );
          }}
          isRetrying={isProfileLoading}
        />
      </SafeAreaView>
    );
  }

  if (isProfileLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Logo */}
        <View style={styles.logoContainer}>
          <Logo width={26} height={36} />
        </View>

        {/* User Profile Section */}
        <View style={styles.profileSection}>
          <View style={styles.userInfo}>
            <View style={styles.avatarContainer}>
              {userProfile?.image ? (
                <Image
                  source={{ uri: userProfile.image }}
                  style={styles.avatarImage}
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={[typography.heading2, { color: "#000000" }]}>
                    {userProfile?.full_name?.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
            <View style={styles.userDetails}>
              <Text style={[typography.heading2, styles.userName]}>
                {userProfile?.full_name || t("profile_screen.default_user_name")}
              </Text>
              <View>
                <Text style={[typography.smallText, styles.userId]}>
                  {t("profile_screen.id_label")}{" "}
                  <Text onPress={handleCopyId}>
                    {userProfile?.id || "000000"}{" "}
                    <CopyIcon width={12} height={12} />
                  </Text>
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* My Coins Section */}
        <View style={styles.coinsSection}>
          <View style={styles.coinsContainer}>
            <MyCoinsCardBG width="100%" height={150} style={styles.coinsBg} />
            <View style={styles.coinsContent}>
              <View style={styles.coinsHeader}>
                <Text style={[typography.heading2, { color: "#5D3208" }]}>
                  {t("profile_screen.my_coins")}
                </Text>
              </View>
              <View style={styles.coinsBalance}>
                <View style={styles.coinsBalanceRow}>
                  <DualCoinIcon width={30} height={30} />
                  <Text
                    style={[
                      typography.heading2,
                      { color: "#5D3208", marginHorizontal: 5 },
                    ]}
                  >
                    {coinBalance ?? 0}
                  </Text>
                  <Text style={[typography.smallText, { color: "#5D3208" }]}>
                    {t("profile_screen.coins")}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.getMoreCoinsButton}
                  onPress={handleGetMoreCoins}
                >
                  <CoinIcon width={20} height={20} />
                  <Text style={[typography.heading2, styles.getMoreCoinsText]}>
                    {" "}
                    {t("profile_screen.get_more_coins")}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[typography.smallText, { color: "#5D3208" }]}>
                {t("profile_screen.current_coin_balance")}
              </Text>
            </View>
          </View>
        </View>

        {/* Menu Options */}
        <View style={styles.menuSection}>
          <TouchableOpacity style={styles.menuItem} onPress={handleSettings}>
            <View style={styles.menuItemLeft}>
              <View style={styles.menuIcon}>
                <SettingsIcon width={20} height={20} />
              </View>
              <Text style={[typography.bodyText, styles.menuText]}>
                {t("profile_screen.settings")}
              </Text>
            </View>
            <RightArrow width={6} height={10} stroke="#929596" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuItem}
            onPress={handleHelpAndFeedback}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.menuIcon}>
                <QuestionMark width={20} height={20} />
              </View>
              <Text style={[typography.bodyText, styles.menuText]}>
                {t("profile_screen.help_feedback")}
              </Text>
            </View>
            <RightArrow width={6} height={10} stroke="#929596" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
            <View style={styles.menuItemLeft}>
              <View style={styles.menuIcon}>
                <SettingsIcon width={20} height={20} />
              </View>
              <Text style={[typography.bodyText, styles.logoutText]}>
                {t("profile_screen.logout")}
              </Text>
            </View>
            <RightArrow width={6} height={10} stroke="#812020FF" />
          </TouchableOpacity>
        </View>
      </View>

      <CoinPurchaseModal
        isVisible={isCoinPurchaseModalVisible}
        onClose={handleCloseCoinPurchaseModal}
        fetchCallback={refreshBalance}
        onPurchaseSuccess={handlePurchaseSuccess}
      />

      {/* Purchase Success Toast */}
      {toastMessage && (
        <StyledPurchaseSuccessfulToast
          opacity={toastOpacity}
          message={toastMessage}
          subMessage={toastSubMessage}
        />
      )}
      </SafeAreaView>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  logoContainer: {
    alignSelf: "flex-start",
    marginBottom: 30,
  },
  profileSection: {
    marginBottom: 30,
  },
  userInfo: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 15,
  },
  avatarContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: "hidden",
    marginRight: 15,
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    backgroundColor: "#666",
  },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    backgroundColor: "#F5F5F5",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    marginBottom: 4,
  },
  userId: {
    color: "#929596",
  },
  chevronButton: {
    padding: 5,
    color: "#929596",
  },
  coinsSection: {
    marginBottom: 40,
    height: 150,
  },
  coinsContainer: {
    borderRadius: 12,
    position: "relative",
    overflow: "hidden",
  },
  coinsBg: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  coinsContent: {
    padding: 20,
    zIndex: 1,
  },
  coinsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
    marginTop: 10,
  },
  coinsBalance: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  coinsBalanceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  coinsAmount: {
    marginHorizontal: 8,
  },
  getMoreCoinsButton: {
    backgroundColor: "#5D3208",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    width: 160,
    height: 40,
    flexDirection: "row",
    alignItems: "center",
  },
  getMoreCoinsText: {
    color: "#fff",
    fontSize: 15,
  },
  menuSection: {
    marginTop: 20,
  },
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 20,
  },
  menuItemLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  menuIcon: {
    width: 23,
    height: 23,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 15,
  },
  menuText: {
    color: "#929596",
  },
  logoutText: {
    color: "#FF4444",
  },
});

export default ProfileScreen;
