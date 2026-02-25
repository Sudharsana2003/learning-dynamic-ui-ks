/**
 * API Error Manager
 *
 * Centralized error handling and cache invalidation for API requests.
 * Handles error categorization, retry logic, and automatic cache cleanup.
 *
 * @version 1.0.0
 * @created 2025-10-01
 */

import { AxiosError } from 'axios';
import { clearCacheCategory } from './cacheManager';

export enum ErrorCategory {
  NETWORK = 'NETWORK',
  AUTHENTICATION = 'AUTHENTICATION',
  AUTHORIZATION = 'AUTHORIZATION',
  VALIDATION = 'VALIDATION',
  SERVER = 'SERVER',
  TIMEOUT = 'TIMEOUT',
  UNKNOWN = 'UNKNOWN',
}

export interface ApiError {
  category: ErrorCategory;
  message: string;
  statusCode?: number;
  originalError: any;
  timestamp: Date;
  shouldRetry: boolean;
  shouldInvalidateCache: boolean;
}

export interface RetryConfig {
  maxRetries: number;
  initialDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
  retryableStatuses: number[];
}

class ApiErrorManager {
  private static instance: ApiErrorManager;
  private errorLog: ApiError[] = [];
  private readonly MAX_ERROR_LOG_SIZE = 50;

  private readonly DEFAULT_RETRY_CONFIG: RetryConfig = {
    maxRetries: 3,
    initialDelay: 1000, // 1 second
    maxDelay: 10000, // 10 seconds
    backoffMultiplier: 2,
    retryableStatuses: [408, 500, 502, 503, 504],
  };

  private constructor() {}

  public static getInstance(): ApiErrorManager {
    if (!ApiErrorManager.instance) {
      ApiErrorManager.instance = new ApiErrorManager();
    }
    return ApiErrorManager.instance;
  }

  /**
   * Categorize and process an error from an API call
   */
  public categorizeError(error: any): ApiError {
    const timestamp = new Date();
    let category = ErrorCategory.UNKNOWN;
    let message = 'An unexpected error occurred';
    let statusCode: number | undefined;
    let shouldRetry = false;
    let shouldInvalidateCache = false;

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      category = ErrorCategory.TIMEOUT;
      message = 'Request timed out. Please check your connection and try again.';
      shouldRetry = true;
    } else if (error.code === 'ERR_NETWORK' || error.message?.includes('Network Error')) {
      category = ErrorCategory.NETWORK;
      message = 'Network error. Please check your internet connection.';
      shouldRetry = true;
    } else if (error.response) {
      const axiosError = error as AxiosError;
      statusCode = axiosError.response?.status;

      switch (statusCode) {
        case 400:
          category = ErrorCategory.VALIDATION;
          message = this.extractErrorMessage(axiosError) || 'Invalid request data';
          break;
        case 401:
          category = ErrorCategory.AUTHENTICATION;
          message = 'Authentication required. Please sign in again.';
          shouldInvalidateCache = true;
          break;
        case 403:
          category = ErrorCategory.AUTHORIZATION;
          message =
            this.extractErrorMessage(axiosError) ||
            'You do not have permission to access this resource.';
          break;
        case 404:
          category = ErrorCategory.VALIDATION;
          message = this.extractErrorMessage(axiosError) || 'The requested resource was not found.';
          break;
        case 408:
          category = ErrorCategory.TIMEOUT;
          message = 'Request timeout. Please try again.';
          shouldRetry = true;
          break;
        case 429:
          category = ErrorCategory.SERVER;
          message = 'Too many requests. Please wait a moment and try again.';
          shouldRetry = false;
          break;
        case 500:
        case 502:
        case 503:
        case 504:
          category = ErrorCategory.SERVER;
          message = this.extractErrorMessage(axiosError) || 'Server error. Please try again later.';
          shouldRetry = true;
          shouldInvalidateCache = true;
          break;
        default:
          category = ErrorCategory.UNKNOWN;
          message = this.extractErrorMessage(axiosError) || 'An error occurred. Please try again.';
      }
    }

    const apiError: ApiError = {
      category,
      message,
      statusCode,
      originalError: error,
      timestamp,
      shouldRetry,
      shouldInvalidateCache,
    };

    this.logError(apiError);

    // Handle cache invalidation if needed
    if (shouldInvalidateCache) {
      this.invalidateRelevantCache(error);
    }

    return apiError;
  }

  /**
   * Extract user-friendly error message from axios error response
   */
  private extractErrorMessage(error: AxiosError): string | null {
    const data = error.response?.data as any;

    if (!data) return null;

    // Try common error message fields
    if (typeof data === 'string') return data;
    if (data.message) return data.message;
    if (data.error) return typeof data.error === 'string' ? data.error : data.error.message;
    if (data.detail) return data.detail;
    if (data.errors) {
      // Handle validation errors
      if (Array.isArray(data.errors)) {
        return data.errors.join(', ');
      } else if (typeof data.errors === 'object') {
        return Object.values(data.errors).flat().join(', ');
      }
    }

    return null;
  }

  /**
   * Invalidate cache based on error context
   */
  private async invalidateRelevantCache(error: any): Promise<void> {
    try {
      const url = error.config?.url || '';

      if (__DEV__) {
        console.log('[ApiErrorManager] Invalidating cache for error on:', url);
      }

      // Determine which cache category to clear based on the URL
      if (url.includes('/episode') || url.includes('/video')) {
        await clearCacheCategory('episodeData');
      } else if (url.includes('/auth') || url.includes('/user')) {
        await clearCacheCategory('authentication');
      }

      // For 401 errors, always clear authentication cache
      if (error.response?.status === 401) {
        await clearCacheCategory('authentication');
      }
    } catch (cacheError) {
      if (__DEV__) {
        console.warn('[ApiErrorManager] Failed to invalidate cache:', cacheError);
      }
    }
  }

  /**
   * Calculate delay for retry attempt with exponential backoff
   */
  public calculateRetryDelay(attemptNumber: number, config: Partial<RetryConfig> = {}): number {
    const finalConfig = { ...this.DEFAULT_RETRY_CONFIG, ...config };
    const delay = Math.min(
      finalConfig.initialDelay * Math.pow(finalConfig.backoffMultiplier, attemptNumber),
      finalConfig.maxDelay
    );
    // Add jitter to prevent thundering herd
    return delay + Math.random() * 1000;
  }

  /**
   * Determine if an error should be retried
   */
  public shouldRetry(
    error: ApiError,
    attemptNumber: number,
    config: Partial<RetryConfig> = {}
  ): boolean {
    const finalConfig = { ...this.DEFAULT_RETRY_CONFIG, ...config };

    if (attemptNumber >= finalConfig.maxRetries) {
      return false;
    }

    if (!error.shouldRetry) {
      return false;
    }

    // Only retry certain status codes
    if (error.statusCode && !finalConfig.retryableStatuses.includes(error.statusCode)) {
      return false;
    }

    return true;
  }

  /**
   * Log error for debugging and analytics
   */
  private logError(error: ApiError): void {
    this.errorLog.push(error);

    // Keep log size manageable
    if (this.errorLog.length > this.MAX_ERROR_LOG_SIZE) {
      this.errorLog.shift();
    }

    // Only log to console in development
    if (__DEV__) {
      console.warn('[ApiErrorManager] Error categorized:', {
        category: error.category,
        message: error.message,
        statusCode: error.statusCode,
        shouldRetry: error.shouldRetry,
        timestamp: error.timestamp.toISOString(),
      });
    }
  }

  /**
   * Get recent errors for debugging
   */
  public getRecentErrors(count: number = 10): ApiError[] {
    return this.errorLog.slice(-count);
  }

  /**
   * Clear error log
   */
  public clearErrorLog(): void {
    this.errorLog = [];
  }

  /**
   * Get user-friendly error message
   */
  public getUserMessage(error: any): string {
    const apiError = this.categorizeError(error);
    return apiError.message;
  }
}

export default ApiErrorManager.getInstance();
