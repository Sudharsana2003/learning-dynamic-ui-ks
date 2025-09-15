import { useState, useEffect, useMemo, createContext, useRef } from "react";
import { View, ActivityIndicator, Text, StatusBar, Platform } from "react-native";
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
import * as Sentry from "@sentry/react-native";
import * as Clarity from "@microsoft/react-native-clarity";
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
import Purchases from 'react-native-purchases';

// Screens
import PhoneNumberVerifyScreen from "./src/screens/PhoneNumberVerifyScreen";
import AddUserInfoScreen from "./src/screens/AddUserInfoScreen";
import OtpVerificationScreen from "./src/screens/OtpVerificationScreen";
import VerificationSuccessScreen from "./src/screens/VerificationSuccessScreen";
import VideoFeedScreen from "./src/screens/VideoFeedScreen";
import SelectLanguageScreen from "./src/screens/SelectLanguageScreen";
import BottomTabNavigator from "./src/navigation/BottomTabNavigator";
import SearchScreen from "./src/screens/SearchScreen";
import SplashScreen from "./src/components/SplashScreen";
import HomeScreen from "./src/screens/HomeScreen";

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

  // Sentry configuration
  const appVersion = Constants.expoConfig?.version;
  const buildNumber =
    Constants.expoConfig?.android?.versionCode ||
    Constants.expoConfig?.ios?.buildNumber;

  Sentry.init({
    dsn:
      process.env.EXPO_APP_SENTRY_DSN ??
      "https://158191e94f002220de7c311775b2d1cb@o4508449362411521.ingest.de.sentry.io/4509921469661264",
    tracesSampleRate: 1.0,
    release: `kadhaishorts@${appVersion}+${buildNumber}`,
    environment: process.env.EXPO_PUBLIC_ENV ?? "development",
    enableAutoSessionTracking: true,
  });

  // Handle Splash animation timeout
  useEffect(() => {
    const timeout = setTimeout(() => setShowSplash(false), 9000);
    return () => clearTimeout(timeout);
  }, []);

  const auth = useMemo<AuthContextType>(
    () => ({
      signIn: async (token: string) => {
        await SecureStore.setItemAsync("accessToken", token);
        setIsAuthenticated(true); // switch stacks

        // Track authentication status in Clarity
        setClarityAuthStatus(true);
      },
      signOut: async () => {
        await SecureStore.deleteItemAsync("accessToken");
        await SecureStore.deleteItemAsync("refreshToken");
        await SecureStore.deleteItemAsync("userId");
        setIsAuthenticated(false);

        // Track sign out in Clarity
        setClarityAuthStatus(false);
      },
    }),
    []
  );

  // Set up session management references
  useEffect(() => {
    setNavigationRef(navigationRef);
    setSignOutFunction(auth.signOut);
  }, [auth.signOut]);

  // Check token once splash is gone
  useEffect(() => {
    if (!showSplash) {
      const checkAuth = async () => {
        try {
          // Initialize Microsoft Clarity
          const clarityInitialized = initializeClarity();

          if (clarityInitialized) {
            // Set up session started callback
            Clarity.setOnSessionStartedCallback((sessionId) => {
              console.log("Clarity session started:", sessionId);
            });
          }

          const token = await SecureStore.getItemAsync("accessToken");
          if (token) {
            // Check if token is expired before making API call
            if (isTokenExpired(token)) {
              console.log("Token is expired, clearing authentication");
              await auth.signOut();
              setClarityAuthStatus(false);
            } else {
              // Validate token with backend
              try {
                const response = await validateToken();
                if (response.data?.is_valid) {
                  setIsAuthenticated(true);
                  setClarityAuthStatus(true);
                } else {
                  console.log("Token validation failed");
                  await auth.signOut();
                  setClarityAuthStatus(false);
                }
              } catch (error) {
                console.log("Token validation error:", error);
                // Token is invalid or network error - sign out
                await auth.signOut();
                setClarityAuthStatus(false);
              }
            }
          } else {
            setClarityAuthStatus(false);
          }
        } catch (error) {
          console.error("Error checking auth token", error);
          setClarityAuthStatus(false);
        }
        setLoading(false);
      };
      checkAuth();
    }
  }, [showSplash, auth.signOut]);

  // Set default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };

  useEffect(() => {
    Purchases.setLogLevel(Purchases.LOG_LEVEL.DEBUG)
    if (Platform.OS === 'ios') {
    	Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY });
    } else if (Platform.OS === 'android') {
    	Purchases.configure({ apiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID });
    }
  }, []);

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
        {/* Show splash (protected by safe area) */}
        {showSplash ? (
          <SafeAreaFullscreen>
            <SplashScreen onAnimationFinish={() => setShowSplash(false)} />
          </SafeAreaFullscreen>
        ) : !fontsLoaded || loading ? (
          // Loading view (also safe-area aware)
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
              onReady={() => {
                if (isClarityEnabled()) {
                  const currentRoute = navigationRef.getCurrentRoute();
                  if (currentRoute) {
                    routeNameRef.current = currentRoute.name;
                    Clarity.setCurrentScreenName(currentRoute.name);
                  }
                }
              }}
              onStateChange={() => {
                if (isClarityEnabled()) {
                  const previousRouteName = routeNameRef.current;
                  const currentRoute = navigationRef.getCurrentRoute();
                  const currentRouteName = currentRoute?.name;

                  if (
                    previousRouteName !== currentRouteName &&
                    currentRouteName
                  ) {
                    routeNameRef.current = currentRouteName;
                    Clarity.setCurrentScreenName(currentRouteName);

                    // Optional: Send custom event for screen navigation
                    Clarity.sendCustomEvent(
                      `Screen_${currentRouteName}_Viewed`
                    );
                  }
                }
              }}
            >
              <Stack.Navigator screenOptions={{ headerShown: false }}>
                {isAuthenticated ? (
                  <>
                    <Stack.Screen name="Root" component={BottomTabNavigator} />
                    <Stack.Screen name="Search" component={SearchScreen} />
                    <Stack.Screen name="Home" component={HomeScreen} />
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
      </AuthContext.Provider>
    </SafeAreaProvider>
  );
}
