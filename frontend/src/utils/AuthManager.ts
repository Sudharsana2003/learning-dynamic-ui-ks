import * as SecureStore from 'expo-secure-store';
import { AppState, AppStateStatus } from 'react-native';
import { isTokenExpired, shouldRefreshToken, refreshAccessToken } from './tokenRefresh';
import { TokenManagerEvent, TokenManagerEventListener } from '@/types/tokenManager';

/**
 * Authentication Manager - Industry standard token management
 *
 * Enhanced features:
 * 1. Pre-validation of tokens before API calls
 * 2. Request queuing during refresh operations
 * 3. Proactive token refresh (5 min before expiry)
 * 4. App lifecycle awareness (foreground/background)
 * 5. Event listeners for token state changes
 * 6. Network error retry vs auth error handling
 */

interface QueuedRequest {
  resolve: (token: string | null) => void;
  reject: (error: any) => void;
}

class AuthManager {
  private isRefreshing = false;
  private refreshPromise: Promise<string | null> | null = null;
  private requestQueue: QueuedRequest[] = [];

  // Proactive refresh management
  private proactiveRefreshTimer: NodeJS.Timeout | null = null;
  private lastRefreshTime: number = 0;
  private isProactiveRefreshEnabled = true;

  // App lifecycle management
  private appStateSubscription: any = null;
  private currentAppState: AppStateStatus = 'active';

  // Event listeners
  private eventListeners: Map<TokenManagerEvent, Set<TokenManagerEventListener>> = new Map();

  /**
   * Initialize AuthManager with app lifecycle monitoring
   */
  initialize() {
    // Set up app state listener for lifecycle awareness
    this.appStateSubscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        const previousState = this.currentAppState;
        this.currentAppState = nextAppState;

        // When app comes to foreground, check if token needs refresh
        if (previousState.match(/inactive|background/) && nextAppState === 'active') {
          console.log('[AuthManager] App became active - checking token');
          this.checkAndRefreshToken();
        }
      }
    );

    // Start proactive monitoring
    this.startProactiveRefresh();

    console.log('[AuthManager] Initialized with lifecycle monitoring');
  }

  /**
   * Cleanup resources
   */
  cleanup() {
    this.stopProactiveRefresh();

    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
  }

  /**
   * Get valid access token - industry standard approach
   * This ensures we always have a fresh token before making API calls
   * @throws Error with isNetworkError flag for network errors during refresh
   */
  async getValidToken(): Promise<string | null> {
    try {
      const accessToken = await SecureStore.getItemAsync('accessToken');
      const refreshToken = await SecureStore.getItemAsync('refreshToken');

      // No tokens available
      if (!accessToken || !refreshToken) {
        return null;
      }

      // Token is still valid
      if (!isTokenExpired(accessToken) && !shouldRefreshToken(accessToken)) {
        return accessToken;
      }

      // Token needs refresh
      console.log('[AuthManager] Token needs refresh');
      return await this.refreshTokenSafely(refreshToken);
    } catch (error: any) {
      // If network error during refresh, propagate it
      if (error.isNetworkError) {
        console.error('[AuthManager] Network error during token validation');
        throw error;
      }

      console.error('[AuthManager] Error getting valid token:', error);
      return null;
    }
  }

  /**
   * Force refresh token regardless of current token validity
   * Used for testing and debug purposes
   * @throws Error with isNetworkError flag for network errors
   */
  async forceRefreshToken(): Promise<string | null> {
    const refreshToken = await SecureStore.getItemAsync('refreshToken');
    if (!refreshToken) {
      console.warn('[AuthManager] No refresh token available for force refresh');
      return null;
    }

    console.log('[AuthManager] Force refreshing token (bypassing validity check)...');
    return this.refreshTokenSafely(refreshToken);
  }

  /**
   * Safely refresh token with request queuing
   * Prevents multiple concurrent refresh attempts
   * @throws Error with isNetworkError flag for network errors
   */
  private async refreshTokenSafely(refreshToken: string): Promise<string | null> {
    // If already refreshing, queue this request
    if (this.isRefreshing && this.refreshPromise) {
      return this.refreshPromise;
    }

    // Start refresh process
    this.isRefreshing = true;
    this.refreshPromise = this.performRefresh(refreshToken);

    try {
      const result = await this.refreshPromise;

      // Process queued requests
      this.processQueue(result);

      return result;
    } catch (error: any) {
      // If network error, propagate it
      if (error.isNetworkError) {
        this.processQueue(null); // Clear queue
        throw error; // Propagate to caller
      }
      throw error;
    } finally {
      // Reset refresh state
      this.isRefreshing = false;
      this.refreshPromise = null;
    }
  }

  /**
   * Perform the actual token refresh
   * @throws Error with isNetworkError flag for network errors
   */
  private async performRefresh(refreshToken: string): Promise<string | null> {
    try {
      const newToken = await refreshAccessToken(refreshToken);

      if (newToken) {
        return newToken;
      } else {
        // No token returned - invalid refresh token (auth error)
        return null;
      }
    } catch (error: any) {
      // If this is a network error, propagate it so caller knows not to logout
      if (error.isNetworkError) {
        console.error('[AuthManager] Network error during refresh - keeping user logged in');
        throw error; // Propagate network error
      }

      console.error('[AuthManager] Token refresh failed:', error);
      return null;
    }
  }

  /**
   * Process queued requests after refresh completes
   */
  private processQueue(token: string | null) {
    this.requestQueue.forEach(({ resolve }) => {
      resolve(token);
    });

    this.requestQueue = [];
  }

  /**
   * Queue a request during refresh operation
   */
  queueRequest(): Promise<string | null> {
    return new Promise((resolve, reject) => {
      this.requestQueue.push({ resolve, reject });
    });
  }

  /**
   * Start proactive token refresh monitoring
   * Checks every 60 seconds if token needs refresh
   */
  private startProactiveRefresh() {
    if (this.proactiveRefreshTimer) {
      return;
    }

    console.log('[AuthManager] Starting proactive refresh monitoring (60s intervals)');

    // Initial check
    this.checkAndRefreshToken();

    // Check every 60 seconds
    this.proactiveRefreshTimer = setInterval(() => {
      if (this.currentAppState === 'active' && this.isProactiveRefreshEnabled) {
        this.checkAndRefreshToken();
      }
    }, 60000); // 60 seconds
  }

  /**
   * Stop proactive refresh monitoring
   */
  private stopProactiveRefresh() {
    if (this.proactiveRefreshTimer) {
      clearInterval(this.proactiveRefreshTimer);
      this.proactiveRefreshTimer = null;
    }
  }

  /**
   * Check if token needs refresh and refresh proactively
   * Only refreshes if token expires within 5 minutes and hasn't been refreshed recently
   */
  private async checkAndRefreshToken() {
    try {
      const accessToken = await SecureStore.getItemAsync('accessToken');
      const refreshToken = await SecureStore.getItemAsync('refreshToken');

      if (!accessToken || !refreshToken) {
        return;
      }

      // Don't refresh if recently refreshed (within last minute)
      const timeSinceLastRefresh = Date.now() - this.lastRefreshTime;
      if (timeSinceLastRefresh < 60000) {
        return;
      }

      // Check if token needs refresh (expires within 5 minutes)
      if (shouldRefreshToken(accessToken) && !isTokenExpired(accessToken)) {
        console.log('[AuthManager] Proactive refresh triggered (token expiring soon)');
        this.emit(TokenManagerEvent.TOKEN_EXPIRING_SOON);

        const newToken = await this.refreshTokenSafely(refreshToken);
        if (newToken) {
          this.lastRefreshTime = Date.now();
          this.emit(TokenManagerEvent.TOKEN_REFRESHED, { token: newToken });
        } else {
          this.emit(TokenManagerEvent.TOKEN_REFRESH_FAILED);
        }
      } else if (isTokenExpired(accessToken)) {
        console.log('[AuthManager] Token expired');
        this.emit(TokenManagerEvent.TOKEN_EXPIRED);
      }
    } catch (error) {
      console.error('[AuthManager] Error checking token:', error);
    }
  }

  /**
   * Event listener management
   */
  on(event: TokenManagerEvent, listener: TokenManagerEventListener) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(listener);
  }

  off(event: TokenManagerEvent, listener: TokenManagerEventListener) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.delete(listener);
    }
  }

  private emit(event: TokenManagerEvent, data?: any) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach((listener) => listener(event, data));
    }
  }

  /**
   * Clear all authentication data
   */
  async clearAuth(): Promise<void> {
    try {
      // Stop monitoring
      this.stopProactiveRefresh();

      // Clear tokens
      await SecureStore.deleteItemAsync('accessToken');
      await SecureStore.deleteItemAsync('refreshToken');
      await SecureStore.deleteItemAsync('userId');
    } catch (error) {
      console.error('[AuthManager] Error clearing auth data:', error);
    }
  }

  /**
   * Check if user is authenticated (has valid tokens)
   */
  async isAuthenticated(): Promise<boolean> {
    const token = await this.getValidToken();
    return token !== null;
  }

  /**
   * Enable/disable proactive refresh
   */
  setProactiveRefreshEnabled(enabled: boolean) {
    this.isProactiveRefreshEnabled = enabled;
    console.log(`[AuthManager] Proactive refresh ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Manually trigger a token check and refresh if needed
   */
  async manualRefresh(): Promise<boolean> {
    try {
      const refreshToken = await SecureStore.getItemAsync('refreshToken');
      if (!refreshToken) {
        return false;
      }

      const newToken = await this.refreshTokenSafely(refreshToken);
      if (newToken) {
        this.lastRefreshTime = Date.now();
        return true;
      }

      return false;
    } catch (error) {
      console.error('[AuthManager] Manual refresh failed:', error);
      return false;
    }
  }
}

// Export singleton instance
export const authManager = new AuthManager();
export default authManager;
