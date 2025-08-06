import React, { useState, useEffect } from "react";
import { View, ActivityIndicator, Text } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
// import * as SecureStore from "expo-secure-store";

import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_400Regular,
  Roboto_700Bold
} from "@expo-google-fonts/roboto";

// Screens
import PhoneNumberVerifyScreen from "./src/screens/PhoneNumberVerifyScreen";
import AddUserInfoScreen from "./src/screens/AddUserInfoScreen";
import OtpVerificationScreen from "./src/screens/OtpVerificationScreen";
import VerificationSuccessScreen from "./src/screens/VerificationSuccessScreen";
import VideoFeedScreen from "./src/screens/VideoFeedScreen";

const Stack = createNativeStackNavigator();

export default function App() {
  const [fontsLoaded] = useFonts({
    Roboto_600SemiBold,
    Roboto_400Regular,
    Roboto_700Bold
  });

  // const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Check if user is logged in (has token)
  // useEffect(() => {
  //   const checkAuth = async () => {
  //     try {
  //       const token = await SecureStore.getItemAsync("accessToken");
  //       if (token) {
  //         setIsAuthenticated(true);
  //       }
  //     } catch (error) {
  //       console.error("Error reading auth token", error);
  //     }
  //     setLoading(false);
  //   };
  //   checkAuth();
  // }, []);

  // Fonts loading
  if (!fontsLoaded) {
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

  // Set Roboto as default font
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAuthenticated ? (
          <>
            {/* Main App */}
            <Stack.Screen name="VideoFeed" component={VideoFeedScreen} />
          </>
        ) : (
          <>
            {/* Auth Flow */}
            <Stack.Screen name="PhoneNumber" component={PhoneNumberVerifyScreen} />
            <Stack.Screen name="AddUserInfoScreen" component={AddUserInfoScreen} />
            <Stack.Screen name="OtpVerificationScreen" component={OtpVerificationScreen} />
            <Stack.Screen name="VerificationSuccessScreen" component={VerificationSuccessScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
