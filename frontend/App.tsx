import { useState, useEffect, useMemo, createContext } from "react";
import { View, ActivityIndicator, Text, StatusBar, Platform } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as SecureStore from "expo-secure-store";
import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_400Regular,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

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
  const [fontsLoaded] = useFonts({
    Roboto_600SemiBold,
    Roboto_400Regular,
    Roboto_700Bold,
  });

  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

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
      },
      signOut: async () => {
        await SecureStore.deleteItemAsync("accessToken");
        setIsAuthenticated(false);
      },
    }),
    []
  );

  // Check token once splash is gone
  useEffect(() => {
    if (!showSplash) {
      const checkAuth = async () => {
        try {
          const token = await SecureStore.getItemAsync("accessToken");
          if (token) setIsAuthenticated(true);
        } catch (error) {
          console.error("Error reading auth token", error);
        }
        setLoading(false);
      };
      checkAuth();
    }
  }, [showSplash]);

  // Set default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };

  return (
    <SafeAreaProvider>
      {/* Keep a consistent status bar that doesn't overlap content */}
      <StatusBar
        barStyle="light-content"
        backgroundColor="#000"       // Android status bar color
        translucent={false}          // ensure content doesn't go under it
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
          // Main app, fully safe-area wrapped
          <SafeAreaFullscreen>
            <NavigationContainer>
              <Stack.Navigator
                screenOptions={{
                  headerShown: false,
                  // If you ever show headers, this prevents the RN header from
                  // colliding with OS bars:
                  // headerTransparent: false,
                  // contentStyle: { backgroundColor: "#000" },
                }}
              >
                {isAuthenticated ? (
                  <>
                    <Stack.Screen name="Root" component={BottomTabNavigator} />
                    <Stack.Screen name="Search" component={SearchScreen} />
                    <Stack.Screen name="Home" component={HomeScreen} />
                    <Stack.Screen name="VideoFeedScreen" component={VideoFeedScreen} />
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
