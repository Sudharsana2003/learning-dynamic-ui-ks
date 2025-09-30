// Correctly import the default axios instance (was previously a named import -> undefined)
import apiClient from "../src/api/apiClient";

/**
 * Register an FCM push token for the authenticated user.
 * Backend endpoint: POST /api/notifications/register/
 * Requires Authorization header (added by apiClient interceptor after login).
 */
export const registerFCMTokenAPI = async (token, platform) => {
  if (!apiClient) {
    console.error("[registerFCMTokenAPI] apiClient is undefined – import issue.");
    throw new Error("API client not initialized");
  }
  if (!token) {
    console.warn("[registerFCMTokenAPI] Skipping registration – empty token");
    return;
  }
  try {
    const res = await apiClient.post("/notifications/register/", { token, platform });
    return res.data;
  } catch (err) {
    // Surface concise info while preserving original error for debugger
    const status = err?.response?.status;
    const data = err?.response?.data;
    console.error("[registerFCMTokenAPI] Failed", { status, data });
    throw err;
  }
};

/**
 * Register an Expo push token for the authenticated user.
 * Backend endpoint: POST /api/notifications/register-expo/
 * Requires Authorization header (added by apiClient interceptor after login).
 */
export const registerExpoTokenAPI = async (token, platform) => {
  if (!apiClient) {
    console.error("[registerExpoTokenAPI] apiClient is undefined – import issue.");
    throw new Error("API client not initialized");
  }
  if (!token) {
    console.warn("[registerExpoTokenAPI] Skipping registration – empty token");
    return;
  }
  try {
    const res = await apiClient.post("/notifications/register-expo/", { token, platform });
    return res.data;
  } catch (err) {
    // Surface concise info while preserving original error for debugger
    const status = err?.response?.status;
    const data = err?.response?.data;
    console.error("[registerExpoTokenAPI] Failed", { status, data });
    throw err;
  }
};

/**
 * Register both FCM and Expo push tokens (non-blocking).
 * Attempts to register both tokens independently - failure of one doesn't affect the other.
 */
export const registerAllPushTokens = async (fcmToken, expoToken, platform) => {
  const results = { fcm: null, expo: null };
  
  // Register FCM token (non-blocking)
  if (fcmToken) {
    try {
      results.fcm = await registerFCMTokenAPI(fcmToken, platform);
      console.log("✓ FCM token registered successfully");
    } catch (error) {
      console.error("✗ FCM token registration failed:", error?.response?.data || error.message);
    }
  }

  // Register Expo token (non-blocking)
  if (expoToken) {
    try {
      results.expo = await registerExpoTokenAPI(expoToken, platform);
      console.log("✓ Expo push token registered successfully");
    } catch (error) {
      console.error("✗ Expo token registration failed:", error?.response?.data || error.message);
    }
  }

  return results;
};
