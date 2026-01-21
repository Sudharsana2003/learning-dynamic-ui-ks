import { useCallback } from 'react';
import { useErrorAnalytics } from './useAnalytics';
import AnalyticsService from '../services/AnalyticsService';

/**
 * Enhanced error boundary hook with comprehensive error tracking
 */
export const useErrorBoundary = () => {
  const { logError, logApiCall } = useErrorAnalytics();

  const logCriticalError = useCallback(
    (error: Error, errorInfo?: any, context?: string) => {
      // Log to analytics service
      logError(error.name, error.message, {
        context: context || 'unknown',
        errorInfo,
        stack: error.stack,
      });

      // Enhanced error logging with stack trace
      AnalyticsService.logEvent('critical_error', {
        error_name: error.name,
        error_message: error.message,
        error_stack: error.stack,
        error_context: context,
        error_info: errorInfo,
        timestamp: new Date().toISOString(),
      });

      // Log to console for development
      console.error('Critical Error:', {
        error,
        context,
        errorInfo,
        timestamp: new Date().toISOString(),
      });
    },
    [logError]
  );

  const logNetworkError = useCallback(
    (error: any, url: string, method: string = 'GET') => {
      AnalyticsService.logEvent('network_error', {
        error_message: error.message || 'Network request failed',
        url: url,
        method: method,
        status_code: error.status || error.code || 'unknown',
        timestamp: new Date().toISOString(),
        network_state: navigator.onLine ? 'online' : 'offline',
      });

      logApiCall(url, method, error.status || 500, error.message);
    },
    [logApiCall]
  );

  const logComponentError = useCallback((componentName: string, error: Error, errorInfo?: any) => {
    AnalyticsService.logEvent('component_error', {
      component_name: componentName,
      error_name: error.name,
      error_message: error.message,
      error_stack: error.stack,
      component_stack: errorInfo?.componentStack,
      timestamp: new Date().toISOString(),
    });
  }, []);

  const logAsyncError = useCallback(
    (operation: string, error: any, metadata?: Record<string, any>) => {
      AnalyticsService.logEvent('async_operation_error', {
        operation: operation,
        error_message: error.message || 'Async operation failed',
        error_type: error.name || 'UnknownError',
        timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  return {
    logCriticalError,
    logNetworkError,
    logComponentError,
    logAsyncError,
  };
};

export default useErrorBoundary;
