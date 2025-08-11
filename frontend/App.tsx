import { useState, useEffect } from "react";
import { View, ActivityIndicator, Text } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as SecureStore from "expo-secure-store";
import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_400Regular,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";

// Screens
import PhoneNumberVerifyScreen from "./src/screens/PhoneNumberVerifyScreen";
import AddUserInfoScreen from "./src/screens/AddUserInfoScreen";
import OtpVerificationScreen from "./src/screens/OtpVerificationScreen";
import VerificationSuccessScreen from "./src/screens/VerificationSuccessScreen";
import VideoFeedScreen from "./src/screens/VideoFeedScreen";
import SelectLanguageScreen from "./src/screens/SelectLanguageScreen";
import BottomTabNavigator from "./src/navigation/BottomTabNavigator";
import SearchScreen from "./src/screens/SearchScreen";

// Splash
import SplashScreen from "./src/components/SplashScreen";
import HomeScreen from "./src/screens/HomeScreen";

const Stack = createNativeStackNavigator();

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

  // Check token once splash is gone
  useEffect(() => {
    if (!showSplash) {
      const checkAuth = async () => {
        try {
          const token = await SecureStore.getItemAsync("accessToken");
          if (token) {
            setIsAuthenticated(true);
          }
        } catch (error) {
          console.error("Error reading auth token", error);
        }
        setLoading(false);
      };
      checkAuth();
    }
  }, [showSplash]);

  // Show splash
  if (showSplash) {
    return <SplashScreen onAnimationFinish={() => setShowSplash(false)} />;
  }

  // Show loading screen if fonts are still loading or auth in progress
  if (!fontsLoaded || loading) {
    return (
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
    );
  }

  // Set default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            <Stack.Screen name="Root" component={BottomTabNavigator} />
            <Stack.Screen name="Search" component={SearchScreen} />
            <Stack.Screen name="Home" component={HomeScreen} />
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
  );
}
