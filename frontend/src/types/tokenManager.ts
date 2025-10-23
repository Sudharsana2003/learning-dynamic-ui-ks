/**
 * TypeScript type definitions for token management system
 * 
 * Provides comprehensive type safety for JWT token monitoring,
 * automatic refresh, and debug tooling.
 */

/**
 * Detailed information about current token state
 */
export interface TokenInfo {
  /** Whether an access token exists in secure storage */
  hasAccessToken: boolean;
  
  /** Whether a refresh token exists in secure storage */
  hasRefreshToken: boolean;
  
  /** Human-readable time until token expiry (e.g., "4m 32s", "Expired") */
  timeUntilExpiry: string;
  
  /** Whether token needs refresh (expires within 5 minutes) */
  needsRefresh: boolean;
  
  /** Whether token is already expired */
  isExpired: boolean;
  
  /** ISO timestamp when token expires, null if no token */
  expiresAt: string | null;
  
  /** Seconds until expiry, 0 if expired, -1 if no token */
  secondsUntilExpiry: number;
}

/**
 * Hook return type for useTokenManager
 */
export interface UseTokenManagerReturn {
  /** Current token state information, null if not available */
  tokenInfo: TokenInfo | null;
  
  /** Whether a token refresh is in progress */
  isRefreshing: boolean;
  
  /** Force immediate token refresh */
  forceRefresh: () => Promise<void>;
  
  /** Manually trigger token info update */
  refreshTokenInfo: () => Promise<void>;
}

/**
 * Configuration for AuthManager proactive refresh
 */
export interface AuthManagerConfig {
  /** Seconds before expiry to trigger proactive refresh (default: 300 = 5 minutes) */
  refreshThresholdSeconds: number;
  
  /** Interval in seconds for automatic monitoring (default: 60) */
  monitoringIntervalSeconds: number;
  
  /** Maximum retry attempts for network errors (default: 3) */
  maxRetryAttempts: number;
  
  /** Delay in ms between retry attempts (default: 1000) */
  retryDelayMs: number;
}

/**
 * Result of token refresh operation
 */
export interface TokenRefreshResult {
  /** Whether refresh was successful */
  success: boolean;
  
  /** New access token if successful, null otherwise */
  accessToken: string | null;
  
  /** Error message if failed */
  error?: string;
}

/**
 * Token validation result
 */
export interface TokenValidation {
  /** Whether token is valid */
  isValid: boolean;
  
  /** Decoded JWT payload if valid */
  payload?: any;
  
  /** Validation error message if invalid */
  error?: string;
}

/**
 * App state for lifecycle awareness
 */
export type AppState = 'active' | 'background' | 'inactive';

/**
 * Error type classification
 */
export enum ErrorType {
  /** Authentication errors (401, 403) - require logout */
  AUTH_ERROR = 'AUTH_ERROR',
  
  /** Network errors (timeout, connection refused) - retry allowed */
  NETWORK_ERROR = 'NETWORK_ERROR',
  
  /** Server errors (500, 502, 503) - retry allowed */
  SERVER_ERROR = 'SERVER_ERROR',
  
  /** Client errors (400, 404, 422) - no retry */
  CLIENT_ERROR = 'CLIENT_ERROR',
  
  /** Unknown/unexpected errors */
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}

/**
 * Event types for token manager listeners
 */
export enum TokenManagerEvent {
  /** Token was successfully refreshed */
  TOKEN_REFRESHED = 'TOKEN_REFRESHED',
  
  /** Token refresh failed */
  TOKEN_REFRESH_FAILED = 'TOKEN_REFRESH_FAILED',
  
  /** Token is about to expire (within threshold) */
  TOKEN_EXPIRING_SOON = 'TOKEN_EXPIRING_SOON',
  
  /** Token has expired */
  TOKEN_EXPIRED = 'TOKEN_EXPIRED',
  
  /** Monitoring started */
  MONITORING_STARTED = 'MONITORING_STARTED',
  
  /** Monitoring stopped */
  MONITORING_STOPPED = 'MONITORING_STOPPED',
}

/**
 * Event listener callback
 */
export type TokenManagerEventListener = (event: TokenManagerEvent, data?: any) => void;
