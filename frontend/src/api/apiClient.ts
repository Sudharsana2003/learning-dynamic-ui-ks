import axios from "axios";
import { API_BASE_URL } from "../config/apiConfig";
import * as SecureStore from "expo-secure-store";
import { handleSessionExpired } from "../utils/sessionUtils";
import Constants from "expo-constants";

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/$/, '')}/api`, // Remove trailing slash to prevent double slashes
  timeout: 30000, // 30 sec - longer timeout for video operations
  headers: {
    "Content-Type": "application/json",
  },
});

// Request Interceptor → Add Auth Token if available
apiClient.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Add app version header for forced update support
  try {
    const version = Constants?.expoConfig?.version || "1.0.0";
    config.headers["X-App-Version"] = version;
  } catch (e) {
    // Fallback version if Constants fails
    config.headers["X-App-Version"] = "1.0.0";
  }
  console.log("API Request:", {
    url: `${config.baseURL}${config.url}`,
    method: config.method?.toUpperCase(),
    headers: config.headers,
    params: config.params,
    data: config.data,
  });

  return config;
});

// Response Interceptor → Handle errors globally
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    console.error("API Error:", error?.response || error.message);

    // Handle 401 Unauthorized errors (token expired/invalid)
    if (error.response?.status === 401) {
      // Avoid handling session expiry for login/auth endpoints
      const url = error.config?.url || "";
      const isAuthEndpoint = [
        "/user/send_otp/",
        "/user/verify_otp/",
        "/user/check_user_exists/",
      ].some((endpoint) => url.includes(endpoint));

      if (!isAuthEndpoint) {
        console.log("Token expired or invalid, handling session expiry...");
        await handleSessionExpired();
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
