import axios, { AxiosError, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { API_BASE_URL } from "../config/apiConfig";
import * as SecureStore from "expo-secure-store";
import { handleSessionExpired } from "../utils/sessionUtils";
import Constants from "expo-constants";
import ApiErrorManager from "../utils/ApiErrorManager";
import i18n from "../i18n";
import { authManager } from "../utils/AuthManager";

// Centralized list of endpoints that don't require authentication
const PUBLIC_ENDPOINTS = [
  "/user/send_otp",
  "/user/verify_otp",
  "/user/check_user_exists", 
  "/user/token/refresh",
  "/user/validate_token"
];

// Request tracking for retries
interface RetryConfig {
  retryCount: number;
  lastRetryTime: number;
}

const requestRetryMap = new Map<string, RetryConfig>();

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/$/, '')}/api`, // Remove trailing slash to prevent double slashes
  timeout: 30000, // 30 sec - longer timeout for video operations
  headers: {
    "Content-Type": "application/json",
  },
});

// Request Interceptor → Add Auth Token and tracking
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    try {
      // Get valid authentication token (industry standard approach)
      // This ensures token is fresh before making any API call
      const token = await authManager.getValidToken();
      
      // Check if this is a public endpoint that doesn't require authentication
      const isPublicEndpoint = PUBLIC_ENDPOINTS.some(endpoint => config.url?.includes(endpoint));
      
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      } else if (config.url && !isPublicEndpoint) {
        if (__DEV__) {
          console.warn("No valid token for authenticated endpoint:", config.url);
        }
      }

      // Add app version header for forced update support
      try {
        const version = Constants?.expoConfig?.version || "1.0.0";
        if (config.headers) {
          config.headers["X-App-Version"] = version;
        }
      } catch (e) {
        // Fallback version if Constants fails
        if (config.headers) {
          config.headers["X-App-Version"] = "1.0.0";
        }
      }

      // Add device's app language header for translation support
      // Use i18n current language which follows device language settings
      try {
        const appLanguage = i18n.language || 'en';
        if (config.headers) {
          config.headers["Accept-Language"] = appLanguage;
        }
      } catch (e) {
        // Silently fail - translation will use default language
        if (__DEV__) {
          console.warn("Failed to get app language for API header:", e);
        }
      }

      // Add request timestamp for performance tracking
      (config as any).requestStartTime = Date.now();

      // Log request in development mode only (without sensitive data)
      if (__DEV__) {
        const safeHeaders = { ...config.headers };
        // Remove sensitive headers from logs
        delete safeHeaders.Authorization;
        delete safeHeaders.authorization;
        
        console.log("API Request:", {
          url: `${config.baseURL}${config.url}`,
          method: config.method?.toUpperCase(),
          headers: safeHeaders,
          params: config.params,
          data: config.data, // Request body (check if this contains sensitive data)
        });
      }

      return config;
    } catch (error) {
      if (__DEV__) {
        console.error("Request interceptor error:", error);
      }
      return config;
    }
  },
  (error: AxiosError) => {
    if (__DEV__) {
      console.error("Request interceptor rejection:", error);
    }
    return Promise.reject(error);
  }
);

// Response Interceptor → Handle errors globally with retry logic
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    // Log response time in development
    if (__DEV__) {
      const requestStartTime = (response.config as any).requestStartTime;
      if (requestStartTime) {
        const duration = Date.now() - requestStartTime;
        console.log(`API Response: ${response.config.method?.toUpperCase()} ${response.config.url} - ${duration}ms`);
      }
    }

    // Clear retry tracking on successful response
    const requestKey = `${response.config.method}:${response.config.url}`;
    requestRetryMap.delete(requestKey);

    return response;
  },
  async (error: AxiosError) => {
    const originalConfig = error.config as AxiosRequestConfig & { _retry?: boolean };

    // Categorize the error using ApiErrorManager
    const apiError = ApiErrorManager.categorizeError(error);

    // Log error in development mode
    if (__DEV__) {
      console.error("API Error:", {
        url: originalConfig?.url,
        method: originalConfig?.method,
        status: error.response?.status,
        category: apiError.category,
        message: apiError.message,
      });
    }

    // Handle 401 Unauthorized errors (token expired/invalid)
    if (error.response?.status === 401) {
      // Avoid handling session expiry for public/auth endpoints
      const url = originalConfig?.url || "";
      const isAuthEndpoint = PUBLIC_ENDPOINTS.some((endpoint) => url.includes(endpoint));

      if (!isAuthEndpoint && originalConfig && !originalConfig._retry) {
        if (__DEV__) {
          console.log("401 error - attempting token recovery for:", originalConfig.url);
        }
        
        try {
          // Check if we have tokens before attempting refresh
          const hasAccessToken = await SecureStore.getItemAsync('accessToken');
          const hasRefreshToken = await SecureStore.getItemAsync('refreshToken');
          
          // If no tokens exist at all, this is likely a fresh install or already logged out
          // Don't trigger session expired alert - just reject silently
          if (!hasAccessToken && !hasRefreshToken) {
            if (__DEV__) {
              console.log("No tokens found - likely fresh install or already logged out");
            }
            return Promise.reject(error);
          }
          
          // Use auth manager for safe token refresh
          const newToken = await authManager.getValidToken();
          
          if (newToken) {
            if (__DEV__) {
              console.log("Token recovery successful, retrying request");
            }
            
            // Update the failed request with new token
            if (originalConfig.headers) {
              originalConfig.headers.Authorization = `Bearer ${newToken}`;
            }
            
            // Mark as retry to prevent infinite loops
            originalConfig._retry = true;
            
            // Retry the original request
            return await apiClient.request(originalConfig);
          } else {
            if (__DEV__) {
              console.warn("Token recovery failed - no valid token available");
            }
          }
        } catch (refreshError) {
          if (__DEV__) {
            console.error("Token recovery failed:", refreshError);
          }
          // If refresh fails, proceed to session expiry handling
        }
        
        // If we reach here, token refresh failed or no refresh token available
        if (__DEV__) {
          console.log("Token refresh unsuccessful, handling session expiry...");
        }
        await handleSessionExpired();
      }
      
      return Promise.reject(error);
    }

    // Retry logic for retryable errors
    if (originalConfig && !originalConfig._retry && apiError.shouldRetry) {
      const requestKey = `${originalConfig.method}:${originalConfig.url}`;
      const retryInfo = requestRetryMap.get(requestKey) || { retryCount: 0, lastRetryTime: 0 };

      // Check if we should retry
      if (ApiErrorManager.shouldRetry(apiError, retryInfo.retryCount)) {
        retryInfo.retryCount += 1;
        retryInfo.lastRetryTime = Date.now();
        requestRetryMap.set(requestKey, retryInfo);

        // Mark as retry to prevent infinite loops
        originalConfig._retry = true;

        // Calculate delay with exponential backoff
        const delay = ApiErrorManager.calculateRetryDelay(retryInfo.retryCount - 1);

        if (__DEV__) {
          console.log(`Retrying request (attempt ${retryInfo.retryCount}) after ${delay}ms:`, requestKey);
        }

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));

        try {
          // Retry the request
          return await apiClient.request(originalConfig);
        } catch (retryError) {
          // If retry also fails, continue to rejection
          if (__DEV__) {
            console.error("Retry failed:", retryError);
          }
        }
      } else {
        // Max retries reached
        requestRetryMap.delete(requestKey);
        if (__DEV__) {
          console.log("Max retries reached for:", requestKey);
        }
      }
    }

    return Promise.reject(error);
  }
);

/**
 * Helper function to get user-friendly error message
 */
export const getApiErrorMessage = (error: any): string => {
  return ApiErrorManager.getUserMessage(error);
};

/**
 * Helper function to check if error is network related
 */
export const isNetworkError = (error: any): boolean => {
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.category === 'NETWORK' || apiError.category === 'TIMEOUT';
};

/**
 * Helper function to check if request should be retried
 */
export const shouldRetryRequest = (error: any): boolean => {
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.shouldRetry;
};

export default apiClient;
