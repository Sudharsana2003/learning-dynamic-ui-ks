/**
 * Global Error Handling Utilities
 *
 * Provides centralized error handling functions for consistent error
 * management across the application with graceful degradation.
 */

import { Platform } from "react-native";
import ApiErrorManager from "./ApiErrorManager";
import AnalyticsService from "../services/AnalyticsService";
import { authManager } from "./AuthManager";
import {
  showErrorPopup,
  showConfirmationPopup,
  ShowPopupOptions,
} from "./popupUtils";

// Global reference to popup context for direct access
let globalPopupContext: any = null;

export const setPopupContext = (popupContext: any) => {
  globalPopupContext = popupContext;
};

export interface ErrorHandlerOptions {
  showAlert?: boolean;
  logToAnalytics?: boolean;
  fallbackMessage?: string;
  retryCallback?: () => void;
  onError?: (error: any) => void;
  showPopupCallback?: (options: any) => void; // New option for styled popups
}

/**
 * Handle API errors with user-friendly messages and optional retry
 */
export const handleApiError = (
  error: any,
  context: string,
  options: ErrorHandlerOptions = {}
): string => {
  const {
    showAlert = true,
    logToAnalytics = true,
    fallbackMessage = "Something went wrong. Please try again.",
    retryCallback,
    onError,
  } = options;

  // Categorize the error
  const apiError = ApiErrorManager.categorizeError(error);
  const userMessage = apiError.message || fallbackMessage;

  // Log to analytics
  if (logToAnalytics) {
    AnalyticsService.logEvent("api_error_handled", {
      context,
      error_category: apiError.category,
      error_message: userMessage,
      status_code: apiError.statusCode,
      timestamp: new Date().toISOString(),
    });
  }

  // Call custom error handler
  onError?.(apiError);

  // Show user-friendly alert
  if (showAlert) {
    if (retryCallback && apiError.shouldRetry) {
      const popupOptions = showConfirmationPopup(
        "Error",
        userMessage,
        retryCallback,
        undefined, // No cancel callback needed
        "Retry",
        "Cancel"
      );

      // Use provided popup callback or fallback to console
      if (options.showPopupCallback) {
        options.showPopupCallback(popupOptions);
      } else {
        console.warn("Error (with retry):", userMessage);
      }
    } else {
      // Create error popup with auto-close functionality
      const popupOptions = showErrorPopup("Error", userMessage);

      // Use provided popup callback or fallback to console
      if (options.showPopupCallback) {
        options.showPopupCallback(popupOptions);
      } else {
        console.warn("Error:", userMessage);
      }
    }
  }

  return userMessage;
};

/**
 * Handle network errors specifically
 */
export const handleNetworkError = (
  error: any,
  context: string,
  retryCallback?: () => void,
  showPopupCallback?: (options: any) => void
): void => {
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

  const message = isOnline
    ? "Unable to connect to the server. Please check your internet connection and try again."
    : "You appear to be offline. Please check your internet connection.";

  handleApiError(error, context, {
    showAlert: true,
    fallbackMessage: message,
    retryCallback,
    showPopupCallback,
  });
};

/**
 * Handle authentication errors with automatic recovery attempt
 */
export const handleAuthError = async (
  error: any,
  context: string,
  options: {
    retryCallback?: () => void;
    signOutCallback?: () => void;
    showPopupCallback?: (options: any) => void; // New option for styled popups
  } = {}
): Promise<void> => {
  const { retryCallback, signOutCallback, showPopupCallback } = options;
  const apiError = ApiErrorManager.categorizeError(error);

  if (apiError.category === "AUTHENTICATION") {
    // Try to recover authentication automatically
    const isAuthenticated = await authManager.isAuthenticated();

    if (!isAuthenticated) {
      // Clear auth data and show sign-in prompt
      await authManager.clearAuth();

      // Create popup options with proper button actions that work with PopupContext
      const popupOptions: ShowPopupOptions = {
        title: "Session Expired",
        message: "Your session has expired. Please sign in again.",
        type: "warning",
        primaryAction: {
          text: "Sign In",
          onPress: () => {
            signOutCallback?.();
          },
        },
        secondaryAction: {
          text: "Cancel",
          onPress: () => {
            // Popup will auto-close, no additional action needed
          },
        },
      };

      // Use global popup context or provided callback or fallback to console
      if (globalPopupContext?.showPopupWithAutoClose) {
        globalPopupContext.showPopupWithAutoClose(popupOptions);
      } else if (showPopupCallback) {
        showPopupCallback(popupOptions);
      } else {
        console.warn(
          "Session Expired: Your session has expired. Please sign in again."
        );
        signOutCallback?.(); // Still call signOut if no popup available
      }
    } else if (retryCallback) {
      // Authentication recovered, retry the original operation
      setTimeout(() => {
        retryCallback();
      }, 500);
    }
  } else {
    handleApiError(error, context);
  }
};

/**
 * Handle service unavailable errors with graceful degradation
 */
export const handleServiceUnavailable = (
  serviceName: string,
  fallbackData?: any
): any => {
  if (__DEV__) {
    console.warn(`[${serviceName}] Service unavailable, using fallback`);
  }

  AnalyticsService.logEvent("service_degraded", {
    service_name: serviceName,
    fallback_used: !!fallbackData,
    timestamp: new Date().toISOString(),
  });

  return fallbackData || null;
};

/**
 * Safely execute async operations with error handling
 */
export const safeAsync = async <T>(
  operation: () => Promise<T>,
  context: string,
  options: ErrorHandlerOptions = {}
): Promise<{ data: T | null; error: any | null }> => {
  try {
    const data = await operation();
    return { data, error: null };
  } catch (error) {
    const errorMessage = handleApiError(error, context, {
      ...options,
      showAlert: options.showAlert ?? false, // Don't show alert by default
    });

    if (__DEV__) {
      console.error(`[safeAsync] ${context}:`, error);
    }

    return { data: null, error: errorMessage };
  }
};

/**
 * Retry an async operation with exponential backoff
 */
export const retryWithBackoff = async <T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 1000
): Promise<T> => {
  let lastError: any;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      // Don't retry if it's not a retryable error
      const apiError = ApiErrorManager.categorizeError(error);
      if (!apiError.shouldRetry) {
        throw error;
      }

      // Wait before retrying (exponential backoff)
      if (attempt < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
};

/**
 * Handle component-level errors
 */
export const handleComponentError = (
  error: Error,
  componentName: string,
  errorInfo?: any
): void => {
  if (__DEV__) {
    console.error(`[${componentName}] Component error:`, error, errorInfo);
  }

  AnalyticsService.logEvent("component_error", {
    component_name: componentName,
    error_name: error.name,
    error_message: error.message,
    error_stack: error.stack,
    timestamp: new Date().toISOString(),
  });
};

/**
 * Create a safe callback that won't crash if it throws
 */
export const safeCallback = <T extends (...args: any[]) => any>(
  callback: T,
  context: string
): T => {
  return ((...args: any[]) => {
    try {
      return callback(...args);
    } catch (error) {
      if (__DEV__) {
        console.error(`[safeCallback] ${context}:`, error);
      }

      AnalyticsService.logEvent("callback_error", {
        context,
        error_message: error instanceof Error ? error.message : String(error),
        timestamp: new Date().toISOString(),
      });
    }
  }) as T;
};

export default {
  handleApiError,
  handleNetworkError,
  handleAuthError,
  handleServiceUnavailable,
  safeAsync,
  retryWithBackoff,
  handleComponentError,
  safeCallback,
};
