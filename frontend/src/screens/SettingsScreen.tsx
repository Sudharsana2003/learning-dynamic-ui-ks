import React, { useState, useEffect, useMemo, useContext, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Switch,
  Platform,
  TouchableOpacity,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import GlobalText from '../components/common/GlobalText';
import { useNavigation } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import RightArrow from '../assets/profilePage/RightArrow.svg';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import BackButton from '@/components/StyledBackButton';
import NotificationIcon from '@/assets/settingsPage/notification.svg';
import LanguageIcon from '@/assets/settingsPage/globe.svg';
import ThemeIcon from '@/assets/settingsPage/theme.svg';
import DocumentIcon from '@/assets/settingsPage/document.svg';
import PrivacyIcon from '@/assets/settingsPage/privacyPolicy.svg';
import DeleteIcon from '@/assets/settingsPage/delete.svg';
import CacheIcon from '@/assets/settingsPage/clearCache.svg';
import AutoScrollIcon from '@/assets/settingsPage/autoscroll.svg';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { useLanguages } from '../contexts/LanguagesContext';
import { useTheme } from '../contexts/ThemeContext';
import AppLanguageSelectionModal from '@/components/settings/AppLanguageSelectionModal';
import { getSystemLanguageCode } from '@/utils/systemLanguage';
import openExternalLink from '@/utils/externalLinking';
import { getCachedCacheSize, clearAllCache, performCacheCleanup } from '@/utils/cacheManager';
import {
  getNotificationPreference,
  setNotificationPreference,
  toggleNotificationPreference,
  getNotificationPreferenceFromServer,
} from '@/utils/notificationPreferences';
import { getPremiumIconEnabled, setPremiumIcon } from '@/utils/appIconPreferences';
import { SubscriptionService } from '../services/SubscriptionService';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { trackEvent, trackScreenView } from '@/services/posthog';
import { ThemePreference, getThemeDisplayName } from '@/utils/themeUtils';
import Constants from 'expo-constants';
import { ThemeColors } from '../theme/colors';

import ClearCacheModal from '@/components/settingsScreen/ClearCacheModal';
import DeleteAccountModal from '@/components/settingsScreen/DeleteAccountModal';
import PremiumIconModal from '@/components/settingsScreen/PremiumIconModal';
import ThemeSelectionModal from '@/components/settingsScreen/ThemeSelectionModal';
import NotificationEnableModal from '@/components/rewards/NotificationEnableModal';
import { useMultiTap } from '../hooks/useMultiTap';
import { useEnvironmentSwitch } from '../contexts/EnvironmentSwitchContext';
import EnvironmentSwitchSheet from '../components/EnvironmentSwitchSheet';
import { AuthContext } from '../contexts/AuthContext';
type SettingsScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

const SettingsScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<SettingsScreenNavigationProp>();
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean | null>(null);
  const [systemNotificationPermission, setSystemNotificationPermission] = useState<boolean>(true);
  const [notificationEnableModalVisible, setNotificationEnableModalVisible] = useState(false);
  // Tracks that user intended to enable notifications but was blocked by system permission denial
  const pendingNotificationEnableRef = useRef(false);
  const [clearCacheModalVisible, setClearCacheModalVisible] = useState(false);
  const [deleteAccountModalVisible, setDeleteAccountModalVisible] = useState(false);
  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [cacheSize, setCacheSize] = useState<string>('568 MB');
  const [appLanguageModalVisible, setAppLanguageModalVisible] = useState(false);
  const [envSheetVisible, setEnvSheetVisible] = useState(false);
  const { environment, setEnvironment } = useEnvironmentSwitch();
  const { signOut } = useContext(AuthContext);

  const handleVersionTap = useMultiTap({
    targetTaps: 5,
    intervalMs: 3000,
    onComplete: () => setEnvSheetVisible(true),
  });

  const handleEnvironmentChange = async (env: typeof environment) => {
    await setEnvironment(env);
    await signOut();
  };
  const [premiumIconEnabled, setPremiumIconEnabled] = useState(false);
  const [premiumIconModalVisible, setPremiumIconModalVisible] = useState(false);
  const [premiumIconPendingValue, setPremiumIconPendingValue] = useState(false);
  const [hasSubscription, setHasSubscription] = useState(false);

  // Get cached language data from contexts
  const {
    appUiLanguage,
    setAppUiLanguage,
    translationLanguages,
    userProfile,
    autoScrollEnabled,
    setAutoScrollEnabled,
  } = useUserPreferences();
  const { languages } = useLanguages();
  const { themeMode, setThemeMode, colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Get system language info
  const systemLangCode = getSystemLanguageCode();
  const isSystemSupported =
    systemLangCode === 'en' || translationLanguages.some((lang) => lang.code === systemLangCode);
  const systemLanguageName =
    translationLanguages.find((lang) => lang.code === systemLangCode)?.name || 'English';

  const systemDefaultSettingsDisplayName = `System Default (${systemLanguageName})`;

  const systemDefaultModalDisplayName = `System Default (Using ${systemLanguageName})`;

  // Get display name for current app language in Settings
  const getAppLanguageDisplayName = () => {
    if (appUiLanguage === null || appUiLanguage === 'system_default') {
      return systemDefaultSettingsDisplayName;
    }
    return (
      translationLanguages.find((l) => l.code === appUiLanguage)?.name ||
      appUiLanguage.toUpperCase()
    );
  };

  const handleAppLanguagePress = () => {
    setAppLanguageModalVisible(true);
  };
  //function to open theme selection modal
  const handleThemePress = () => {
    setThemeModalVisible(true);
  };
  //function to update user theme preference
  const handleThemeSelect = async (theme: ThemePreference) => {
    const previousTheme = themeMode;
    try {
      await setThemeMode(theme);
      await trackEvent('theme_changed', {
        previous_theme: previousTheme,
        new_theme: theme,
        platform: Platform.OS,
      });
    } catch (error) {
      console.error('Error updating theme:', error);
    }
  };

  const handleAppLanguageSelect = async (languageCode: string | null) => {
    try {
      await setAppUiLanguage(languageCode);
      await trackEvent('app_language_changed_from_settings', {
        new_language: languageCode === null ? 'system_default' : languageCode,
        platform: Platform.OS,
      });
    } catch (error) {
      console.error('Error updating app language:', error);
    }
  };

  // Initialize error handling
  const { handleError, error: settingsError, hasError, clearError } = useErrorHandling();

  // Load subscription status and persisted icon preference
  useEffect(() => {
    const loadPremiumState = async () => {
      const [iconEnabled, subscribed] = await Promise.all([
        getPremiumIconEnabled(),
        SubscriptionService.hasActiveSubscription(),
      ]);
      setPremiumIconEnabled(iconEnabled);
      setHasSubscription(subscribed);
    };
    loadPremiumState();
  }, []);

  // Check system permission once on mount — sets initial state for the warning hint and enable guard.
  // We intentionally do NOT re-check on every foreground event: unconditional setState on AppState
  // 'active' triggers a SettingsScreen re-render which React Navigation propagates upward, causing
  // a visible full-screen repaint ("app refresh"). The hint will reflect the correct state the next
  // time the user opens Settings, which is acceptable.
  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then(({ status }) => setSystemNotificationPermission(status === 'granted'))
      .catch(() => {}); // Leave default true on error
  }, []);

  // AppState listener: ONLY handles completing a pending enable intent (user went to system settings
  // to grant permission). No unconditional setState here to avoid triggering a full repaint.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextState) => {
      if (nextState !== 'active' || !pendingNotificationEnableRef.current) return;

      const { status } = await Notifications.getPermissionsAsync().catch(() => ({
        status: 'undetermined' as const,
      }));
      const granted = status === 'granted';

      if (granted) {
        pendingNotificationEnableRef.current = false;
        setSystemNotificationPermission(true);
        setNotificationsEnabled(true);
        try {
          await toggleNotificationPreference(true);
        } catch {
          // Don't revert — UI reflects correct state; server syncs next session
        }
      }
    });

    return () => subscription.remove();
  }, []);

  // Load cache size and notification preference on component mount
  useEffect(() => {
    loadCacheSize();
    loadNotificationPreference();
    performCacheCleanup().catch(() => {}); // Silent fail
  }, []);

  // Track screen view
  useEffect(() => {
    const trackScreen = async () => {
      await trackScreenView('Settings', {
        notifications_enabled: notificationsEnabled,
        current_app_language: appUiLanguage === null ? 'system_default' : appUiLanguage,
        cache_size: cacheSize,
        platform: Platform.OS,
      });
    };
    trackScreen();
  }, []);

  const loadCacheSize = async (forceRefresh = false) => {
    try {
      // Use cached version with 10-minute TTL (industry-standard for non-critical data)
      const size = await getCachedCacheSize(forceRefresh);
      setCacheSize(size);
    } catch (error) {
      setCacheSize('0 MB');
      handleError(error, 'SettingsScreen.loadCacheSize', {
        showAlert: false, // Silent failure - show 0 MB
      });
    }
  };

  const loadNotificationPreference = async () => {
    try {
      // First try to get from local storage
      const enabled = await getNotificationPreference();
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
        handleError(serverError, 'SettingsScreen.syncNotificationPreference', {
          showAlert: false, // Silent failure - use local preference
        });
      }
    } catch (error) {
      setNotificationsEnabled(true); // Default to enabled
      handleError(error, 'SettingsScreen.loadNotificationPreference', {
        showAlert: false, // Silent failure - default to enabled
      });
    }
  };

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleNotificationToggle = async (value: boolean) => {
    // If user tries to enable but system permission is denied, redirect to settings
    if (value && !systemNotificationPermission) {
      pendingNotificationEnableRef.current = true;
      setNotificationEnableModalVisible(true);
      return;
    }

    const previousValue = notificationsEnabled;
    setNotificationsEnabled(value);
    try {
      const result = await toggleNotificationPreference(value);
      // API call succeeded

      // Track notification preference change
      await trackEvent('notification_preference_changed', {
        enabled: value,
        previous_value: previousValue,
        platform: Platform.OS,
      });
    } catch (error) {
      // API call failed - revert UI state
      setNotificationsEnabled(previousValue);
      handleError(error, 'SettingsScreen.handleNotificationToggle', {
        showAlert: true,
        fallbackMessage: 'Failed to update notification preference. Please try again.',
        retryCallback: () => handleNotificationToggle(value),
      });
    }
  };

  const handlePremiumIconToggle = (value: boolean) => {
    if (Platform.OS === 'android') {
      setPremiumIconPendingValue(value);
      setPremiumIconModalVisible(true);
    } else {
      applyPremiumIcon(value);
    }
  };

  const applyPremiumIcon = async (value: boolean) => {
    const previous = premiumIconEnabled;
    setPremiumIconEnabled(value);
    try {
      await setPremiumIcon(value);
      await trackEvent('premium_icon_toggled', { enabled: value, platform: Platform.OS });
    } catch {
      setPremiumIconEnabled(previous);
    }
  };

  const handleClearCachePress = () => {
    setClearCacheModalVisible(true);
  };

  const handleTermsPress = () => {
    openExternalLink('https://kadhaishorts.com/terms');
  };

  const handlePrivacyPress = () => {
    openExternalLink('https://kadhaishorts.com/privacy');
  };

  const handleDeleteAccountPress = () => {
    setDeleteAccountModalVisible(true);
  };

  const handleClearCacheConfirm = async () => {
    const previousCacheSize = cacheSize;
    try {
      await clearAllCache(); // This also invalidates the cache size cache
      await loadCacheSize(true); // Force refresh cache size display after clearing

      // Track cache clearing
      await trackEvent('cache_cleared', {
        previous_size: previousCacheSize,
        platform: Platform.OS,
      });
    } catch (error) {
      handleError(error, 'SettingsScreen.handleClearCacheConfirm', {
        showAlert: true,
        fallbackMessage: 'Failed to clear cache. Please try again.',
        retryCallback: handleClearCacheConfirm,
      });
    }
  };

  // Show error fallback if critical settings fail to load
  if (hasError && settingsError) {
    return (
      <SafeAreaView style={styles.body} edges={['left', 'right']}>
        <View style={styles.header}>
          <BackButton
            onPress={handleGoBack}
            color="#FFFFFF"
            label={t('settings_screen.title')}
            labelStyle={styles.headerTitle}
          />
        </View>
        <NetworkErrorFallback
          error={settingsError}
          onRetry={() => {
            clearError();
            // Retry loading settings
            loadCacheSize();
            loadNotificationPreference();
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.body} edges={['left', 'right']}>
        <View style={styles.header}>
          <BackButton
            onPress={handleGoBack}
            color={colors.text.primary}
            label={t('settings_screen.title')}
            labelStyle={styles.headerTitle}
          />
        </View>
        <View style={styles.menuContainer}>
          <View style={styles.menuItem}>
            <View style={styles.menuItemText}>
              <NotificationIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.notification')}
              </GlobalText>
            </View>
            <View style={styles.switchContainer}>
              <Switch
                value={systemNotificationPermission && (notificationsEnabled ?? true)}
                onValueChange={handleNotificationToggle}
                trackColor={{
                  false: '#929596',
                  true: colors.brand.primary,
                }}
                thumbColor={notificationsEnabled ? '#FFFFFF' : '#f4f3f4'}
              />
            </View>
          </View>

          {/* Premium App Icon — only for subscribers */}
          {hasSubscription && (
            <View style={styles.menuItem}>
              <View style={styles.menuItemText}>
                <ThemeIcon color={colors.text.primary} />
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t('settings_screen.premium_icon', 'Premium App Icon')}
                </GlobalText>
              </View>
              <View style={styles.switchContainer}>
                <Switch
                  value={premiumIconEnabled}
                  onValueChange={handlePremiumIconToggle}
                  trackColor={{ false: '#C9A84C', true: colors.brand.primary }}
                  thumbColor={premiumIconEnabled ? '#FFFFFF' : '#f4f3f4'}
                />
              </View>
            </View>
          )}

          {/* Auto Play Next Episode toggle */}
          <View style={styles.menuItem}>
            <View style={styles.menuItemText}>
              <AutoScrollIcon color={colors.text.primary} width={24} height={24} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.auto_scroll', 'Auto Scroll')}
              </GlobalText>
            </View>
            <View style={styles.switchContainer}>
              <Switch
                value={autoScrollEnabled}
                onValueChange={setAutoScrollEnabled}
                trackColor={{
                  false: '#929596',
                  true: colors.brand.primary,
                }}
                thumbColor={autoScrollEnabled ? '#FFFFFF' : '#f4f3f4'}
              />
            </View>
          </View>

          {/* App Language (UI language) - moved from audio language */}
          {translationLanguages.length > 1 && (
            <Pressable style={styles.menuItem} onPress={handleAppLanguagePress}>
              <View style={styles.menuItemText}>
                <LanguageIcon color={colors.text.primary} />
                <GlobalText style={[typography.bodyText, styles.menuText]}>
                  {t('settings_screen.app_language', 'App Language')}
                </GlobalText>
              </View>
              <View style={styles.menuItemRight}>
                <GlobalText style={[typography.bodyText, styles.menuValue]}>
                  {getAppLanguageDisplayName()}
                </GlobalText>
                <RightArrow
                  width={scaleSize(6)}
                  height={scaleSize(10)}
                  color={colors.text.primary}
                />
              </View>
            </Pressable>
          )}

          {/* Theme Selection */}
          <Pressable style={styles.menuItem} onPress={handleThemePress}>
            <View style={styles.menuItemText}>
              <ThemeIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.theme', 'Theme')}
              </GlobalText>
            </View>
            <View style={styles.menuItemRight}>
              <GlobalText style={[typography.bodyText, styles.menuValue]}>
                {getThemeDisplayName(themeMode)}
              </GlobalText>
              <RightArrow width={scaleSize(6)} height={scaleSize(10)} color={colors.text.primary} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleClearCachePress}>
            <View style={styles.menuItemText}>
              <CacheIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.clear_cache')}
              </GlobalText>
            </View>
            <View style={styles.menuItemRight}>
              <GlobalText style={[typography.bodyText, styles.menuValue]}>{cacheSize}</GlobalText>
              <RightArrow width={scaleSize(6)} height={scaleSize(10)} color={colors.text.primary} />
            </View>
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleTermsPress}>
            <View style={styles.menuItemText}>
              <DocumentIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.terms_conditions')}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} color={colors.text.primary} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handlePrivacyPress}>
            <View style={styles.menuItemText}>
              <PrivacyIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.privacy_policy')}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} color={colors.text.primary} />
          </Pressable>

          <Pressable style={styles.menuItem} onPress={handleDeleteAccountPress}>
            <View style={styles.menuItemText}>
              <DeleteIcon color={colors.text.primary} />
              <GlobalText style={[typography.bodyText, styles.menuText]}>
                {t('settings_screen.delete_account')}
              </GlobalText>
            </View>
            <RightArrow width={scaleSize(6)} height={scaleSize(10)} color={colors.text.primary} />
          </Pressable>
        </View>

        <NotificationEnableModal
          visible={notificationEnableModalVisible}
          onClose={() => setNotificationEnableModalVisible(false)}
        />

        <ClearCacheModal
          visible={clearCacheModalVisible}
          onClose={() => setClearCacheModalVisible(false)}
          onConfirm={handleClearCacheConfirm}
        />

        <DeleteAccountModal
          visible={deleteAccountModalVisible}
          onClose={() => setDeleteAccountModalVisible(false)}
        />

        <PremiumIconModal
          visible={premiumIconModalVisible}
          enabling={premiumIconPendingValue}
          onClose={() => setPremiumIconModalVisible(false)}
          onConfirm={() => {
            setPremiumIconModalVisible(false);
            applyPremiumIcon(premiumIconPendingValue);
          }}
        />

        <AppLanguageSelectionModal
          visible={appLanguageModalVisible}
          onClose={() => setAppLanguageModalVisible(false)}
          languages={translationLanguages.map((lang) => ({
            ...lang,
            native_name: languages.find((l) => l.code === lang.code)?.native_name || lang.name,
          }))}
          selectedLanguage={appUiLanguage}
          onSelectLanguage={handleAppLanguageSelect}
          systemDefaultDisplayName={systemDefaultModalDisplayName}
        />

        <ThemeSelectionModal
          visible={themeModalVisible}
          onClose={() => setThemeModalVisible(false)}
          selectedTheme={themeMode}
          onSelectTheme={handleThemeSelect}
        />
        <TouchableOpacity
          style={styles.versionContainer}
          onPress={handleVersionTap}
          activeOpacity={1}
        >
          <GlobalText style={styles.versionText}>App Version {APP_VERSION}</GlobalText>
        </TouchableOpacity>

        <EnvironmentSwitchSheet
          isVisible={envSheetVisible}
          onClose={() => setEnvSheetVisible(false)}
          onEnvironmentConfirm={handleEnvironmentChange}
          defaultEnvironment={environment}
        />
      </SafeAreaView>
    </ErrorBoundary>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    body: {
      paddingBottom: scaleSize(30),
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    header: {
      paddingHorizontal: scaleSize(20),
      paddingVertical: scaleSize(8),
      marginTop: Platform.OS === 'android' ? scaleSize(20) : scaleSize(16),
    },
    headerTitle: {
      fontSize: scaleFontSize(20),
      fontFamily: 'Roboto',
      fontWeight: '500',
      lineHeight: scaleFontSize(24),
    },
    menuContainer: {
      marginTop: scaleSize(40),
      paddingHorizontal: scaleSize(20),
      flexDirection: 'column',
      gap: scaleSize(35),
    },
    menuItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    menuItemText: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
      flex: 1,
      flexShrink: 1,
    },
    menuItemRight: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    menuText: {
      marginLeft: scaleSize(10),
      flex: 1,
      flexShrink: 1,
      color: colors.text.primary,
    },
    menuValue: {
      color: '#929596',
      marginRight: scaleSize(15),
      flexShrink: 1,
    },
    themeTextContainer: {
      flexDirection: 'column',
      marginLeft: scaleSize(10),
    },
    themeValue: {
      color: '#929596',
      marginTop: scaleSize(2),
    },
    switchContainer: {
      justifyContent: 'center',
      alignItems: 'center',
      height: scaleSize(18),
    },
    versionContainer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: scaleSize(30),
      alignItems: 'center',
    },

    versionText: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 16,
      lineHeight: 16,
      letterSpacing: 0,
      textAlign: 'center',
      color: '#929596',
      opacity: 1,
    },
  });

export default SettingsScreen;
