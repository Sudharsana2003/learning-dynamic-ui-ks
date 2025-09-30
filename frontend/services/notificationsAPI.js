// Correctly import the default axios instance (was previously a named import -> undefined)
import apiClient from "../src/api/apiClient";

/**
 * Register an FCM / Expo push token for the authenticated user.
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
