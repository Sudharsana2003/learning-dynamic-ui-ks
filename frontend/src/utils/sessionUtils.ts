import * as SecureStore from 'expo-secure-store';
import { showConfirmationPopup, ShowPopupOptions } from './popupUtils';

/**
 * Session management utilities for handling authentication state
 */

let navigationRef: any = null;
let signOutFunction: (() => Promise<void>) | null = null;
let popupContextRef: any = null;

// Set popup context reference for direct popup control
export const setPopupContextRef = (popupContext: any) => {
  popupContextRef = popupContext;
};

// Export popup context reference for external access (testing)
export const getPopupContextRef = () => popupContextRef;

// Set navigation reference for global navigation
export const setNavigationRef = (ref: any) => {
  navigationRef = ref;
};

// Get navigation reference for global navigation
export const getNavigationRef = () => navigationRef;

// Set sign out function for global access
export const setSignOutFunction = (signOut: () => Promise<void>) => {
  signOutFunction = signOut;
};

// Track if we've already shown a session expired alert to prevent duplicates
let sessionExpiredAlertShown = false;
let isHandlingSessionExpiry = false; // Track if we're currently processing

// Show session expired alert and navigate to login
export const handleSessionExpired = async (customMessage?: string) => {
  try {
    // Prevent duplicate alerts - check both flags
    if (sessionExpiredAlertShown || isHandlingSessionExpiry) {
      console.log(
        '[SessionUtils] Session expired alert already shown or being processed, skipping duplicate'
      );
      return;
    }

    // Set processing flag immediately to block concurrent calls
    isHandlingSessionExpiry = true;

    // Check if there were actually tokens before showing the alert
    const hadAccessToken = await SecureStore.getItemAsync('accessToken');
    const hadRefreshToken = await SecureStore.getItemAsync('refreshToken');

    // Clear stored tokens
    await SecureStore.deleteItemAsync('accessToken');
    await SecureStore.deleteItemAsync('refreshToken');
    await SecureStore.deleteItemAsync('userId');

    // Call sign out function to update auth context
    if (signOutFunction) {
      await signOutFunction();
    }

    // Only show alert if user actually had an active session that expired
    // Don't show alert on fresh install or if tokens never existed
    // Don't show alert for deactivated accounts
    if ((hadAccessToken || hadRefreshToken) && !customMessage?.includes('deactivated')) {
      sessionExpiredAlertShown = true;

      // Show alert with professional OTT messaging for session timeouts only
      if (popupContextRef?.showPopupWithAutoClose) {
        const popupOptions: ShowPopupOptions = {
          title: 'Session Timed Out',
          message:
            'For your security, your session has timed out. Please sign in again to continue watching.',
          type: 'warning',
          primaryAction: {
            text: 'Sign In',
            onPress: () => {
              // Navigation will be handled by the auth context change
              // The app will automatically navigate to login screen
              // Reset flags immediately
              sessionExpiredAlertShown = false;
              isHandlingSessionExpiry = false;
            },
          },
          secondaryAction: {
            text: 'Cancel',
            onPress: () => {
              // Reset flags when user cancels
              sessionExpiredAlertShown = false;
              isHandlingSessionExpiry = false;
            },
          },
        };
        popupContextRef.showPopupWithAutoClose(popupOptions);
      } else {
        // Fallback to console if no popup callback available
        console.warn(
          'Session Timed Out: For your security, your session has timed out. Please sign in again to continue watching.'
        );
        setTimeout(() => {
          sessionExpiredAlertShown = false;
          isHandlingSessionExpiry = false;
        }, 3000);
      }
    } else {
      console.log(
        '[SessionUtils] No previous session found or account deactivated - silently proceeding to login'
      );
      // Reset flags if no alert was shown
      isHandlingSessionExpiry = false;
    }
  } catch (error) {
    console.error('Error handling session expiry:', error);
    sessionExpiredAlertShown = false; // Reset on error
    isHandlingSessionExpiry = false;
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
    const accessToken = await SecureStore.getItemAsync('accessToken');
    const refreshTokenValue = await SecureStore.getItemAsync('refreshToken');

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
    console.error('Error in refreshTokenIfNeeded:', error);
    // Return stored token as fallback
    return await SecureStore.getItemAsync('accessToken');
  }
};
