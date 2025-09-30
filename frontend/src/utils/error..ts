import ApiErrorManager from './ApiErrorManager';

/**
 * Extract user-friendly error message from any error object
 * Uses ApiErrorManager for consistent error handling
 */
export const getErrorMessage = (error: any): string => {
  // Use ApiErrorManager for consistent error messages
  return ApiErrorManager.getUserMessage(error);
};

/**
 * Check if error is a network/connectivity issue
 */
export const isNetworkError = (error: any): boolean => {
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.category === 'NETWORK' || apiError.category === 'TIMEOUT';
};

/**
 * Check if error is authentication related
 */
export const isAuthError = (error: any): boolean => {
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.category === 'AUTHENTICATION';
};

/**
 * Check if error should trigger a retry
 */
export const shouldRetryError = (error: any): boolean => {
  const apiError = ApiErrorManager.categorizeError(error);
  return apiError.shouldRetry;
};
