/**
 * Video Quality Caching Utility
 * 
 * Caches video quality options for 24 hours to reduce unnecessary API calls.
 * Video qualities rarely change, so daily caching is appropriate.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getVideoQualities } from 'api/video';

interface QualityCache {
  qualities: string[];
  defaultQuality: string;
  cachedAt: number;
}

const CACHE_KEY = 'video_qualities_cache';
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

/**
 * Gets video qualities with intelligent caching
 * 
 * @returns Promise resolving to { qualities: string[], defaultQuality: string }
 */
export const getCachedVideoQualities = async (): Promise<{ qualities: string[]; defaultQuality: string }> => {
  try {
    // Try to get from cache first
    const cachedData = await AsyncStorage.getItem(CACHE_KEY);
    
    if (cachedData) {
      const cache: QualityCache = JSON.parse(cachedData);
      const now = Date.now();
      
      // Check if cache is still valid (less than 24 hours old)
      if (now - cache.cachedAt < CACHE_DURATION) {
        console.log('[VideoQualityCache] Using cached video qualities');
        return {
          qualities: cache.qualities,
          defaultQuality: cache.defaultQuality
        };
      }
    }
    
    // Cache miss or expired - fetch from API
    console.log('[VideoQualityCache] Fetching fresh video qualities from API');
    const response = await getVideoQualities();
    const qualities = response.data.qualities || [];
    const defaultQuality = response.data.default || 'auto';
    
    // Cache the result
    const newCache: QualityCache = {
      qualities: qualities.map((q: any) => q.key),
      defaultQuality,
      cachedAt: Date.now()
    };
    
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(newCache));
    
    return {
      qualities: newCache.qualities,
      defaultQuality: newCache.defaultQuality
    };
    
  } catch (error) {
    console.error('[VideoQualityCache] Error loading video qualities:', error);
    // Return fallback qualities
    return {
      qualities: ['auto', '1080p', '720p', '480p', '360p'],
      defaultQuality: 'auto'
    };
  }
};

/**
 * Clears the video quality cache (useful for testing or force refresh)
 */
export const clearVideoQualityCache = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
    console.log('[VideoQualityCache] Cache cleared');
  } catch (error) {
    console.error('[VideoQualityCache] Error clearing cache:', error);
  }
};