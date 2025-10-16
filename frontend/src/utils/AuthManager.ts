import * as SecureStore from 'expo-secure-store';
import { isTokenExpired, shouldRefreshToken, refreshAccessToken } from './tokenRefresh';

/**
 * Authentication Manager - Industry standard token management
 * 
 * This handles:
 * 1. Pre-validation of tokens before API calls
 * 2. Request queuing during refresh operations
 * 3. Automatic retry of failed requests
 * 4. Graceful fallback handling
 */

interface QueuedRequest {
  resolve: (token: string | null) => void;
  reject: (error: any) => void;
}

class AuthManager {
  private isRefreshing = false;
  private refreshPromise: Promise<string | null> | null = null;
  private requestQueue: QueuedRequest[] = [];

  /**
   * Get valid access token - industry standard approach
   * This ensures we always have a fresh token before making API calls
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
      
      return await this.refreshTokenSafely(refreshToken);
    } catch (error) {
      console.error('[AuthManager] Error getting valid token:', error);
      return null;
    }
  }

  /**
   * Safely refresh token with request queuing
   * Prevents multiple concurrent refresh attempts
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
    } finally {
      // Reset refresh state
      this.isRefreshing = false;
      this.refreshPromise = null;
    }
  }

  /**
   * Perform the actual token refresh
   */
  private async performRefresh(refreshToken: string): Promise<string | null> {
    try {
      const newToken = await refreshAccessToken(refreshToken);
      
      if (newToken) {
        return newToken;
      } else {
        return null;
      }
    } catch (error) {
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
   * Clear all authentication data
   */
  async clearAuth(): Promise<void> {
    try {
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
}

// Export singleton instance
export const authManager = new AuthManager();
export default authManager;