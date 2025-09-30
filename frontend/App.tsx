import { useState, useEffect, useMemo, createContext, useRef } from "react";
import {
  View,
  ActivityIndicator,
  Text,
  StatusBar,
  Platform,
  AppState,
} from "react-native";
import {
  NavigationContainer,
  useNavigationContainerRef,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as SecureStore from "expo-secure-store";
import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_400Regular,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Constants from "expo-constants";
import {
  safeSentry,
  safeClarity,
  safePurchases,
} from "./src/utils/nativeModuleGuards";
import {
  setClarityAuthStatus,
  initializeClarity,
  isClarityEnabled,
} from "./src/utils/clarityUtils";
import {
  setNavigationRef,
  setSignOutFunction,
  isTokenExpired,
} from "./src/utils/sessionUtils";
import { validateToken } from "./src/api/auth";
import {
  useAnalyticsInitialization,
  useAppLifecycleAnalytics,
} from "./src/hooks/useAnalytics";
import AnalyticsDebugMenu from "./src/components/AnalyticsDebugMenu";
import { usePerformanceAnalytics } from "./src/hooks/usePerformanceAnalytics";
import { useErrorBoundary } from "./src/hooks/useErrorBoundary";
import { useNetworkCheck } from "./src/hooks/useNetworkCheck";
import NetworkConnectivityPopup from "./src/components/common/NetworkConnectivityPopup";
import "./src/i18n";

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
import OtpVerificationScreen from "./src/screens/OtpVerificationScreen";
import VerificationSuccessScreen from "./src/screens/VerificationSuccessScreen";
import VideoFeedScreen from "./src/screens/VideoFeedScreen";
import EpisodeEntryScreen from "./src/screens/EpisodeEntryScreen";
import SelectLanguageScreen from "./src/screens/SelectLanguageScreen";
import BottomTabNavigator from "./src/navigation/BottomTabNavigator";
import SearchScreen from "./src/screens/SearchScreen";
import SplashScreen from "./src/components/SplashScreen";
import HomeScreen from "./src/screens/HomeScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import ForcedUpdateScreen from "@components/ForcedUpdateScreen";
import { UserPreferencesProvider } from "./src/contexts/UserPreferencesContext";
import { registerForPushNotificationsAsync } from "./utils/notificationUtils";
import { registerAllPushTokens } from "./services/notificationsAPI";
import { getNotificationPreference } from "./src/utils/notificationPreferences";
import * as Notifications from "expo-notifications";
import { useEpisodePushDeeplink } from "./src/hooks/useEpisodePushDeeplink";

const Stack = createNativeStackNavigator();

type AuthContextType = {
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextType>({
  signIn: async () => {},
  signOut: async () => {},
});

/**
 * A small wrapper to ensure loading/Splash also respect safe areas.
 * You can use this pattern anywhere you render full-screen overlays.
 */
function SafeAreaFullscreen({ children }: { children: React.ReactNode }) {
  // In case you want manual insets for special views:
  // const insets = useSafeAreaInsets();
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: "#000" }}
      edges={["top", "bottom"]} // protect top & bottom bars
    >
      {children}
    </SafeAreaView>
  );
}

export default function App() {
  const navigationRef = useNavigationContainerRef();
  const routeNameRef = useRef<string | undefined>(undefined);

  const [fontsLoaded] = useFonts({
    Roboto_600SemiBold,
    Roboto_400Regular,
    Roboto_700Bold,
  });

  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [forceUpdate, setForceUpdate] = useState(false);
  const [networkCheckPassed, setNetworkCheckPassed] = useState(false);
  const [showNetworkPopup, setShowNetworkPopup] = useState(false);
  // Track when NavigationContainer is fully ready so we can safely consume pending deeplinks on cold start
  const [navReady, setNavReady] = useState(false);

  // Network connectivity hook
  const { isChecking: isCheckingNetwork, checkNetwork } = useNetworkCheck();

  // Initialize analytics system
  useAnalyticsInitialization();

  // Track app lifecycle events
  useAppLifecycleAnalytics();

  // Initialize performance monitoring
  const { trackMemoryUsage, trackNetworkPerformance } =
    usePerformanceAnalytics();
  const { logCriticalError } = useErrorBoundary();

  // Track periodic performance metrics
  useEffect(() => {
    const performanceInterval = setInterval(() => {
      trackMemoryUsage();
      trackNetworkPerformance();
    }, 30000); // Every 30 seconds

    return () => clearInterval(performanceInterval);
  }, [trackMemoryUsage, trackNetworkPerformance]);

  // Sentry configuration - only in production builds
  const appVersion = Constants.expoConfig?.version;
  const buildNumber =
    Constants.expoConfig?.android?.versionCode ||
    Constants.expoConfig?.ios?.buildNumber;

  // Initialize Sentry only in production builds to avoid Expo Go issues
  if (!__DEV__) {
    safeSentry.init({
      dsn:
        process.env.EXPO_APP_SENTRY_DSN ??
        "https://158191e94f002220de7c311775b2d1cb@o4508449362411521.ingest.de.sentry.io/4509921469661264",
      tracesSampleRate: 1.0,
      release: `kadhaishorts@${appVersion}+${buildNumber}`,
      environment: process.env.EXPO_PUBLIC_ENV ?? "development",
      enableAutoSessionTracking: true,
    });
  }

  // Handle Splash animation timeout
  useEffect(() => {
    const timeout = setTimeout(() => setShowSplash(false), 9000);
    return () => clearTimeout(timeout);
  }, []);

  // Expo OTA update check on startup (only in production builds)
  useEffect(() => {
    async function checkForUpdates() {
      try {
        // Skip updates in development or Expo Go
        if (__DEV__) {
          console.log("OTA updates disabled in development");
          return;
        }

        // Dynamic import to avoid module errors in Expo Go
        const Updates = await import("expo-updates").catch(() => null);
        if (!Updates || !Updates.isEnabled) {
          console.log("OTA updates not available or disabled");
          return;
        }

        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
        }
      } catch (e) {
        // Optionally log OTA update errors
        console.log("OTA update check failed:", e);
      }
    }
    checkForUpdates();
  }, []);

  const auth = useMemo<AuthContextType>(
    () => ({
      signIn: async (token: string) => {
        await SecureStore.setItemAsync("accessToken", token);
        setIsAuthenticated(true); // switch stacks

        // Track authentication status in Clarity only in production
        if (!__DEV__) {
          setClarityAuthStatus(true);
        }
      },
      signOut: async () => {
        await SecureStore.deleteItemAsync("accessToken");
        await SecureStore.deleteItemAsync("refreshToken");
        await SecureStore.deleteItemAsync("userId");
        setIsAuthenticated(false);

        // Track sign out in Clarity only in production
        if (!__DEV__) {
          setClarityAuthStatus(false);
        }
      },
    }),
    [],
  );

  // Set up session management references
  useEffect(() => {
    setNavigationRef(navigationRef);
    setSignOutFunction(auth.signOut);
  }, [auth.signOut]);

  // Check network connectivity after splash is completed
  useEffect(() => {
    if (!showSplash && !networkCheckPassed) {
      const performNetworkCheck = async () => {
        try {
          const isConnected = await checkNetwork();
          if (isConnected) {
            setNetworkCheckPassed(true);
            setShowNetworkPopup(false);
          } else {
            setShowNetworkPopup(true);
          }
        } catch (error) {
          console.error("Network check failed:", error);
          setShowNetworkPopup(true);
        }
      };

      performNetworkCheck();
    }
  }, [showSplash, networkCheckPassed, checkNetwork]);

  // Handle network retry
  const handleNetworkRetry = async () => {
    try {
      const isConnected = await checkNetwork();
      if (isConnected) {
        setNetworkCheckPassed(true);
        setShowNetworkPopup(false);
      }
    } catch (error) {
      console.error("Network retry failed:", error);
    }
  };

  // Check token and handle forced updates once splash is gone AND network check passed
  useEffect(() => {
    if (!showSplash && networkCheckPassed) {
      const checkAuth = async () => {
        try {
          // Initialize Microsoft Clarity only in production builds
          let clarityInitialized = false;
          if (!__DEV__) {
            clarityInitialized = initializeClarity();

            if (clarityInitialized) {
              // Set up session started callback
              safeClarity.setOnSessionStartedCallback((sessionId: string) => {
                console.log("Clarity session started:", sessionId);
              });
            }
          }

          const token = await SecureStore.getItemAsync("accessToken");
          if (token) {
            // Check if token is expired before making API call
            if (isTokenExpired(token)) {
              console.log("Token is expired, clearing authentication");
              await auth.signOut();
              if (!__DEV__) {
                setClarityAuthStatus(false);
              }
            } else {
              // Validate token with backend
              try {
                const response = await validateToken();
                if (response.data?.is_valid) {
                  setIsAuthenticated(true);
                  if (!__DEV__) {
                    setClarityAuthStatus(true);
                  }
                } else {
                  console.log("Token validation failed");
                  await auth.signOut();
                  if (!__DEV__) {
                    setClarityAuthStatus(false);
                  }
                }
              } catch (error) {
                console.log("Token validation error:", error);
                // Token is invalid or network error - sign out
                await auth.signOut();
                if (!__DEV__) {
                  setClarityAuthStatus(false);
                }
              }
            }
          } else {
            if (!__DEV__) {
              setClarityAuthStatus(false);
            }
          }
        } catch (error) {
          console.error("Error checking auth token", error);
          if (!__DEV__) {
            setClarityAuthStatus(false);
          }
        }
        setLoading(false);
      };
      checkAuth();
    }
  }, [showSplash, networkCheckPassed, auth.signOut]);

  // Set default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };
  // Global forced update handler (listen for custom event)
  useEffect(() => {
    const handler = (event: any) => {
      if (event?.type === "FORCE_UPDATE") {
        setForceUpdate(true);
      }
    };
    // Listen for custom event (window or global event bus)
    // You may use an event emitter or context for real apps
    // For demo, attach to window
    if (typeof window !== "undefined") {
      (window as any).onForceUpdate = handler;
    }
    return () => {
      if (typeof window !== "undefined") {
        (window as any).onForceUpdate = undefined;
      }
    };
  }, []);

  useEffect(() => {
    // Configure RevenueCat only in production builds to avoid Expo Go issues
    if (!__DEV__) {
      safePurchases.setLogLevel("DEBUG");
      if (Platform.OS === "ios") {
        safePurchases.configure({
          apiKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
        });
      } else if (Platform.OS === "android") {
        safePurchases.configure({
          apiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID,
        });
      }
    }
  }, []);

  // After logout enforce the first unauthenticated screen explicitly once navigator remounts
  useEffect(() => {
    if (!isAuthenticated && navigationRef.isReady()) {
      const current = navigationRef.getCurrentRoute()?.name;
      if (current !== "PhoneNumber") {
        navigationRef.reset({ index: 0, routes: [{ name: "PhoneNumber" }] });
      }
    }
  }, [isAuthenticated, navigationRef]);

  // Register for push notifications (only when authenticated so token can be associated to user)
  useEffect(() => {
    if (!isAuthenticated) {
      console.log(
        "Skipping push notification registration – user not authenticated yet.",
      );
      return;
    }
    let mounted = true;
    const setupNotifications = async () => {
      try {
        // Check user's notification preference first
        const notificationsEnabled = await getNotificationPreference();
        
        if (!notificationsEnabled) {
          console.log("Notifications disabled by user preference - skipping token registration");
          return;
        }

        const tokens = await registerForPushNotificationsAsync();
        console.log("Obtained push tokens:", tokens);
        
        if ((tokens.fcmToken || tokens.expoToken) && mounted) {
          try {
            // Register both tokens non-blocking - failure of one doesn't affect the other
            const results = await registerAllPushTokens(
              tokens.fcmToken, 
              tokens.expoToken, 
              Platform.OS
            );
            
            if (results.fcm) {
              console.log("✓ Push notification setup completed with dual token support");
            } else if (results.expo) {
              console.log("✓ Push notification setup completed with Expo token");
            }
          } catch (apiErr: any) {
            console.error(
              "Failed to register FCM/Push token",
              apiErr?.response?.data || apiErr.message,
            );
          }
        }
      } catch (e) {
        console.log("Notification setup error", e);
      }
    };
    setupNotifications();

    const notificationListener = Notifications.addNotificationReceivedListener(
      (notification: Notifications.Notification) => {
        console.log("Notification received:", notification);
      },
    );

    return () => {
      mounted = false;
      notificationListener.remove();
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

  // Show forced update screen if required
  if (forceUpdate) {
    return <ForcedUpdateScreen />;
  }

  return (
    <SafeAreaProvider>
      {/* Keep a consistent status bar that doesn't overlap content */}
      <StatusBar
        barStyle="light-content"
        backgroundColor="#000" // Android status bar color
        translucent={false} // ensure content doesn't go under it
        animated
      />

      <AuthContext.Provider value={auth}>
        <UserPreferencesProvider>
          {/* Show splash (protected by safe area) */}
          {showSplash ? (
            <SafeAreaFullscreen>
              <SplashScreen onAnimationFinish={() => setShowSplash(false)} />
            </SafeAreaFullscreen>
          ) : !fontsLoaded || loading || !networkCheckPassed ? (
            // Loading view (also safe-area aware) - shown while fonts load, auth checks, or network check
            <SafeAreaFullscreen>
              <View
                style={{
                  flex: 1,
                  backgroundColor: "#000",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <ActivityIndicator size="large" color="#fff" />
              </View>
            </SafeAreaFullscreen>
          ) : (
            <SafeAreaFullscreen>
              <NavigationContainer
                ref={navigationRef}
                linking={{
                  // Only using scheme + Azure Static Web App domain now
                  prefixes: [
                    "kadhaishorts://",
                    "https://calm-forest-0dc84d200.1.azurestaticapps.net",
                  ],
                  config: {
                    screens: {
                      EpisodeEntryScreen: {
                        // Deep link entry: only episodeId is public; we resolve showId then navigate
                        path: "video/:episodeId",
                        parse: {
                          episodeId: (episodeId: string) =>
                            parseInt(episodeId, 10),
                        },
                      },
                      CoinPurchaseScreen: "coins",
                    } as any,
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

                    if (
                      previousRouteName !== currentRouteName &&
                      currentRouteName
                    ) {
                      routeNameRef.current = currentRouteName;
                      safeClarity.setCurrentScreenName(currentRouteName);

                      // Optional: Send custom event for screen navigation
                      safeClarity.sendCustomEvent(
                        `Screen_${currentRouteName}_Viewed`,
                      );
                    }
                  }
                }}
              >
                {/* Force remount on auth boundary change and explicitly set initial route */}
                <Stack.Navigator
                  key={isAuthenticated ? "auth-stack" : "guest-stack"}
                  screenOptions={{ headerShown: false }}
                  initialRouteName={isAuthenticated ? "Root" : "PhoneNumber"}
                >
                  {isAuthenticated ? (
                    <>
                      <Stack.Screen
                        name="Root"
                        component={BottomTabNavigator}
                      />
                      <Stack.Screen name="Search" component={SearchScreen} />
                      <Stack.Screen name="Home" component={HomeScreen} />
                      <Stack.Screen
                        name="SettingsScreen"
                        component={SettingsScreen}
                      />
                      <Stack.Screen
                        name="EpisodeEntryScreen"
                        component={EpisodeEntryScreen}
                      />
                      <Stack.Screen
                        name="VideoFeedScreen"
                        component={VideoFeedScreen}
                      />
                      <Stack.Screen
                        name="VerificationSuccessScreen"
                        component={VerificationSuccessScreen}
                      />
                      <Stack.Screen
                        name="SelectLanguageScreen"
                        component={SelectLanguageScreen}
                      />
                    </>
                  ) : (
                    <>
                      <Stack.Screen
                        name="PhoneNumber"
                        component={PhoneNumberVerifyScreen}
                      />
                      <Stack.Screen
                        name="AddUserInfoScreen"
                        component={AddUserInfoScreen}
                      />
                      <Stack.Screen
                        name="OtpVerificationScreen"
                        component={OtpVerificationScreen}
                      />
                      <Stack.Screen
                        name="VerificationSuccessScreen"
                        component={VerificationSuccessScreen}
                      />
                    </>
                  )}
                </Stack.Navigator>
              </NavigationContainer>
            </SafeAreaFullscreen>
          )}

          {/* Network Connectivity Popup */}
          <NetworkConnectivityPopup
            isVisible={showNetworkPopup}
            onTryAgain={handleNetworkRetry}
            isRetrying={isCheckingNetwork}
          />

          {/* Analytics Debug Menu - Development Only */}
          <AnalyticsDebugMenu />
        </UserPreferencesProvider>
      </AuthContext.Provider>
    </SafeAreaProvider>
  );
}
