import { Alert } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * Session management utilities for handling authentication state
 */

let navigationRef: any = null;
let signOutFunction: (() => Promise<void>) | null = null;

// Set navigation reference for global navigation
export const setNavigationRef = (ref: any) => {
  navigationRef = ref;
};

// Set sign out function for global access
export const setSignOutFunction = (signOut: () => Promise<void>) => {
  signOutFunction = signOut;
};

// Show session expired alert and navigate to login
export const handleSessionExpired = async () => {
  try {
    // Clear stored tokens
    await SecureStore.deleteItemAsync("accessToken");
    await SecureStore.deleteItemAsync("refreshToken");
    await SecureStore.deleteItemAsync("userId");

    // Call sign out function to update auth context
    if (signOutFunction) {
      await signOutFunction();
    }

    // Show alert
    Alert.alert(
      "Session Expired",
      "Your session has expired. Please log in again.",
      [
        {
          text: "OK",
          onPress: () => {
            // Navigation will be handled by the auth context change
            // The app will automatically navigate to login screen
          },
        },
      ],
      { cancelable: false }
    );
  } catch (error) {
    console.error("Error handling session expiry:", error);
  }
};

// Check if token is expired (basic JWT check)
export const isTokenExpired = (token: string): boolean => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const currentTime = Math.floor(Date.now() / 1000);
    return payload.exp < currentTime;
  } catch {
    return true; // If we can't parse the token, consider it expired
  }
};

// Import token utilities
import { shouldRefreshToken, refreshAccessToken } from './tokenRefresh';

// Global flag to prevent multiple concurrent refresh attempts
let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

// Proactively refresh token if it's close to expiry
export const refreshTokenIfNeeded = async (): Promise<string | null> => {
  try {
    const accessToken = await SecureStore.getItemAsync("accessToken");
    const refreshTokenValue = await SecureStore.getItemAsync("refreshToken");
    
    if (!accessToken || !refreshTokenValue) {
      return null;
    }
    
    // If not close to expiry, return current token
    if (!shouldRefreshToken(accessToken)) {
      return accessToken;
    }
    
    // If already refreshing, wait for that promise
    if (isRefreshing && refreshPromise) {
      return await refreshPromise;
    }
    
    // Start refresh process
    isRefreshing = true;
    refreshPromise = refreshAccessToken(refreshTokenValue);
    
    try {
      const newToken = await refreshPromise;
      return newToken || accessToken; // Return current token if refresh fails
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  } catch (error) {
    console.error("Error in refreshTokenIfNeeded:", error);
    // Return stored token as fallback
    return await SecureStore.getItemAsync("accessToken");
  }
};
