/**
 * Comprehensive Error Handling Hook
 *
 * Provides a unified interface for handling all types of errors
 * with automatic retry, logging, and user notifications.
 */

import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { useErrorBoundary } from "./useErrorBoundary";
import { usePopup } from "../contexts/PopupContext";
import {
  handleApiError,
  handleNetworkError,
  handleAuthError,
  safeAsync,
  retryWithBackoff,
  ErrorHandlerOptions,
} from "../utils/errorHandlers";
import { trackEvent } from "@/services/posthog";

export interface UseErrorHandlingReturn {
  // Error state
  error: string | null;
  hasError: boolean;
  isRetrying: boolean;

  // Error handlers
  handleError: (
    error: any,
    context: string,
    options?: ErrorHandlerOptions
  ) => void;
  handleNetworkError: (
    error: any,
    context: string,
    retryCallback?: () => void
  ) => void;
  handleAuthError: (
    error: any,
    context: string,
    signOutCallback?: () => void
  ) => void;

  // Safe execution wrappers
  executeWithErrorHandling: <T>(
    operation: () => Promise<T>,
    context: string,
    options?: ErrorHandlerOptions
  ) => Promise<{ data: T | null; error: any | null }>;

  executeWithRetry: <T>(
    operation: () => Promise<T>,
    context: string,
    maxRetries?: number
  ) => Promise<T | null>;

  // State management
  clearError: () => void;
  setError: (error: string) => void;
}

export const useErrorHandling = (
  componentName?: string
): UseErrorHandlingReturn => {
  const [error, setErrorState] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const {
    logCriticalError,
    logNetworkError: logNetworkErr,
    logAsyncError,
  } = useErrorBoundary();
  const { showPopupWithAutoClose } = usePopup(); // Use the auto-close version

  const clearError = useCallback(() => {
    setErrorState(null);
  }, []);

  const setError = useCallback((errorMessage: string) => {
    setErrorState(errorMessage);
  }, []);

  const handleError = useCallback(
    (err: any, context: string, options: ErrorHandlerOptions = {}) => {
      const errorMessage = handleApiError(err, context, {
        ...options,
        logToAnalytics: true,
        showPopupCallback: (popupOptions) =>
          showPopupWithAutoClose(popupOptions),
        onError: async (apiError) => {
          // Log to error boundary for analytics
          if (err instanceof Error) {
            logCriticalError(err, apiError, componentName || context);
          }

          // Track error in PostHog
          await trackEvent("error_occurred", {
            error_type: err?.name || "UnknownError",
            error_message: err?.message || errorMessage,
            error_context: context,
            component: componentName || "Unknown",
            status_code: err?.response?.status,
            platform: Platform.OS,
          });

          options.onError?.(apiError);
        },
      });

      if (!options.showAlert) {
        setErrorState(errorMessage);
      }
    },
    [logCriticalError, componentName, showPopupWithAutoClose]
  );

  const handleNetworkErrorWrapper = useCallback(
    async (err: any, context: string, retryCallback?: () => void) => {
      logNetworkErr(err, context, "GET");

      // Track network error in PostHog
      await trackEvent("network_error_occurred", {
        error_context: context,
        component: componentName || "Unknown",
        has_retry: !!retryCallback,
        platform: Platform.OS,
      });

      handleNetworkError(err, context, retryCallback, (popupOptions) =>
        showPopupWithAutoClose(popupOptions)
      );
    },
    [logNetworkErr, componentName, showPopupWithAutoClose]
  );

  const handleAuthErrorWrapper = useCallback(
    (err: any, context: string, signOutCallback?: () => void) => {
      handleAuthError(err, context, {
        signOutCallback,
        showPopupCallback: (popupOptions) =>
          showPopupWithAutoClose(popupOptions),
      });
    },
    [showPopupWithAutoClose]
  );

  const executeWithErrorHandling = useCallback(
    async <T>(
      operation: () => Promise<T>,
      context: string,
      options: ErrorHandlerOptions = {}
    ): Promise<{ data: T | null; error: any | null }> => {
      clearError();

      try {
        const data = await operation();
        return { data, error: null };
      } catch (err) {
        handleError(err, context, options);
        return { data: null, error: err };
      }
    },
    [handleError, clearError]
  );

  const executeWithRetry = useCallback(
    async <T>(
      operation: () => Promise<T>,
      context: string,
      maxRetries: number = 3
    ): Promise<T | null> => {
      clearError();
      setIsRetrying(true);

      try {
        const result = await retryWithBackoff(operation, maxRetries);
        setIsRetrying(false);
        return result;
      } catch (err) {
        setIsRetrying(false);
        logAsyncError(context, err);
        handleError(err, context, { showAlert: true });
        return null;
      }
    },
    [handleError, clearError, logAsyncError]
  );

  return {
    error,
    hasError: error !== null,
    isRetrying,
    handleError,
    handleNetworkError: handleNetworkErrorWrapper,
    handleAuthError: handleAuthErrorWrapper,
    executeWithErrorHandling,
    executeWithRetry,
    clearError,
    setError,
  };
};

export default useErrorHandling;
