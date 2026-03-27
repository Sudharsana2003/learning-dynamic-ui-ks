import React, { useState, useEffect, useContext, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Clipboard,
  ActivityIndicator,
  Platform,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import GlobalText from '../components/common/GlobalText';
import ThemeSelectionModal from '../components/settingsScreen/ThemeSelectionModal';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import { useTheme } from '../contexts/ThemeContext';
import { ThemePreference } from '../utils/themeUtils';
import { useNavigation } from '@react-navigation/native';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList, TabParamList } from '../types/navigation';
import { AuthContext } from '../contexts/AuthContext';
import { usePurchaseToast } from '../hooks/usePurchaseToast';
import { useUserBalance } from '../contexts/UserBalanceContext';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { usePopup } from '../contexts/PopupContext';
import { showErrorPopup, showSuccessPopup } from '../utils/popupUtils';
import StyledPurchaseSuccessfulToast from '../components/common/StyledPurchaseSuccessfulToast';
import StyledLogoutPopup from '../components/StyledLogoutPopup';
import StyledAuthCheckPopup from '../components/StyledAuthCheckPopup';
import CoinIcon from '../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import DualCoinIcon from '../assets/profilePage/DualCoinIcon.svg';
import SingleCoinIcon from '../assets/profilePage/coin.svg';
import CopyIcon from '../assets/profilePage/CopyIcon.svg';
import SettingsIcon from '../assets/profilePage/Settings.svg';
import QuestionMark from '../assets/profilePage/QuestionMark.svg';
import RightArrow from '../assets/profilePage/RightArrow.svg';
import WalletIcon from '../assets/profilePage/wallet.svg';
import RewardsIcon from '../assets/profilePage/Rewards.svg';
import GiftIcon from '../assets/profilePage/gift.svg';
import LogoutIcon from '../assets/profilePage/logout.svg';
import MyCoinsCardBG from '../assets/profilePage/MyCoinsCardBG.svg';
import AudioLanguageIcon from '../assets/profilePage/globe.svg';
import HistoryIcon from '../assets/profilePage/HistoryIcon.svg';
import CoinPurchaseBottomSheet from '../components/home/CoinPurchaseBottomSheet';
import { useLanguages } from '../contexts/LanguagesContext';
import openExternalLink from '@/utils/externalLinking';
import { getAvailableRewards } from '@/api/rewards';
import { AvailableRewardItem } from '@/types/checkin';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import JoinMembershipCard from '../components/common/JoinMembershipCard';
import PremiumMembershipCard from '../components/common/PremiumMembershipCard';
import { SubscriptionService } from '../services/SubscriptionService';
import { SubscriptionStatus } from '../types/payment';
import { ScrollView } from 'react-native';
import ThemeIcon from '../assets/settingsPage/theme.svg';
import ComingSoonPopup from '../components/common/ComingSoonPopup';

import { useScreenAnalytics, useEngagementAnalytics } from '../hooks/useAnalytics';
import { trackEvent, trackScreenView } from '@/services/posthog';
import { ThemeColors } from '../theme/colors';

type ProfileScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const ProfileScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const { signOut } = useContext(AuthContext);
  const { showPopupWithAutoClose } = usePopup();
  const [isCoinPurchaseModalVisible, setIsCoinPurchaseModalVisible] = useState(false);
  const [isLogoutPopupVisible, setIsLogoutPopupVisible] = useState(false);
  const [isAuthCheckPopupVisible, setIsAuthCheckPopupVisible] = useState(false);
  const [isThemeModalVisible, setIsThemeModalVisible] = useState(false);
  const [isComingSoonPopupVisible, setIsComingSoonPopupVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [remainingRewardCoins, setRemainingRewardCoins] = useState(0);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);

  useFocusEffect(
    React.useCallback(() => {
      getAvailableRewards()
        .then((res) => {
          const rewards: AvailableRewardItem[] = res.data.rewards ?? [];
          const total = rewards
            .filter((r) => r.can_claim)
            .reduce((sum, r) => sum + r.task.coin_reward, 0);
          setRemainingRewardCoins(total);
        })
        .catch(() => {});

      SubscriptionService.getStatus()
        .then(setSubscriptionStatus)
        .catch(() => {});
    }, [])
  );

  // Get cached profile data from UserPreferencesContext (no API call needed)
  const { userProfile, isProfileLoading, selectedLanguage } = useUserPreferences();
  // Get available languages
  const { languages } = useLanguages();

  // Get theme context for dynamic styling
  const { colors, themeMode, setThemeMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Get coin balance from global context (cached, instant display)
  const {
    balance: coinBalance,
    refreshBalance,
    coinSystemEnabled,
    membershipEnabled,
  } = useUserBalance();

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } = usePurchaseToast();

  // Initialize analytics
  useScreenAnalytics('ProfileScreen');

  // Track screen view
  useEffect(() => {
    const trackScreen = async () => {
      if (userProfile) {
        await trackScreenView('Profile', {
          user_id: userProfile.id,
          coin_balance: coinBalance,
          platform: Platform.OS,
        });
      }
    };
    trackScreen();
  }, [userProfile, coinBalance]);

  // Error handling
  const { handleError, error: profileError, hasError } = useErrorHandling('ProfileScreen');

  const handleGetMoreCoins = () => {
    setIsCoinPurchaseModalVisible(true);
  };

  const handleCloseCoinPurchaseModal = () => {
    setIsCoinPurchaseModalVisible(false);
  };

  const handlePurchaseSuccess = (coinAmount: number, price: string, currency: string) => {
    // Show success toast with purchase details
    const currencySymbol = currency === 'INR' ? '₹' : '$';
    showToast(
      t('profile_screen.purchase_successful'),
      t('profile_screen.purchase_successful_message', {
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
    navigation.navigate('SelectLanguageScreen', { fromSettings: true });
  };

  const handleWatchHistory = () => {
    (navigation as any).navigate('My List', { initialTab: 'history' });
  };

  const handleSettings = () => {
    // Navigate to settings screen
    navigation.navigate('SettingsScreen');
  };

  const handleHelpAndFeedback = () => {
    navigation.navigate('HelpAndFeedbackScreen');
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
      await trackEvent('user_logged_out', {
        platform: Platform.OS,
      });

      await signOut();
    } catch (error) {
      const options = showErrorPopup(t('profile_screen.error'), t('profile_screen.logout_error'));
      showPopupWithAutoClose(options);
    }
  };

  const handleCopyId = async () => {
    try {
      if (userProfile?.id) {
        await Clipboard.setString(userProfile.id.toString());
      }
    } catch (error) {
      const options = showErrorPopup(t('profile_screen.error'), t('profile_screen.copy_error'));
      showPopupWithAutoClose(options);
    }
  };

  const handleAuthCheckPopupConfirm = () => {
    setIsAuthCheckPopupVisible(false);
  };

  const handleAuthCheckPopupCancel = () => {
    setIsAuthCheckPopupVisible(false);
  };

  const handleMyWallet = () => {
    navigation.navigate('MyWalletScreen');
  };

  const handleEarnRewards = () => {
    navigation.navigate('RewardsScreen');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBalance(true);
    } catch (error) {
      console.error('[ProfileScreen] Refresh error:', error);
    } finally {
      setRefreshing(false);
    }
  };

  // Show error fallback if profile failed to load
  if (hasError && profileError && !isProfileLoading) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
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
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={true}
          alwaysBounceVertical={true}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.text.primary}
              colors={[colors.text.primary]}
            />
          }
        >
          {/* User Profile Section */}
          <View style={styles.userInfo}>
            <TouchableOpacity
              style={styles.avatarContainer}
              onPress={() =>
                navigation.navigate('ProfilePictureScreen', {
                  imageUri: userProfile?.image || undefined,
                })
              }
              activeOpacity={0.8}
            >
              {userProfile?.image ? (
                <Image source={{ uri: userProfile.image }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <GlobalText style={[typography.heading2, { color: '#000000' }]}>
                    {userProfile?.full_name?.charAt(0).toUpperCase()}
                  </GlobalText>
                </View>
              )}
            </TouchableOpacity>

            {/* Name + ID (RIGHT SIDE) */}
            <View style={styles.userDetails}>
              <GlobalText
                style={[typography.heading2, styles.userName, { color: colors.text.primary }]}
              >
                {userProfile?.full_name || 'Test User'}
              </GlobalText>

              <TouchableOpacity
                style={styles.userIdRow}
                onPress={handleCopyId}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <GlobalText
                  style={[typography.smallText, styles.userId, { color: colors.text.muted }]}
                >
                  ID {userProfile?.id || '000000'}
                </GlobalText>
                <CopyIcon width={scaleSize(12)} height={scaleSize(12)} color={colors.text.muted} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Membership Card */}
          {membershipEnabled &&
            (subscriptionStatus?.has_subscription ? (
              <PremiumMembershipCard
                status={subscriptionStatus}
                onManagePress={() => navigation.navigate('ManageMembershipScreen')}
              />
            ) : (
              <JoinMembershipCard
                discountPercent={16}
                onJoinPress={() => {
                  trackEvent('membership_join_clicked', {
                    source: 'profile_screen',
                    platform: Platform.OS,
                  });
                  navigation.navigate('MembershipList');
                }}
              />
            ))}

          {/* My Coins Section */}
          {coinSystemEnabled && (
            <View style={styles.coinsSection}>
              <View style={styles.coinsContainer}>
                <MyCoinsCardBG width="100%" height={scaleSize(132)} style={styles.coinsBg} />
                <View style={styles.coinsContent}>
                  <View style={styles.coinsHeader}>
                    <GlobalText style={[typography.heading2, { color: '#5D3208' }]}>
                      {t('profile_screen.my_coins')}
                    </GlobalText>
                  </View>
                  <View style={styles.coinsBalance}>
                    <View style={styles.coinsBalanceRow}>
                      <DualCoinIcon width={scaleSize(30)} height={scaleSize(30)} />
                      <GlobalText
                        style={[
                          typography.heading2,
                          { color: '#5D3208', marginHorizontal: scaleSize(5) },
                        ]}
                      >
                        {coinBalance ?? 0}
                      </GlobalText>
                      <GlobalText style={[typography.smallText, { color: '#5D3208' }]}>
                        {t('profile_screen.coins')}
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
                        {t('profile_screen.get_more_coins')}
                      </GlobalText>
                    </TouchableOpacity>
                  </View>
                  <GlobalText
                    style={[
                      typography.smallText,
                      { color: '#5D3208', marginBottom: scaleSize(10) },
                    ]}
                  >
                    {t('profile_screen.current_coin_balance')}
                  </GlobalText>
                </View>
              </View>
            </View>
          )}

          {/* Menu Options */}
          <View style={styles.menuSection}>
            <TouchableOpacity style={styles.menuItem} onPress={handleWatchHistory}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <HistoryIcon
                    width={scaleSize(24)}
                    height={scaleSize(24)}
                    color={colors.icon.primary}
                  />
                </View>
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {t('my_list_screen.watch_history_tab')}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke={colors.icon.primary}
              />
            </TouchableOpacity>

            {/* My Wallet */}
            {coinSystemEnabled && (
              <TouchableOpacity style={styles.menuItem} onPress={handleMyWallet}>
                <View style={styles.menuItemLeft}>
                  <View style={styles.menuIcon}>
                    <WalletIcon
                      width={scaleSize(24)}
                      height={scaleSize(24)}
                      color={colors.icon.primary}
                    />
                  </View>

                  <GlobalText
                    style={[typography.bodyText, styles.menuText, { color: colors.text.primary }]}
                  >
                    {t('profile_screen.my_wallet')}
                  </GlobalText>
                </View>

                {/* Right side: balance + coin + arrow */}
                <View style={styles.walletRight}>
                  <View style={styles.walletBalance}>
                    <GlobalText style={[styles.walletAmount, { color: colors.text.primary }]}>
                      {coinBalance}
                    </GlobalText>

                    <SingleCoinIcon
                      width={scaleSize(17)}
                      height={scaleSize(17)}
                      color={colors.icon.accent}
                    />
                  </View>

                  <RightArrow
                    width={scaleSize(6)}
                    height={scaleSize(10)}
                    stroke={colors.icon.primary}
                  />
                </View>
              </TouchableOpacity>
            )}

            {/* Earn Rewards */}
            {coinSystemEnabled && (
              <TouchableOpacity style={styles.menuItem} onPress={handleEarnRewards}>
                <View style={styles.menuItemLeft}>
                  <View style={styles.menuIcon}>
                    <RewardsIcon
                      width={scaleSize(24)}
                      height={scaleSize(24)}
                      color={colors.text.primary}
                    />
                  </View>
                  <GlobalText style={[typography.bodyText, styles.menuText]}>
                    {t('profile_screen.earn_rewards')}
                  </GlobalText>
                </View>

                <View style={styles.earnRewardsRight}>
                  {remainingRewardCoins > 0 && (
                    <>
                      <View style={styles.rewardsBadge}>
                        <GlobalText style={styles.rewardsBadgeText}>
                          +{remainingRewardCoins}
                        </GlobalText>
                      </View>

                      <GiftIcon width={scaleSize(24)} height={scaleSize(24)} />
                    </>
                  )}
                  <RightArrow
                    width={scaleSize(6)}
                    height={scaleSize(10)}
                    stroke={colors.icon.primary}
                  />
                </View>
              </TouchableOpacity>
            )}

            {languages.length > 1 && (
              <TouchableOpacity style={styles.menuItem} onPress={handleAudioLanguagePress}>
                <View style={styles.menuItemLeft}>
                  <View style={styles.menuIcon}>
                    <AudioLanguageIcon
                      width={scaleSize(24)}
                      height={scaleSize(24)}
                      color={colors.icon.primary}
                    />
                  </View>
                  <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                    {t('settings_modal.audio_language')}
                  </GlobalText>
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: scaleSize(8),
                  }}
                >
                  <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                    {languages.find((l) => l.code === selectedLanguage)?.name ||
                      selectedLanguage.toUpperCase()}
                  </GlobalText>
                  <RightArrow
                    width={scaleSize(6)}
                    height={scaleSize(10)}
                    stroke={colors.icon.primary}
                  />
                </View>
              </TouchableOpacity>
            )}

            {/* Theme Selection - Temporary disabled (Theme works in progress)*/}

            {/* <TouchableOpacity style={styles.menuItem} onPress={() => setIsThemeModalVisible(true)}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <ThemeIcon
                    width={scaleSize(24)}
                    height={scaleSize(24)}
                    color={colors.icon.primary}
                  />
                </View>
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {t('settings_screen.theme', 'Theme')}
                </GlobalText>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: scaleSize(8) }}>
                <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                  {themeMode === 'dark'
                    ? t('settings_screen.theme_dark', 'Dark')
                    : t('settings_screen.theme_light', 'Light')}
                </GlobalText>
                <RightArrow
                  width={scaleSize(6)}
                  height={scaleSize(10)}
                  stroke={colors.icon.primary}
                />
              </View>
            </TouchableOpacity> */}

            <TouchableOpacity style={styles.menuItem} onPress={handleSettings}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <SettingsIcon
                    width={scaleSize(24)}
                    height={scaleSize(24)}
                    color={colors.icon.primary}
                  />
                </View>
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {t('profile_screen.settings')}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke={colors.icon.primary}
              />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={handleHelpAndFeedback}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <QuestionMark
                    width={scaleSize(24)}
                    height={scaleSize(24)}
                    color={colors.icon.primary}
                  />
                </View>
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {t('profile_screen.help_feedback')}
                </GlobalText>
              </View>
              <RightArrow
                width={scaleSize(6)}
                height={scaleSize(10)}
                stroke={colors.icon.primary}
              />
            </TouchableOpacity>

            <TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIcon}>
                  <LogoutIcon width={scaleSize(18)} height={scaleSize(18)} />
                </View>
                <GlobalText style={[typography.bodyText, { color: colors.status.error }]}>
                  {t('profile_screen.logout')}
                </GlobalText>
              </View>
            </TouchableOpacity>
          </View>
        </ScrollView>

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

        {/* Theme Selection Modal */}
        <ThemeSelectionModal
          visible={isThemeModalVisible}
          onClose={() => setIsThemeModalVisible(false)}
          selectedTheme={themeMode as ThemePreference}
          onSelectTheme={(theme) => setThemeMode(theme)}
        />

        {/* Styled Auth Check Popup */}
        <StyledAuthCheckPopup
          isVisible={isAuthCheckPopupVisible}
          title={t('profile_screen.profile_error')}
          message={t('profile_screen.profile_error_message')}
          confirmButtonText={t('common.ok')}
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

        {/* Coming Soon Popup */}
        <ComingSoonPopup
          visible={isComingSoonPopupVisible}
          message={t('common.coming_soon_popup.message')}
          onClose={() => setIsComingSoonPopupVisible(false)}
        />
      </SafeAreaView>
    </ErrorBoundary>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    content: {
      paddingHorizontal: scaleSize(20),
      paddingTop: scaleSize(20),
      paddingBottom: scaleSize(40),
      gap: scaleSize(32),
    },
    userInfo: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    avatarContainer: {
      width: scaleSize(43),
      height: scaleSize(43),
      borderRadius: scaleSize(43),
      borderWidth: scaleSize(2),
      borderColor: '#FFFFFF',
      backgroundColor: '#BDBDBD',
      overflow: 'hidden',
      marginRight: scaleSize(12),
    },
    avatarImage: {
      width: '100%',
      height: '100%',
      backgroundColor: '#666',
    },
    avatarPlaceholder: {
      width: '100%',
      height: '100%',
      backgroundColor: '#F5F5F5',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: scaleSize(2),
      borderColor: '#FFFFFF',
    },
    userDetails: {
      flex: 1,
      justifyContent: 'flex-start',
    },
    userName: {
      width: scaleSize(310),
      height: scaleSize(23),
      fontSize: scaleFontSize(18),
      lineHeight: scaleFontSize(23),
      color: '#FFFFFF',
      marginBottom: scaleSize(4),
      includeFontPadding: false,
      textAlignVertical: 'center',
    },

    userId: {
      flexShrink: 1,
      fontSize: scaleFontSize(14),
      lineHeight: scaleFontSize(19),
      color: '#929596',
      includeFontPadding: false,
      textAlignVertical: 'center',
    },

    chevronButton: {
      padding: scaleSize(5),
      color: '#FFFFFF',
    },
    coinsSection: {
      height: scaleSize(130),
    },
    coinsContainer: {
      borderRadius: scaleSize(12),
      position: 'relative',
      overflow: 'hidden',
    },
    coinsBg: {
      position: 'absolute',
    },
    coinsContent: {
      padding: scaleSize(20),
      zIndex: 1,
    },
    coinsHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: scaleSize(5),
    },
    coinsBalance: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: scaleSize(8),
    },
    coinsBalanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    coinsAmount: {
      marginHorizontal: scaleSize(8),
    },
    getMoreCoinsButton: {
      backgroundColor: '#5D3208',
      borderRadius: scaleSize(10),
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(8),
      minWidth: scaleSize(140),
      maxWidth: scaleSize(180),
      minHeight: scaleSize(40),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      gap: scaleSize(8),
    },
    getMoreCoinsText: {
      color: '#fff',
      fontSize: scaleFontSize(15),
      textAlign: 'center',
      flexShrink: 1,
    },
    menuSection: {
      gap: scaleSize(24),
    },
    menuItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    menuItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    menuIcon: {
      width: scaleSize(23),
      height: scaleSize(23),
      borderRadius: scaleSize(12),
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: scaleSize(15),
      color: '#FFFFFF',
    },
    menuText: {
      color: colors.text.primary,
    },
    logoutText: {
      color: '#F55555', // Match the red color from logout.svg
    },
    earnRewardsRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
    },

    rewardsBadge: {
      height: scaleSize(16),
      paddingHorizontal: scaleSize(10),
      borderRadius: scaleSize(10),
      backgroundColor: '#FF3B30',
      justifyContent: 'center',
      alignItems: 'center',
    },

    rewardsBadgeText: {
      color: '#FFFFFF',
      fontSize: scaleFontSize(10),
      fontWeight: '500',
      lineHeight: scaleFontSize(10),
      fontFamily: 'Roboto',
      textAlign: 'center',
    },

    walletRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
    },

    walletBalance: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(4), // exact spec
      height: scaleSize(19),
    },

    walletAmount: {
      fontFamily: 'Roboto',
      fontSize: scaleFontSize(16),
      fontWeight: '400',
      lineHeight: scaleFontSize(16),
      color: colors.text.primary,
      textAlign: 'center',
    },
    userIdRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(6),
    },
  });

export default ProfileScreen;
