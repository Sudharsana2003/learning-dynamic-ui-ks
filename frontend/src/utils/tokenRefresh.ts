import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL } from '../config/apiConfig';

/**
 * Standalone token refresh utility to avoid circular dependencies with apiClient
 */

// Create a separate axios instance for token refresh only
const tokenRefreshClient = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/$/, '')}/api`,
  timeout: 10000, // 10 second timeout for refresh
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Refresh access token using refresh token
 * This is a standalone function that doesn't use the main apiClient to avoid circular dependencies
 * Handles Django SimpleJWT token rotation (ROTATE_REFRESH_TOKENS = True)
 * 
 * @throws Error with isNetworkError flag to distinguish network errors from auth errors
 */
export const refreshAccessToken = async (refreshTokenValue: string): Promise<string | null> => {
  try {
    const response = await tokenRefreshClient.post('/user/token/refresh/', {
      refresh: refreshTokenValue
    });
    
    if (response?.data?.access) {
      const { access, refresh } = response.data;
      
      // Store new access token
      await SecureStore.setItemAsync('accessToken', access);
      
      // Store new refresh token if provided (token rotation)
      if (refresh) {
        await SecureStore.setItemAsync('refreshToken', refresh);
      }
      
      return access;
    }
    
    console.error('[TOKEN-REFRESH] No access token in response');
    return null;
  } catch (error: any) {
    // Check if this is a network error (no response from server)
    const isNetworkError = !error.response || 
                          error.code === 'ECONNABORTED' || 
                          error.code === 'ETIMEDOUT' ||
                          error.message?.includes('Network Error') ||
                          error.message?.includes('timeout');
    
    if (isNetworkError) {
      console.error('[TOKEN-REFRESH] Network error during token refresh:', error.message);
      // Throw with network error flag so caller knows not to logout
      const networkError = new Error('Network error during token refresh');
      (networkError as any).isNetworkError = true;
      (networkError as any).originalError = error;
      throw networkError;
    }
    
    // Auth error (401/403) - invalid refresh token
    console.error('[TOKEN-REFRESH] Token refresh failed (invalid token):', error.response?.status);
    return null;
  }
};

/**
 * Check if token needs refresh (expires within 5 minutes)
 */
export const shouldRefreshToken = (token: string): boolean => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const currentTime = Math.floor(Date.now() / 1000);
    const timeUntilExpiry = payload.exp - currentTime;
    // Refresh if token expires within 5 minutes (300 seconds)
    return timeUntilExpiry < 300;
  } catch {
    return true; // If we can't parse the token, consider it needs refresh
  }
};

/**
 * Check if token is expired
 */
export const isTokenExpired = (token: string): boolean => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    const currentTime = Math.floor(Date.now() / 1000);
    return payload.exp < currentTime;
  } catch {
    return true; // If we can't parse the token, consider it expired
  }
};