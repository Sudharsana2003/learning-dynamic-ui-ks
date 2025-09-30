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
import { typography } from "../theme/typography";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types/navigation";
import { UserProfile } from "../types/types";
import { getUserProfile } from "../api/user";
import { AuthContext } from "../../App";
import { usePurchaseToast } from "../hooks/usePurchaseToast";
import { useUserBalance } from "../contexts/UserBalanceContext";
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
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const { signOut } = useContext(AuthContext);
  const [isCoinPurchaseModalVisible, setIsCoinPurchaseModalVisible] =
    useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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

  useEffect(() => {
    fetchUserProfile();
  }, []);

  const fetchUserProfile = async () => {
    try {
      setIsLoading(true);
      const response = await getUserProfile();
      setUserProfile(response.data);
    } catch (error) {
      console.error("Failed to fetch user profile:", error);
      handleError(error, 'fetchUserProfile', {
        showAlert: true,
        fallbackMessage: 'Unable to load your profile. Please try again.',
        retryCallback: () => fetchUserProfile(),
      });
    } finally {
      setIsLoading(false);
    }
  };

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
      "Purchase Successful!",
      `You've successfully purchased ${coinAmount} coins for ${currencySymbol}${price}`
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
      "Logout",
      "Are you sure you want to logout?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            try {
              await signOut();
            } catch (error) {
              console.error("Logout error:", error);
              Alert.alert("Error", "Failed to logout. Please try again.");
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
        Alert.alert("Copied", "ID copied to clipboard");
      }
    } catch (error) {
      Alert.alert("Error", "Failed to copy ID");
    }
  };

  // Show error fallback if profile failed to load
  if (hasError && profileError && !isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <NetworkErrorFallback
          error={profileError}
          onRetry={() => {
            fetchUserProfile();
          }}
          isRetrying={isLoading}
        />
      </SafeAreaView>
    );
  }

  if (isLoading) {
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
                {userProfile?.full_name || "User"}
              </Text>
              <View>
                <Text style={[typography.smallText, styles.userId]}>
                  ID{" "}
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
                  My Coins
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
                    {coinBalance ?? userProfile?.coin_balance ?? 0}
                  </Text>
                  <Text style={[typography.smallText, { color: "#5D3208" }]}>
                    Coins
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.getMoreCoinsButton}
                  onPress={handleGetMoreCoins}
                >
                  <CoinIcon width={20} height={20} />
                  <Text style={[typography.heading2, styles.getMoreCoinsText]}>
                    {" "}
                    Get More Coins
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[typography.smallText, { color: "#5D3208" }]}>
                Current coin balance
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
                Settings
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
                Helps & feedback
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
                Logout
              </Text>
            </View>
            <RightArrow width={6} height={10} stroke="#812020FF" />
          </TouchableOpacity>
        </View>
      </View>

      <CoinPurchaseModal
        isVisible={isCoinPurchaseModalVisible}
        onClose={handleCloseCoinPurchaseModal}
        fetchCallback={fetchUserProfile}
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
