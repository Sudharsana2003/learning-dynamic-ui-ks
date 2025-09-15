import axios from "axios";
import { API_BASE_URL } from "../config/apiConfig";
import * as SecureStore from "expo-secure-store";
import { handleSessionExpired } from "../utils/sessionUtils";

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  timeout: 10000, // 10 sec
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
        "/user/check_user_exists/"
      ].some(endpoint => url.includes(endpoint));
      
      if (!isAuthEndpoint) {
        console.log("Token expired or invalid, handling session expiry...");
        await handleSessionExpired();
      }
    }
    
    return Promise.reject(error);
  }
);

export default apiClient;
