/**
 * Token Manager Hook
 * 
 * Provides comprehensive JWT token monitoring and management:
 * - Real-time token state monitoring (auto-refresh every 60s)
 * - Token expiration tracking with human-readable formatting
 * - Manual refresh controls for debugging
 * 
 * Note: This is for DEBUG UI only. Actual token refresh is handled by AuthManager.
 * 
 * Usage:
 *   const { tokenInfo, isRefreshing, forceRefresh } = useTokenManager();
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import * as SecureStore from 'expo-secure-store';
import { TokenInfo, UseTokenManagerReturn } from '@/types/tokenManager';
import { authManager } from '@/utils/AuthManager';
import { isTokenExpired, shouldRefreshToken } from '@/utils/tokenRefresh';

/**
 * Format seconds into human-readable time string
 */
const formatTimeUntilExpiry = (seconds: number): string => {
  if (seconds <= 0) {
    return 'Expired';
  }
  
  if (seconds < 60) {
    return `${seconds}s`;
  }
  
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  }
  
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
};

/**
 * Extract expiration timestamp from JWT token
 */
const getTokenExpiration = (token: string): { expiresAt: string | null; secondsUntilExpiry: number } => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const expiresAt = new Date(payload.exp * 1000).toISOString();
    const currentTime = Math.floor(Date.now() / 1000);
    const secondsUntilExpiry = Math.max(0, payload.exp - currentTime);
    
    return { expiresAt, secondsUntilExpiry };
  } catch {
    return { expiresAt: null, secondsUntilExpiry: -1 };
  }
};

/**
 * Get current token information from SecureStore
 */
const getTokenInfo = async (): Promise<TokenInfo | null> => {
  try {
    const accessToken = await SecureStore.getItemAsync('accessToken');
    const refreshToken = await SecureStore.getItemAsync('refreshToken');
    
    const hasAccessToken = !!accessToken;
    const hasRefreshToken = !!refreshToken;
    
    if (!accessToken) {
      return {
        hasAccessToken: false,
        hasRefreshToken,
        timeUntilExpiry: 'No token',
        needsRefresh: false,
        isExpired: true,
        expiresAt: null,
        secondsUntilExpiry: -1,
      };
    }
    
    const { expiresAt, secondsUntilExpiry } = getTokenExpiration(accessToken);
    const needsRefresh = shouldRefreshToken(accessToken);
    const isExpired = isTokenExpired(accessToken);
    const timeUntilExpiry = formatTimeUntilExpiry(secondsUntilExpiry);
    
    return {
      hasAccessToken,
      hasRefreshToken,
      timeUntilExpiry,
      needsRefresh,
      isExpired,
      expiresAt,
      secondsUntilExpiry,
    };
  } catch (error) {
    console.error('[useTokenManager] Error getting token info:', error);
    return null;
  }
};

/**
 * Token Manager Hook
 * 
 * Monitors JWT token state and provides controls for refresh operations.
 * This hook is primarily for the debug panel UI - actual token refresh
 * is automatically handled by AuthManager in production.
 */
export function useTokenManager(): UseTokenManagerReturn {
  const [tokenInfo, setTokenInfo] = useState<TokenInfo | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  const updateIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastRefreshTimeRef = useRef<number>(0);
  
  /**
   * Update token info state
   */
  const refreshTokenInfo = useCallback(async () => {
    const info = await getTokenInfo();
    setTokenInfo(info);
  }, []);
  
  /**
   * Force immediate token refresh
   */
  const forceRefresh = useCallback(async () => {
    if (isRefreshing) {
      console.log('[useTokenManager] Refresh already in progress');
      return;
    }
    
    try {
      setIsRefreshing(true);
      
      const refreshToken = await SecureStore.getItemAsync('refreshToken');
      if (!refreshToken) {
        console.warn('[useTokenManager] No refresh token available');
        await refreshTokenInfo();
        return;
      }
      
      console.log('[useTokenManager] Force refreshing token...');
      const newToken = await authManager.getValidToken();
      
      if (newToken) {
        console.log('[useTokenManager] Token refreshed successfully');
        lastRefreshTimeRef.current = Date.now();
      } else {
        console.warn('[useTokenManager] Token refresh returned null');
      }
      
      await refreshTokenInfo();
    } catch (error) {
      console.error('[useTokenManager] Force refresh failed:', error);
      await refreshTokenInfo();
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshTokenInfo]);
  
  /**
   * Set up automatic UI updates (every 60s)
   * Note: This only updates the UI. Token refresh is handled by AuthManager.
   */
  useEffect(() => {
    // Initial update
    refreshTokenInfo();
    
    // Update UI every 60 seconds
    updateIntervalRef.current = setInterval(() => {
      refreshTokenInfo();
    }, 60000);
    
    return () => {
      if (updateIntervalRef.current) {
        clearInterval(updateIntervalRef.current);
      }
    };
  }, [refreshTokenInfo]);
  
  return {
    tokenInfo,
    isRefreshing,
    forceRefresh,
    refreshTokenInfo,
  };
}
