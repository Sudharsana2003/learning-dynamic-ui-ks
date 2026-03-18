import axios, {
  AxiosError,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import { API_BASE_URL } from '../config/apiConfig';
import * as SecureStore from 'expo-secure-store';
import { handleSessionExpired } from '../utils/sessionUtils';
import Constants from 'expo-constants';
import ApiErrorManager from '../utils/ApiErrorManager';
import i18n from '../i18n';
import { authManager } from '../utils/AuthManager';
import { ErrorType } from '../types/tokenManager';

// ============================================================================
// ERROR CLASSIFICATION
// ============================================================================

/**
 * Classify error type for proper handling
 * Auth errors (401) trigger logout
 * 403s are content-level forbidden (show disabled, coming soon) — NOT session errors
 * Network errors trigger retry without logout
 */
function classifyErrorType(error: AxiosError): ErrorType {
  // 401 = unauthenticated → trigger token refresh / logout
  if (error.response?.status === 401) {
    return ErrorType.AUTH_ERROR;
  }

  // 403: only account deactivation is a true auth error; everything else
  // (disabled show, coming soon, permission denied) is a content-level error
  if (error.response?.status === 403) {
    const data = error.response?.data as any;
    if (data?.code === 'account_deactivated' || data?.detail?.includes('deactivated')) {
      return ErrorType.AUTH_ERROR;
    }
    return ErrorType.CLIENT_ERROR;
  }

  // Network errors (no response from server)
  if (!error.response) {
    // Check specific network error codes
    if (
      error.code === 'ECONNABORTED' ||
      error.code === 'ETIMEDOUT' ||
      error.message?.includes('Network Error') ||
      error.message?.includes('timeout')
    ) {
      return ErrorType.NETWORK_ERROR;
    }
  }

  // Server errors (5xx)
  if (error.response?.status && error.response.status >= 500) {
    return ErrorType.SERVER_ERROR;
  }

  // Client errors (4xx except 401/403)
  if (error.response?.status && error.response.status >= 400 && error.response.status < 500) {
    return ErrorType.CLIENT_ERROR;
  }

  return ErrorType.UNKNOWN_ERROR;
}

// ============================================================================
// CONFIGURATION
// ============================================================================

// Centralized list of endpoints that don't require authentication
const PUBLIC_ENDPOINTS = [
  '/user/send_otp',
  '/user/verify_otp',
  '/user/check_user_exists',
  '/user/token/refresh',
  '/user/validate_token',
  '/user/apple_auth',
];

// Request tracking for retries
interface RetryConfig {
  retryCount: number;
  lastRetryTime: number;
}

const requestRetryMap = new Map<string, RetryConfig>();

// Global flag to track if auth error is being handled
let isHandlingAuthError = false;

// ============================================================================
// AXIOS INSTANCE
// ============================================================================

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/$/, '')}/api`, // Remove trailing slash to prevent double slashes
  timeout: 30000, // 30 sec - longer timeout for video operations
  headers: {
    'Content-Type': 'application/json',
  },
});

// ============================================================================
// REQUEST INTERCEPTOR
// ============================================================================

/**
 * Request Interceptor
 * - Validates and attaches JWT token before each request
 * - Adds version header for forced update checks
 * - Adds language header for translation support
 * - Tracks request performance in development mode
 */
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    try {
      // Get valid authentication token (industry standard approach)
      // This ensures token is fresh before making any API call
      const token = await authManager.getValidToken();

      // Check if this is a public endpoint that doesn't require authentication
      const isPublicEndpoint = PUBLIC_ENDPOINTS.some((endpoint) => config.url?.includes(endpoint));

      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      } else if (config.url && !isPublicEndpoint) {
        if (__DEV__) {
          console.warn('No valid token for authenticated endpoint:', config.url);
        }
      }

      // Add app version header for forced update support
      try {
        const version = Constants?.expoConfig?.version || '1.0.0';
        if (config.headers) {
          config.headers['X-App-Version'] = version;
        }
      } catch (e) {
        // Fallback version if Constants fails
        if (config.headers) {
          config.headers['X-App-Version'] = '1.0.0';
        }
      }

      // Add device's app language header for translation support
      // Use i18n current language which follows device language settings
      try {
        const appLanguage = i18n.language || 'en';
        if (config.headers) {
          config.headers['Accept-Language'] = appLanguage;
        }
      } catch (e) {
        // Silently fail - translation will use default language
        if (__DEV__) {
          console.warn('Failed to get app language for API header:', e);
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

        console.log('API Request:', {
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
        console.error('Request interceptor error:', error);
      }
      return config;
    }
  },
  (error: AxiosError) => {
    if (__DEV__) {
      console.error('Request interceptor rejection:', error);
    }
    return Promise.reject(error);
  }
);

// ============================================================================
// RESPONSE INTERCEPTOR
// ============================================================================

/**
 * Response Interceptor
 * - Handles authentication errors with token recovery
 * - Retries network/server errors with exponential backoff
 * - Tracks response performance in development mode
 * - Clears retry tracking on successful responses
 */
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    // Log response time in development
    if (__DEV__) {
      const requestStartTime = (response.config as any).requestStartTime;
      if (requestStartTime) {
        const duration = Date.now() - requestStartTime;
        console.log(
          `API Response: ${response.config.method?.toUpperCase()} ${response.config.url} - ${duration}ms`
        );
      }
    }

    // Clear retry tracking on successful response
    const requestKey = `${response.config.method}:${response.config.url}`;
    requestRetryMap.delete(requestKey);

    return response;
  },
  async (error: AxiosError) => {
    const originalConfig = error.config as AxiosRequestConfig & { _retry?: boolean };

    // Classify error type for proper handling
    const errorType = classifyErrorType(error);

    // Categorize the error using ApiErrorManager
    const apiError = ApiErrorManager.categorizeError(error);

    // Log error in development mode
    if (__DEV__) {
      console.error('API Error:', {
        url: originalConfig?.url,
        method: originalConfig?.method,
        status: error.response?.status,
        errorType: errorType,
        category: apiError.category,
        message: apiError.message,
        code: error.code,
      });
    }

    // ------------------------------------------------------------------------
    // Authentication Errors (401/403) - Token recovery or logout
    // ------------------------------------------------------------------------

    // Handle Authentication Errors (401/403) - These require logout
    if (errorType === ErrorType.AUTH_ERROR) {
      // If already handling an auth error globally, reject silently to prevent duplicate alerts
      if (isHandlingAuthError) {
        if (__DEV__) {
          console.log('Auth error already being handled globally, skipping duplicate handling');
        }
        return Promise.reject(error);
      }

      // Check if this is a deactivated account error
      const errorData = error.response?.data as any;
      const isDeactivated =
        errorData?.code === 'account_deactivated' || errorData?.detail?.includes('deactivated');

      if (isDeactivated) {
        if (__DEV__) {
          console.warn('Account deactivated error detected:', errorData?.detail);
        }

        // Set flag to prevent concurrent auth error handling
        isHandlingAuthError = true;

        // Clear user session and show deactivation alert (only once)
        await handleSessionExpired(
          errorData?.detail ||
            'Your account has been deactivated. Please contact support for assistance.'
        );

        // Keep flag set - user must login again to reset
        return Promise.reject(error);
      }

      // Avoid handling session expiry for public/auth endpoints
      const url = originalConfig?.url || '';
      const isAuthEndpoint = PUBLIC_ENDPOINTS.some((endpoint) => url.includes(endpoint));

      if (!isAuthEndpoint && originalConfig && !originalConfig._retry) {
        if (__DEV__) {
          console.log('Authentication error - attempting token recovery for:', originalConfig.url);
        }

        try {
          // Check if we have tokens before attempting refresh
          const hasAccessToken = await SecureStore.getItemAsync('accessToken');
          const hasRefreshToken = await SecureStore.getItemAsync('refreshToken');

          // If no tokens exist at all, this is likely a fresh install or already logged out
          // Don't trigger session expired alert - just reject silently
          if (!hasAccessToken && !hasRefreshToken) {
            if (__DEV__) {
              console.log('No tokens found - likely fresh install or already logged out');
            }
            return Promise.reject(error);
          }

          // Use auth manager for safe token refresh
          let newToken: string | null = null;
          try {
            newToken = await authManager.getValidToken();
          } catch (refreshError: any) {
            // If network error during refresh, keep user logged in
            if (refreshError.isNetworkError) {
              if (__DEV__) {
                console.log('Network error during token refresh - keeping user logged in');
              }
              return Promise.reject(refreshError);
            }
            // Other errors, let it fall through
            throw refreshError;
          }

          if (newToken) {
            if (__DEV__) {
              console.log('Token recovery successful, retrying request');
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
              console.warn('Token recovery failed - no valid token available');
            }
          }
        } catch (refreshError) {
          if (__DEV__) {
            console.error('Token recovery failed:', refreshError);
          }
          // If refresh fails, proceed to session expiry handling
        }

        // If we reach here, token refresh failed - trigger logout (only once)
        if (!isHandlingAuthError) {
          isHandlingAuthError = true;

          if (__DEV__) {
            console.log('Auth error unrecoverable - handling session expiry...');
          }
          await handleSessionExpired();
        }
      }

      return Promise.reject(error);
    }

    // ------------------------------------------------------------------------
    // Network & Server Errors - Automatic retry with exponential backoff
    // ------------------------------------------------------------------------

    // Handle Network Errors - Retry without logout
    if (errorType === ErrorType.NETWORK_ERROR || errorType === ErrorType.SERVER_ERROR) {
      if (originalConfig && !originalConfig._retry) {
        const requestKey = `${originalConfig.method}:${originalConfig.url}`;
        const retryInfo = requestRetryMap.get(requestKey) || { retryCount: 0, lastRetryTime: 0 };

        // Network errors (offline, timeout) are likely transient → retry more.
        // Server errors (500) are usually persistent bugs → retry once in case of deploy/restart.
        const maxRetries = errorType === ErrorType.NETWORK_ERROR ? 3 : 1;

        if (retryInfo.retryCount < maxRetries) {
          retryInfo.retryCount += 1;
          retryInfo.lastRetryTime = Date.now();
          requestRetryMap.set(requestKey, retryInfo);

          // Mark as retry to prevent infinite loops
          originalConfig._retry = true;

          // Calculate delay with exponential backoff (1s, 2s, 4s)
          const delay = Math.min(1000 * Math.pow(2, retryInfo.retryCount - 1), 4000);

          if (__DEV__) {
            console.log(
              `Network/Server error - retrying request (attempt ${retryInfo.retryCount}/${maxRetries}) after ${delay}ms:`,
              requestKey
            );
          }

          // Wait before retrying
          await new Promise((resolve) => setTimeout(resolve, delay));

          try {
            // Retry the request
            return await apiClient.request(originalConfig);
          } catch (retryError) {
            // If retry also fails, continue to rejection
            if (__DEV__) {
              console.error('Retry failed:', retryError);
            }
          }
        } else {
          // Max retries reached
          requestRetryMap.delete(requestKey);
          if (__DEV__) {
            console.log(
              `Max retries (${maxRetries}) reached for network/server error:`,
              requestKey
            );
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // Fallback Retry Logic - Handle other retryable errors
    // ------------------------------------------------------------------------

    // Retry logic for other retryable errors (original behavior)
    // Skip if already handled by auth or network error retry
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
          console.log(
            `Retrying request (attempt ${retryInfo.retryCount}) after ${delay}ms:`,
            requestKey
          );
        }

        // Wait before retrying
        await new Promise((resolve) => setTimeout(resolve, delay));

        try {
          // Retry the request
          return await apiClient.request(originalConfig);
        } catch (retryError) {
          // If retry also fails, continue to rejection
          if (__DEV__) {
            console.error('Retry failed:', retryError);
          }
        }
      } else {
        // Max retries reached
        requestRetryMap.delete(requestKey);
        if (__DEV__) {
          console.log('Max retries reached for:', requestKey);
        }
      }
    }

    return Promise.reject(error);
  }
);

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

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
  if (axios.isAxiosError(error)) {
    const errorType = classifyErrorType(error);
    return errorType === ErrorType.NETWORK_ERROR;
  }
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.category === 'NETWORK' || apiError.category === 'TIMEOUT';
};

/**
 * Helper function to check if error is authentication related
 */
export const isAuthError = (error: any): boolean => {
  if (axios.isAxiosError(error)) {
    const errorType = classifyErrorType(error);
    return errorType === ErrorType.AUTH_ERROR;
  }
  return false;
};

/**
 * Helper function to get error type classification
 */
export const getErrorType = (error: any): ErrorType => {
  if (axios.isAxiosError(error)) {
    return classifyErrorType(error);
  }
  return ErrorType.UNKNOWN_ERROR;
};

/**
 * Helper function to check if request should be retried
 */
export const shouldRetryRequest = (error: any): boolean => {
  if (axios.isAxiosError(error)) {
    const errorType = classifyErrorType(error);
    // Network and server errors should be retried
    return errorType === ErrorType.NETWORK_ERROR || errorType === ErrorType.SERVER_ERROR;
  }
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.shouldRetry;
};

/**
 * Reset auth error handling flag (called after successful login)
 */
export const resetAuthErrorHandling = () => {
  isHandlingAuthError = false;
  if (__DEV__) {
    console.log('Auth error handling flag reset');
  }
};

/**
 * Update the API client base URL at runtime (used by environment switcher)
 */
export const updateApiClientBaseUrl = (baseUrl: string): void => {
  apiClient.defaults.baseURL = `${baseUrl.replace(/\/$/, '')}/api`;
};

export default apiClient;
