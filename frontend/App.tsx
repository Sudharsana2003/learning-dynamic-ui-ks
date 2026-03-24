import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, Text, StatusBar, Platform, Linking, AppState } from 'react-native';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Constants from 'expo-constants';
import { safeClarity } from './src/utils/nativeModuleGuards';
import { isClarityEnabled } from './src/utils/clarityUtils';
import { setNavigationRef, setSignOutFunction, setPopupContextRef } from './src/utils/sessionUtils';
import { setPopupContext } from './src/utils/errorHandlers';
import { useAnalyticsInitialization, useAppLifecycleAnalytics } from './src/hooks/useAnalytics';
import AnalyticsDebugMenu from './src/components/AnalyticsDebugMenu';
import { TokenDebugPanel } from './src/components/TokenDebugPanel';
import CacheDebugPanel from './src/components/CacheDebugPanel';
import { usePerformanceAnalytics } from './src/hooks/usePerformanceAnalytics';
import { useAppInitialization } from './src/hooks/useAppInitialization';
import InitializationErrorScreen from './src/components/InitializationErrorScreen';
import ErrorBoundary from './src/components/ErrorBoundary';
import { authManager } from './src/utils/AuthManager';
import { initializePostHog } from './src/services/posthog';
import { hasCompletedOnboarding } from "./src/utils/onboardingStorage";
import { useTheme } from "./src/contexts/ThemeContext";
import { appIntegrityService } from "./src/services/appIntegrity";
import './src/i18n';
import DevToolsMenu from './src/components/DevToolsMenu';

/**
 * Native Module Development Protection
 *
 * This app uses __DEV__ checks to prevent native modules from initializing
 * in Expo Go development environment where they may not be available:
 *
 * - Sentry: Error tracking (production only)
 * - Microsoft Clarity: Analytics and user behavior (production only)
 * - RevenueCat: In-app purchases (production only)
 * - Expo Haptics: Tactile feedback (production only)
 *
 * These modules will only initialize and run in production builds,
 * preventing runtime errors in Expo Go during development.
 */

// Screens
import PhoneNumberVerifyScreen from "./src/screens/PhoneNumberVerifyScreen";
import AddUserInfoScreen from "./src/screens/AddUserInfoScreen";
import OnboardingScreen from "./src/screens/OnboardingScreen";
import OtpVerificationScreen from "./src/screens/OtpVerificationScreen";
import VerificationSuccessScreen from "./src/screens/VerificationSuccessScreen";
import VideoFeedScreen from "./src/screens/VideoFeedScreen";
import EpisodeEntryScreen from "./src/screens/EpisodeEntryScreen";
import TrailerEntryScreen from "./src/screens/TrailerEntryScreen";
import SelectLanguageScreen from "./src/screens/SelectLanguageScreen";
import BottomTabNavigator from "./src/navigation/BottomTabNavigator";
import SearchScreen from "./src/screens/SearchScreen";
import HomeScreen from "./src/screens/HomeScreen";
import MyWalletScreen from "./src/screens/MyWalletScreen";
import SplashScreen from "./src/components/SplashScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import ProfilePictureScreen from "./src/screens/ProfilePictureScreen";
import SupportTicketScreen from "./src/screens/SupportTicketScreen";
import HelpAndFeedbackScreen from "./src/screens/HelpAndFeedbackScreen";
import TicketDetailsScreen from "./src/screens/TicketDetailsScreen";
import ChatScreen from "./src/screens/ChatScreen";
import FAQScreen from "./src/screens/FAQScreen";
import MyTicketsScreen from "./src/screens/MyTicketsScreen";
import AppUpdatePopup from "./src/components/AppUpdatePopUp";
import MembershipScreen from "./src/screens/MembershipScreen";
import MembershipList from "./src/screens/MembershipList";
import DetailedMembershipScreen from "./src/screens/DetailedMembershipScreen";
import RewardsScreen from './src/screens/RewardsScreen';
import RewardCoinsHistoryScreen from './src/screens/RewardCoinsHistoryScreen';
import ReferralScreen from './src/screens/ReferralScreen';
import FestivalOfferScreen from './src/screens/FestivalOfferScreen';
import TransactionHistoryScreen from "./src/screens/TransactionHistoryScreen";
import ConsumptionRecordsScreen from "./src/screens/ConsumptionRecordsScreen";
import GenreScreen from "./src/screens/GenreScreen";
import { UserPreferencesProvider } from "./src/contexts/UserPreferencesContext";
import { UserBalanceProvider } from "./src/contexts/UserBalanceContext";
import { LanguagesProvider } from "./src/contexts/LanguagesContext";
import { PopupProvider } from "./src/contexts/PopupContext";
import { ThemeProvider } from "./src/contexts/ThemeContext";
import { LiveNotificationProvider } from "./src/contexts/LiveNotificationContext";
import { ExploreNavigationProvider } from "./src/contexts/ExploreNavigationContext";
import { ShowActionsProvider } from "./src/contexts/ShowActionsContext";
import { AuthContext, AuthContextType } from "./src/contexts/AuthContext";
import { EnvironmentSwitchProvider } from "./src/contexts/EnvironmentSwitchContext";
import { AuthSync } from "./src/components/AuthSync";
import { ThemeSync } from "./src/components/ThemeSync";
// @ts-ignore
import { registerForPushNotificationsAsync } from "./utils/notificationUtils";
// @ts-ignore
import { registerAllPushTokens } from "./services/notificationsAPI";
import { syncNotificationPreferenceFromServer } from "./src/utils/notificationPreferences";
import * as Notifications from "expo-notifications";
import { useEpisodePushDeeplink } from "./src/hooks/useEpisodePushDeeplink";
import { performCacheCleanup } from "./src/utils/cacheManager";
import { extractReferralCodeFromUrl, storePendingReferralCode } from "./src/utils/pendingReferral";
import { useVersionCheck } from "./src/hooks/useVersionCheck";
import { openAppStore } from './src/components/AppUpdatePopUp';
import WeekendPassScreen  from "./src/components/video/WeekendPassScreen";
import ManageMembershipScreen from "./src/screens/ManageMembershipScreen";

import LoginPage from "./src/screens/LoginFlow/LoginPage";
import EmailLoginPage from "./src/screens/LoginFlow/EmailLoginPage";
import OTPPage from "./src/screens/LoginFlow/OTPPage";
import VerificationPage from "./src/screens/LoginFlow/VerificationPage";

const Stack = createNativeStackNavigator();

function PopupSetup() {
  const popupContext = (() => {
    try {
      const { usePopup } = require('./src/contexts/PopupContext');
      return usePopup();
    } catch (e) {
      return null;
    }
  })();

  useEffect(() => {
    if (popupContext) {
      setPopupContextRef(popupContext);
      setPopupContext(popupContext);
    }
  }, [popupContext]);

  return null;
}

/**
 * Handles version checking and shows appropriate update prompts.
 * Must be rendered inside PopupProvider to access popup context.
 */
function VersionCheckHandler({
  isAuthenticated,
  showUpdatePopup,
  setUpdatePopupConfig,
}: {
  isAuthenticated: boolean;
  showUpdatePopup: boolean;
  setUpdatePopupConfig: (config: { visible: boolean; dismissable: boolean }) => void;
}) {
  const { versionStatus } = useVersionCheck(isAuthenticated);

  useEffect(() => {
    if (!versionStatus || !versionStatus.needs_update) return;

    if (versionStatus.update_type === 'force') {
      setUpdatePopupConfig({ visible: true, dismissable: false });
    } else if (versionStatus.update_type === 'dismissable') {
      setUpdatePopupConfig({ visible: true, dismissable: true });
    }
  }, [versionStatus, setUpdatePopupConfig]);

  return null;
}

/**
 * A small wrapper to ensure loading/Splash also respect safe areas.
 * You can use this pattern anywhere you render full-screen overlays.
 * Uses theme background color to match app theme.
 */
function SafeAreaFullscreen({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background.primary,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      {children}
    </View>
  );
}

export default function App() {
  const navigationRef = useNavigationContainerRef();
  const routeNameRef = useRef<string | undefined>(undefined);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState<boolean | null>(null);
  const [isCheckingOnboarding, setIsCheckingOnboarding] = useState(false);
  const [initialDeepLink, setInitialDeepLink] = useState<string | null>(null);
  const deepLinkCheckedRef = useRef(false);

  const [openDebugTool, setOpenDebugTool] = useState<'analytics' | 'token' | 'cache' | null>(null);

  const handleOpenTool = (toolName: 'analytics' | 'token' | 'cache') => {
    setOpenDebugTool(toolName);
    setTimeout(() => setOpenDebugTool(null), 100);
  };

  useEffect(() => {
    if (!deepLinkCheckedRef.current) {
      deepLinkCheckedRef.current = true;
      (async () => {
        try {
          const url = await Linking.getInitialURL();
          if (url) {
            console.log('[App] Initial deep link detected:', url);
            setInitialDeepLink(url);
            const referralCode = extractReferralCodeFromUrl(url);
            if (referralCode) {
              console.log('[App] Referral code detected from deep link:', referralCode);
              await storePendingReferralCode(referralCode);
            }
          }
        } catch (error) {
          console.error('[App] Failed to get initial URL:', error);
        }
      })();
    }
  }, []);

  // Initialize AuthManager with lifecycle monitoring
  useEffect(() => {
    authManager.initialize();

    return () => {
      authManager.cleanup();
    };
  }, []);

  useEffect(() => {
    const checkOnboardingStatus = async () => {
      const completed = await hasCompletedOnboarding();
      setHasSeenOnboarding(completed);
    };
    checkOnboardingStatus();
  }, []);

  // New centralized initialization hook
  const {
    isInitialized,
    isAuthenticated,
    showSplash,
    error,
    isCheckingNetwork,
    retry,
    signIn,
    signOut: originalSignOut,
    onSplashFinish,
  } = useAppInitialization({
    enableCacheCleanup: true,
    cacheMaxAge: 7,
    enablePerformanceMonitoring: true,
    autoRetryOnError: true,
    maxRetries: 3,
  });

  const signOut = useCallback(async () => {
    setIsCheckingOnboarding(true);
    const completed = await hasCompletedOnboarding();
    setHasSeenOnboarding(completed);

    await originalSignOut();
    setIsCheckingOnboarding(false);
  }, [originalSignOut]);

  const [forceUpdate, setForceUpdate] = useState(false);
  const [updatePopupConfig, setUpdatePopupConfig] = useState({ visible: false, dismissable: true });
  const [navReady, setNavReady] = useState(false);

  // Initialize analytics system
  useAnalyticsInitialization();

  // Track app lifecycle events
  useAppLifecycleAnalytics();

  // Initialize performance monitoring
  const { trackMemoryUsage, trackNetworkPerformance } = usePerformanceAnalytics();

  // Track periodic performance metrics
  useEffect(() => {
    const performanceInterval = setInterval(() => {
      trackMemoryUsage();
      trackNetworkPerformance();
    }, 30000); // Every 30 seconds

    return () => clearInterval(performanceInterval);
  }, [trackMemoryUsage, trackNetworkPerformance]);

  // Periodic cache cleanup (every 6 hours)
  useEffect(() => {
    const cacheCleanupInterval = setInterval(
      () => {
        console.log('[App] Running periodic cache cleanup...');
        performCacheCleanup().catch((err) => console.error('[App] Cache cleanup failed:', err));
      },
      6 * 60 * 60 * 1000
    ); // Every 6 hours

    // Run cleanup on mount (but only after initialization completes)
    if (isInitialized) {
      performCacheCleanup().catch((err) =>
        console.error('[App] Initial cache cleanup failed:', err)
      );
    }

    return () => clearInterval(cacheCleanupInterval);
  }, [isInitialized]);

  // Expo OTA update check on startup (only in production builds)
  useEffect(() => {
    async function checkForUpdates() {
      try {
        if (__DEV__) {
          console.log('OTA updates disabled in development');
          return;
        }

        const Updates = await import('expo-updates').catch(() => null);
        if (!Updates || !Updates.isEnabled) {
          console.log('OTA updates not available or disabled');
          return;
        }

        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (e) {
        console.log('OTA update check failed:', e);
      }
    }
    checkForUpdates();
  }, []);

  // Initialize PostHog analytics, App Integrity, and background cache refresh
  useEffect(() => {
    const setupServices = async () => {
      try {
        // Initialize PostHog
        await initializePostHog();
        console.log("[App] PostHog initialized successfully");

        // Initialize App Integrity
        try {
          const integrityInitialized = await appIntegrityService.initialize();
          if (integrityInitialized) {
            console.log("[App] App Integrity initialized successfully");
          } else {
            console.warn("[App] App Integrity initialization failed - continuing without it");
          }
        } catch (integrityError) {
          console.warn("[App] App Integrity not available:", integrityError);
        }

        // Register background cache refresh (best-effort)
        try {
          const cacheModule = await import('./src/services/cache');
          await cacheModule.registerBackgroundCacheRefresh();
        } catch (bgError) {
          console.warn("[App] Background cache refresh registration failed:", bgError);
        }
      } catch (error) {
        console.error("[App] Failed to initialize services:", error);
      }
    };
    setupServices();
  }, []);

  // Create auth context with hook functions
  const auth = useMemo<AuthContextType>(
    () => ({
      signIn,
      signOut,
    }),
    [signIn, signOut]
  );

  // Set up session management references
  useEffect(() => {
    setNavigationRef(navigationRef);
    setSignOutFunction(signOut);
  }, [signOut]);

  // Set default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: 'Roboto_400Regular' },
  };

  // Global forced update handler
  useEffect(() => {
    const handler = (event: any) => {
      if (event?.type === 'FORCE_UPDATE') {
        setForceUpdate(true);
      }
    };
    if (typeof window !== 'undefined') {
      (window as any).onForceUpdate = handler;
    }
    return () => {
      if (typeof window !== 'undefined') {
        (window as any).onForceUpdate = undefined;
      }
    };
  }, []);

  // After logout enforce the first unauthenticated screen
  useEffect(() => {
    if (!isAuthenticated && navigationRef.isReady() && hasSeenOnboarding !== null) {
      const current = navigationRef.getCurrentRoute()?.name;
      const validGuestScreens = ["LoginPage", "EmailLoginPage", "Onboarding", "AddUserInfoScreen", "OtpVerificationScreen", "VerificationSuccessScreen"];
      if (current && !validGuestScreens.includes(current)) {
        navigationRef.reset({ index: 0, routes: [{ name: "LoginPage" }] });
      }
    }
  }, [isAuthenticated, navigationRef, hasSeenOnboarding]);

  // Register for push notifications (only when authenticated so token can be associated to user)
  useEffect(() => {
    if (!isAuthenticated) {
      console.log('Skipping push notification registration – user not authenticated yet.');
      return;
    }
    let mounted = true;
    let appStateSubscription: any = null;
    let tokenChangeSubscription: any = null;
    let registrationInProgress = false;

    const registerTokens = async () => {
      if (!mounted || registrationInProgress) return;

      const { status } = await Notifications.getPermissionsAsync();
      if (status === 'denied') return;

      registrationInProgress = true;
      try {
        const notificationsEnabled = await syncNotificationPreferenceFromServer();
        if (!notificationsEnabled) return;

        const tokens = await registerForPushNotificationsAsync();
        if (!tokens.fcmToken && !tokens.expoToken) return;

        if (mounted) {
          await registerAllPushTokens(tokens.fcmToken, tokens.expoToken, Platform.OS);
        }
      } catch (e) {
        console.error('Push notification registration failed:', e);
      } finally {
        registrationInProgress = false;
      }
    };

    registerTokens();

    appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') registerTokens();
    });

    tokenChangeSubscription = Notifications.addPushTokenListener(() => registerTokens());

    return () => {
      mounted = false;
      appStateSubscription?.remove();
      tokenChangeSubscription?.remove();
    };
  }, [isAuthenticated]);

  // Push notification deep link handling via reusable hook
  useEpisodePushDeeplink({
    navigationRef,
    isAuthenticated,
    navReady,
    enableLogging: true,
    allowSameEpisodeRelaunch: true,
    maxRetries: 3,
    initialDelayMs: 400,
    backoffFactor: 1.0,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <SafeAreaProvider>
          {/* Keep a consistent status bar that doesn't overlap content */}
          <StatusBar
            barStyle="light-content"
            backgroundColor="#000" // Android status bar color
            translucent={false} // ensure content doesn't go under it
            animated
          />

        <EnvironmentSwitchProvider>
        <AuthContext.Provider value={auth}>
          <ThemeProvider defaultTheme="system" syncToBackend={true}>
            <UserBalanceProvider>
              <ShowActionsProvider>
                <UserPreferencesProvider>
                  <LanguagesProvider>
                    <ExploreNavigationProvider>
                    <PopupProvider>
                    <LiveNotificationProvider>
                    <PopupSetup />
                  {/* Version check handler - must be inside PopupProvider */}
                  <VersionCheckHandler
                    isAuthenticated={isAuthenticated}
                    showUpdatePopup={updatePopupConfig.visible}
                    setUpdatePopupConfig={setUpdatePopupConfig}
                  />
                  {/* Sync user preferences from backend after authentication */}
                  <AuthSync isAuthenticated={isAuthenticated} />
                  <ThemeSync />

                    {/* Show splash while initializing - splash animation covers init time */}
                    {showSplash || !isInitialized || hasSeenOnboarding === null || isCheckingOnboarding ? (
                      <SafeAreaFullscreen>
                        {error ? (
                          // Show error overlay on splash if initialization failed
                          <InitializationErrorScreen
                            error={error}
                            onRetry={retry}
                            isRetrying={isCheckingNetwork}
                          />
                        ) : (
                          // Show splash animation (initialization happens in background)
                          <SplashScreen onAnimationFinish={onSplashFinish} />
                        )}
                      </SafeAreaFullscreen>
                    ) : (
                        <NavigationContainer
                          ref={navigationRef}
                          linking={{
                            // Only using scheme + Azure Static Web App domain now
                            prefixes: [
                              'kadhaishorts://',
                              'https://kadhaishorts.com',
                              ...(__DEV__ && Constants.expoConfig?.hostUri
                                ? [`exp://${Constants.expoConfig.hostUri.split(':').shift()}:${Constants.expoConfig.hostUri.split(':').pop()}/--/`]
                                : []),
                            ],
                            config: {
                              screens: {
                                EpisodeEntryScreen: {
                                  // Deep link entry: only episodeId is public; we resolve showId then navigate
                                  // Also handles rewindSeconds from Live Activity notification tap
                                  path: 'video/:episodeId',
                                  parse: {
                                    episodeId: (episodeId: string) => parseInt(episodeId, 10),
                                    rewindSeconds: (rewindSeconds: string) => parseInt(rewindSeconds, 10),
                                  },
                                },
                                TrailerEntryScreen: {
                                  path: 'trailer/:trailerId',
                                  parse: {
                                    trailerId: (trailerId: string) => parseInt(trailerId, 10),
                                  },
                                },
                                CoinPurchaseScreen: 'coins',
                              } as any,
                            },
                            async getInitialURL() {
                              const url = await Linking.getInitialURL();
                              return url;
                            },
                            subscribe(listener) {
                              const onReceiveURL = ({ url }: { url: string }) => {
                                if (__DEV__) {
                                  console.log('[DeepLink] Received URL:', url);
                                }
                                const referralCode = extractReferralCodeFromUrl(url);
                                if (referralCode) {
                                  storePendingReferralCode(referralCode).catch(() => {});
                                }
                                listener(url);
                              };

                              const subscription = Linking.addEventListener('url', onReceiveURL);
                              return () => subscription.remove();
                            },
                          }}
                          onReady={() => {
                            setNavReady(true);
                            if (!__DEV__ && isClarityEnabled()) {
                              const currentRoute = navigationRef.getCurrentRoute();
                              if (currentRoute) {
                                routeNameRef.current = currentRoute.name;
                                safeClarity.setCurrentScreenName(currentRoute.name);
                              }
                            }
                          }}
                          onStateChange={() => {
                            if (!__DEV__ && isClarityEnabled()) {
                              const previousRouteName = routeNameRef.current;
                              const currentRoute = navigationRef.getCurrentRoute();
                              const currentRouteName = currentRoute?.name;

                              if (previousRouteName !== currentRouteName && currentRouteName) {
                                routeNameRef.current = currentRouteName;
                                safeClarity.setCurrentScreenName(currentRouteName);

                              // Optional: Send custom event for screen navigation
                              safeClarity.sendCustomEvent(
                                `Screen_${currentRouteName}_Viewed`
                              );
                            }
                          }
                        }}
                      >
                        {/* Force remount on auth boundary change and explicitly set initial route */}
                        <Stack.Navigator
                          key={
                            isAuthenticated
                              ? "auth-stack"
                              : `guest-stack-${hasSeenOnboarding === false ? 'onboarding' : 'auth'}`
                          }
                          screenOptions={{ headerShown: false }}
                          initialRouteName={
                            isAuthenticated
                              ? "Root"
                              : hasSeenOnboarding === false
                                ? "Onboarding"
                                : "LoginPage"
                          }
                        >
                          {isAuthenticated ? (
                            <>
                              {/* Full-screen group: no safe area — screen handles its own insets */}
                              <Stack.Group screenOptions={{ contentStyle: { backgroundColor: '#000' } }}>
                                <Stack.Screen
                                  name="VideoFeedScreen"
                                  component={VideoFeedScreen}
                                  options={{
                                    animation: "fade",
                                    animationDuration: 150,
                                  }}
                                />
                              </Stack.Group>

                              {/* Safe area group: all other screens get SafeAreaFullscreen */}
                              <Stack.Group screenLayout={({ children }: { children: React.ReactNode }) => (
                                <SafeAreaFullscreen>{children}</SafeAreaFullscreen>
                              )}>
                                <Stack.Screen
                                  name="Root"
                                  component={BottomTabNavigator}
                                />
                                <Stack.Screen
                                  name="Search"
                                  component={SearchScreen}
                                />
                                <Stack.Screen
                                  name="Home"
                                  component={HomeScreen}
                                />
                                <Stack.Screen
                                  name="SettingsScreen"
                                  component={SettingsScreen}
                                />
                                <Stack.Screen
                                  name="ProfilePictureScreen"
                                  component={ProfilePictureScreen}
                                />
                                <Stack.Screen
                                  name="MyWalletScreen"
                                  component={MyWalletScreen}
                                />
                                <Stack.Screen
                                  name="HelpAndFeedbackScreen"
                                  component={HelpAndFeedbackScreen}
                                />
                                <Stack.Screen
                                  name="MembershipScreen"
                                  component={MembershipScreen}
                                />
                                <Stack.Screen
                                  name="ManageMembershipScreen"
                                  component={ManageMembershipScreen}
                                />
                                <Stack.Screen
                                  name="MembershipList"
                                  component={MembershipList}
                                />
                                <Stack.Screen
                                  name="DetailedMembershipScreen"
                                  component={DetailedMembershipScreen}
                                />
                                <Stack.Screen
                                  name="TransactionHistoryScreen"
                                  component={TransactionHistoryScreen}
                                />
                                <Stack.Screen
                                  name="EpisodeEntryScreen"
                                  component={EpisodeEntryScreen}
                                />
                                <Stack.Screen
                                  name="TrailerEntryScreen"
                                  component={TrailerEntryScreen}
                                />
                                <Stack.Screen
                                  name="VerificationSuccessScreen"
                                  component={VerificationSuccessScreen}
                                />
                                <Stack.Screen
                                  name="SelectLanguageScreen"
                                  component={SelectLanguageScreen}
                                />
                                <Stack.Screen
                                  name="SupportTicketScreen"
                                  component={SupportTicketScreen}
                                />
                                <Stack.Screen
                                  name="HelpAndFeedback"
                                  component={HelpAndFeedbackScreen}
                                />
                                <Stack.Screen
                                  name="FAQScreen"
                                  component={FAQScreen}
                                />
                                <Stack.Screen
                                  name="WeekendPassScreen"
                                  component={WeekendPassScreen}
                                />
                                <Stack.Screen
                                  name="MyTicketsScreen"
                                  component={MyTicketsScreen}
                                />
                                <Stack.Screen
                                  name="TicketDetailsScreen"
                                  component={TicketDetailsScreen}
                                />
                                <Stack.Screen
                                  name="ChatScreen"
                                  component={ChatScreen}
                                />
                                <Stack.Screen
                                  name="RewardsScreen"
                                  component={RewardsScreen}
                                />
                                <Stack.Screen
                                  name="FestivalOfferScreen"
                                  component={FestivalOfferScreen}
                                  options={{ headerShown: false }}
                                />
                                <Stack.Screen
                                name="ReferralScreen"
                                component={ReferralScreen}
                                options={{ headerShown: false }}
                              />
                                <Stack.Screen
                                  name="RewardCoinsHistoryScreen"
                                  component={RewardCoinsHistoryScreen}
                                />
                              <Stack.Screen
                                  name="ConsumptionRecordsScreen"
                                  component={ConsumptionRecordsScreen}
                                />
                                <Stack.Screen
                                  name="GenreScreen"
                                  component={GenreScreen}
                                />
                                <Stack.Screen
                                  name="OtpVerificationScreen"
                                  component={OtpVerificationScreen}
                                />
                              </Stack.Group>
                            </>
                          ) : (
                            <Stack.Group screenLayout={({ children }: { children: React.ReactNode }) => (
                              <SafeAreaFullscreen>{children}</SafeAreaFullscreen>
                            )}>
                              <Stack.Screen
                                name="Onboarding"
                                component={OnboardingScreen}
                              />
                              <Stack.Screen
                                name="LoginPage"
                                component={LoginPage}
                              />
                              <Stack.Screen
                                name="EmailLoginPage"
                                component={EmailLoginPage}
                              />
                              <Stack.Screen
                                name="AddUserInfoScreen"
                                component={AddUserInfoScreen}
                              />
                              <Stack.Screen
                                name="OTPPage"
                                component={OTPPage}
                              />
                              <Stack.Screen
                                name="VerificationPage"
                                component={VerificationPage}
                              />
                            </Stack.Group>
                          )}
                        </Stack.Navigator>
                      </NavigationContainer>
                  )}

                  <AppUpdatePopup
                    visible={updatePopupConfig.visible}
                    dismissable={updatePopupConfig.dismissable}
                    onClose={() => setUpdatePopupConfig({ ...updatePopupConfig, visible: false })}
                    onUpdatePress={() => {
                      openAppStore();
                      if (updatePopupConfig.dismissable) {
                        setUpdatePopupConfig({ ...updatePopupConfig, visible: false });
                      }
                    }}
                  />
                  <DevToolsMenu onOpenTool={handleOpenTool} />

                  {/* Analytics Debug Menu - Development Environment */}
                  <AnalyticsDebugMenu forceOpen={openDebugTool === 'analytics'} hideFloatingButton />

                  {/* Token Debug Panel - Development Only */}
                  <TokenDebugPanel forceOpen={openDebugTool === 'token'} hideFloatingButton />

                  {/* Cache Debug Panel - Development Only */}
                  <CacheDebugPanel forceOpen={openDebugTool === 'cache'} hideFloatingButton />
                    </LiveNotificationProvider>
                  </PopupProvider>
                  </ExploreNavigationProvider>
                </LanguagesProvider>
              </UserPreferencesProvider>
            </ShowActionsProvider>
            </UserBalanceProvider>
          </ThemeProvider>
        </AuthContext.Provider>
        </EnvironmentSwitchProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
