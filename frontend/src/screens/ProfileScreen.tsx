import React, { useState, useEffect, useContext } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Image,
  Clipboard,
  ActivityIndicator,
  Platform,
} from "react-native";
import GlobalText from "../components/common/GlobalText";
import { useTranslation } from "react-i18next";
import { typography } from "../theme/typography";
import { useNavigation } from "@react-navigation/native";
import { scaleSize, scaleFontSize } from "../utils/responsiveUtils";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList, TabParamList } from "../types/navigation";
import { AuthContext } from "../../App";
import { usePurchaseToast } from "../hooks/usePurchaseToast";
import { useUserBalance } from "../contexts/UserBalanceContext";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { usePopup } from "../contexts/PopupContext";
import { showErrorPopup, showSuccessPopup } from "../utils/popupUtils";
import StyledPurchaseSuccessfulToast from "../components/common/StyledPurchaseSuccessfulToast";
import StyledLogoutPopup from "../components/StyledLogoutPopup";
import StyledAuthCheckPopup from "../components/StyledAuthCheckPopup";
import Logo from "../assets/topBar/Logo.svg";
import CoinIcon from "../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import DualCoinIcon from "../assets/profilePage/DualCoinIcon.svg";
import CopyIcon from "../assets/profilePage/CopyIcon.svg";
import SettingsIcon from "../assets/profilePage/Settings.svg";
import QuestionMark from "../assets/profilePage/QuestionMark.svg";
import RightArrow from "../assets/profilePage/RightArrow.svg";
import LogoutIcon from "../assets/profilePage/logout.svg";
import MyCoinsCardBG from "../assets/profilePage/MyCoinsCardBG.svg";
import AudioLanguageIcon from "../assets/profilePage/AudioLanguageIcon.svg";
import HistoryIcon from "../assets/profilePage/HistoryIcon.svg";
import CoinPurchaseBottomSheet from "../components/home/CoinPurchaseBottomSheet";
import { useLanguages } from "../contexts/LanguagesContext";
import openExternalLink from "@/utils/externalLinking";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";
import {
  useScreenAnalytics,
  useEngagementAnalytics,
} from "../hooks/useAnalytics";
import { trackEvent, trackScreenView } from "@/services/posthog";

type ProfileScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const ProfileScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const { signOut } = useContext(AuthContext);
  const { showPopupWithAutoClose } = usePopup();
  const [isCoinPurchaseModalVisible, setIsCoinPurchaseModalVisible] =
    useState(false);
  const [isLogoutPopupVisible, setIsLogoutPopupVisible] = useState(false);
  const [isAuthCheckPopupVisible, setIsAuthCheckPopupVisible] = useState(false);

  // Get cached profile data from UserPreferencesContext (no API call needed)
  const { userProfile, isProfileLoading, selectedLanguage } =
    useUserPreferences();
  // Get available languages
  const { languages } = useLanguages();

  // Get coin balance from global context (cached, instant display)
  const { balance: coinBalance, refreshBalance } = useUserBalance();

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } =
    usePurchaseToast();

  // Initialize analytics
  useScreenAnalytics("ProfileScreen");

  // Track screen view
  useEffect(() => {
    const trackScreen = async () => {
      if (userProfile) {
        await trackScreenView("Profile", {
          user_id: userProfile.id,
          coin_balance: coinBalance,
          platform: Platform.OS,
        });
      }
    };
    trackScreen();
  }, [userProfile, coinBalance]);

  // Error handling
  const {
    handleError,
    error: profileError,
    hasError,
  } = useErrorHandling("ProfileScreen");

  const handleGetMoreCoins = () => {
    setIsCoinPurchaseModalVisible(true);
  };

  const handleCloseCoinPurchaseModal = () => {
    setIsCoinPurchaseModalVisible(false);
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

  const handleAudioLanguagePress = () => {
    navigation.navigate("SelectLanguageScreen", { fromSettings: true });
  };

  const handleWatchHistory = () => {
    (navigation as any).navigate("My List", { initialTab: "history" });
  };

  const handleSettings = () => {
    // Navigate to settings screen
    navigation.navigate("SettingsScreen");
  };

  const handleHelpAndFeedback = () => {
     openExternalLink(
      "https://calm-forest-0dc84d200.1.azurestaticapps.net/help"
    );
    // Disabled intentionally, Below route can be used to navigate to Help screen
    // navigation.navigate("HelpAndFeedbackScreen");
  };

  const handleLogout = () => {
    setIsLogoutPopupVisible(true);
  };

  const handleLogoutCancel = () => {
    setIsLogoutPopupVisible(false);
  };

  const handleLogoutConfirm = async () => {
    setIsLogoutPopupVisible(false);
    try {
      // Track logout
      await trackEvent("user_logged_out", {
        platform: Platform.OS,
      });

      await signOut();
    } catch (error) {
      const options = showErrorPopup(
        t("profile_screen.error"),
        t("profile_screen.logout_error")
      );
      showPopupWithAutoClose(options);
    }
  };

  const handleCopyId = async () => {
    try {
      if (userProfile?.id) {
        await Clipboard.setString(userProfile.id.toString());
      }
    } catch (error) {
      const options = showErrorPopup(
        t("profile_screen.error"),
        t("profile_screen.copy_error")
      );
      showPopupWithAutoClose(options);
    }
  };

  const handleAuthCheckPopupConfirm = () => {
    setIsAuthCheckPopupVisible(false);
  };

  const handleAuthCheckPopupCancel = () => {
    setIsAuthCheckPopupVisible(false);
  };

  // Show error fallback if profile failed to load
  if (hasError && profileError && !isProfileLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <NetworkErrorFallback
          error={profileError}
          onRetry={() => {
            // Profile error would be from AuthSync, so show styled popup
            setIsAuthCheckPopupVisible(true);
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
        <View style={styles.logoContainer}>
          <Logo width={scaleSize(26)} height={scaleSize(36)} />
        </View>
        <View style={styles.content}>
          {/* Logo */}

          {/* User Profile Section */}
          <View>
            <View style={styles.userInfo}>
              <View style={styles.avatarContainer}>
                {userProfile?.image ? (
                  <Image
                    source={{ uri: userProfile.image }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <GlobalText
                      style={[typography.heading2, { color: "#000000" }]}
                    >
                      {userProfile?.full_name?.charAt(0).toUpperCase()}
                    </GlobalText>
                  </View>
                )}
              </View>
              <View style={styles.userDetails}>
                <GlobalText style={[typography.heading2, styles.userName]}>
                  {userProfile?.full_name ||
                    t("profile_screen.default_user_name")}
                </GlobalText>
                <View>
                  <GlobalText style={[typography.smallText, styles.userId]}>
                    {t("profile_screen.id_label")}{" "}
                    <GlobalText onPress={handleCopyId}>
                      {userProfile?.id || "000000"}{" "}
                      <CopyIcon width={scaleSize(12)} height={scaleSize(12)} />
                    </GlobalText>
                  </GlobalText>
                </View>
              </View>
            </View>
          </View>

          {/* My Coins Section */}
          <View style={styles.coinsSection}>
            <View style={styles.coinsContainer}>
              <MyCoinsCardBG
                width="100%"
                height={scaleSize(150)}
                style={styles.coinsBg}
              />
              <View style={styles.coinsContent}>
                <View style={styles.coinsHeader}>
                  <GlobalText
                    style={[typography.heading2, { color: "#5D3208" }]}
                  >
                    {t("profile_screen.my_coins")}
                  </GlobalText>
                </View>
                <View style={styles.coinsBalance}>
                  <View style={styles.coinsBalanceRow}>
                    <DualCoinIcon
                      width={scaleSize(30)}
                      height={scaleSize(30)}
                    />
                    <GlobalText
                      style={[
                        typography.heading2,
                        { color: "#5D3208", marginHorizontal: scaleSize(5) },
                      ]}
                    >
                      {coinBalance ?? 0}
                    </GlobalText>
                    <GlobalText
                      style={[typography.smallText, { color: "#5D3208" }]}
                    >
                      {t("profile_screen.coins")}
                    </GlobalText>
                  </View>
                  <TouchableOpacity
                    style={styles.getMoreCoinsButton}
                    onPress={handleGetMoreCoins}
                  >
                    <CoinIcon width={scaleSize(20)} height={scaleSize(20)} />
                    <GlobalText
                      style={[typography.heading2, styles.getMoreCoinsText]}
                      adjustsFontSizeToFit
                      numberOfLines={1}
                    >
                      {t("profile_screen.get_more_coins")}
                    </GlobalText>
                  </TouchableOpacity>
                </View>
                <GlobalText
                  style={[
                    typography.smallText,
                    { color: "#5D3208", marginBottom: scaleSize(10) },
                  ]}
                >
                  {t("profile_screen.current_coin_balance")}
                </GlobalText>
              </View>
            </View>
          </View>

          {/* Menu Options */}
          <View style={styles.menuSection}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleWatchHistory}
            >
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <HistoryIcon width={scaleSize(24)} height={scaleSize(24)} />
                </View>
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t("my_list_screen.watch_history_tab")}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke="#FFFFFF"
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleAudioLanguagePress}
            >
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <AudioLanguageIcon
                    width={scaleSize(24)}
                    height={scaleSize(24)}
                  />
                </View>
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t("settings_modal.audio_language")}
                </GlobalText>
              </View>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: scaleSize(8),
                }}
              >
                <GlobalText style={[typography.bodyText, { color: "#666" }]}>
                  {languages.find((l) => l.code === selectedLanguage)?.name ||
                    selectedLanguage.toUpperCase()}
                </GlobalText>
                <RightArrow
                  width={scaleSize(6)}
                  height={scaleSize(10)}
                  stroke="#FFFFFF"
                />
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={handleSettings}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <SettingsIcon width={scaleSize(24)} height={scaleSize(24)} />
                </View>
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t("profile_screen.settings")}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke="#FFFFFF"
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleHelpAndFeedback}
            >
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <QuestionMark width={scaleSize(24)} height={scaleSize(24)} />
                </View>
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t("profile_screen.help_feedback")}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke="#FFFFFF"
              />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <LogoutIcon width={scaleSize(18)} height={scaleSize(18)} />
                </View>
                <GlobalText style={[typography.bodyText, styles.logoutText]}>
                  {t("profile_screen.logout")}
                </GlobalText>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        <CoinPurchaseBottomSheet
          isVisible={isCoinPurchaseModalVisible}
          onClose={handleCloseCoinPurchaseModal}
          fetchCallback={refreshBalance}
          onPurchaseSuccess={handlePurchaseSuccess}
        />

        {/* Styled Logout Popup */}
        <StyledLogoutPopup
          isVisible={isLogoutPopupVisible}
          onCancel={handleLogoutCancel}
          onLogout={handleLogoutConfirm}
        />

        {/* Styled Auth Check Popup */}
        <StyledAuthCheckPopup
          isVisible={isAuthCheckPopupVisible}
          title={t("profile_screen.profile_error")}
          message={t("profile_screen.profile_error_message")}
          confirmButtonText={t("common.ok")}
          cancelButtonText=""
          onConfirm={handleAuthCheckPopupConfirm}
          onCancel={handleAuthCheckPopupCancel}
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
    backgroundColor: "#0f0f0f",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    flex: 1,
    paddingHorizontal: scaleSize(20),
    paddingTop: scaleSize(20),
    gap: scaleSize(32),
  },
  logoContainer: {
    alignSelf: "flex-start",
    paddingRight: scaleSize(24),
    paddingLeft: scaleSize(24),
    paddingTop: scaleSize(24),
  },
  userInfo: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarContainer: {
    width: scaleSize(50),
    height: scaleSize(50),
    borderRadius: scaleSize(25),
    overflow: "hidden",
    marginRight: scaleSize(15),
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
    borderWidth: scaleSize(2),
    borderColor: "#FFFFFF",
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    marginBottom: scaleSize(4),
  },
  userId: {
    color: "#929596",
  },
  chevronButton: {
    padding: scaleSize(5),
    color: "#FFFFFF",
  },
  coinsSection: {
    height: scaleSize(150),
  },
  coinsContainer: {
    borderRadius: scaleSize(12),
    position: "relative",
    overflow: "hidden",
  },
  coinsBg: {
    position: "absolute",
  },
  coinsContent: {
    padding: scaleSize(20),
    zIndex: 1,
  },
  coinsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: scaleSize(5),
  },
  coinsBalance: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: scaleSize(8),
  },
  coinsBalanceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  coinsAmount: {
    marginHorizontal: scaleSize(8),
  },
  getMoreCoinsButton: {
    backgroundColor: "#5D3208",
    borderRadius: scaleSize(10),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(8),
    minWidth: scaleSize(140),
    maxWidth: scaleSize(180),
    minHeight: scaleSize(40),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    gap: scaleSize(8),
  },
  getMoreCoinsText: {
    color: "#fff",
    fontSize: scaleFontSize(15),
    textAlign: "center",
    flexShrink: 1,
  },
  menuSection: {
    gap: scaleSize(32),
  },
  menuItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  menuItemLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  menuIcon: {
    width: scaleSize(23),
    height: scaleSize(23),
    borderRadius: scaleSize(12),
    justifyContent: "center",
    alignItems: "center",
    marginRight: scaleSize(15),
    color: "#FFFFFF",
  },
  menuText: {
    color: "#FFFFFF",
  },
  logoutText: {
    color: "#F55555", // Match the red color from logout.svg
  },
});

export default ProfileScreen;
