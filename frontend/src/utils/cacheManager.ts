/**
 * Cache Management Utility
 *
 * Provides comprehensive cache management for KadhaiShorts app including:
 * - Cache size calculation
 * - Cache clearing functionality
 * - Individual cache type management
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MyListStatusManager } from './myListStatusManager';

export interface CacheStats {
  totalSize: number; // in bytes
  totalSizeFormatted: string; // formatted string like "568 MB"
  itemCount: number;
  categories: {
    videoCache: number;
    userPreferences: number;
    analytics: number;
    episodeData: number;
    authentication: number;
    other: number;
  };
}

/**
 * Cache categories and their associated keys
 */
const CACHE_CATEGORIES = {
  videoCache: [
    'video_qualities_cache',
    'stream_cache_',
    'episode_metadata_',
    'playback_data_',
  ],
  userPreferences: [
    'userBalance',
    'selectedLanguage',
    'notificationSettings',
    'videoQuality',
  ],
  analytics: [
    'analytics_queued_events',
    'user_activity_',
    'performance_metrics',
  ],
  episodeData: [
    'episode_',
    'series_',
    'mylist_status_',
    'watch_history_',
  ],
  authentication: [
    'authToken',
    'refreshToken',
    'userCredentials',
    'isNewUser',
  ],
  other: []
};

/**
 * Formats bytes to human-readable format
 */
export const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return `${Math.round(bytes / Math.pow(k, i) * 100) / 100} ${sizes[i]}`;
};

/**
 * Estimates the size of a value in bytes
 */
const estimateSize = (value: string): number => {
  // Rough estimation: each character is ~1 byte in UTF-8
  // Add some overhead for JSON structure and metadata
  return new Blob([value]).size;
};

/**
 * Categorizes a cache key into one of the predefined categories
 */
const categorizeKey = (key: string): keyof typeof CACHE_CATEGORIES => {
  for (const [category, patterns] of Object.entries(CACHE_CATEGORIES)) {
    if (patterns.some(pattern => key.includes(pattern) || key.startsWith(pattern))) {
      return category as keyof typeof CACHE_CATEGORIES;
    }
  }
  return 'other';
};

/**
 * Gets comprehensive cache statistics
 */
export const getCacheStats = async (): Promise<CacheStats> => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    let totalSize = 0;
    let itemCount = 0;
    
    const categoryStats = {
      videoCache: 0,
      userPreferences: 0,
      analytics: 0,
      episodeData: 0,
      authentication: 0,
      other: 0,
    };

    // Process keys in batches to avoid memory issues
    const batchSize = 50;
    for (let i = 0; i < keys.length; i += batchSize) {
      const batch = keys.slice(i, i + batchSize);
      const values = await AsyncStorage.multiGet(batch);
      
      for (const [key, value] of values) {
        if (value !== null) {
          const size = estimateSize(value);
          totalSize += size;
          itemCount++;
          
          const category = categorizeKey(key);
          categoryStats[category] += size;
        }
      }
    }

    return {
      totalSize,
      totalSizeFormatted: formatBytes(totalSize),
      itemCount,
      categories: categoryStats,
    };
  } catch (error) {
    console.error('[CacheManager] Error calculating cache stats:', error);
    return {
      totalSize: 0,
      totalSizeFormatted: '0 B',
      itemCount: 0,
      categories: {
        videoCache: 0,
        userPreferences: 0,
        analytics: 0,
        episodeData: 0,
        authentication: 0,
        other: 0,
      },
    };
  }
};

/**
 * Clears all cache data except essential authentication tokens
 */
export const clearAllCache = async (): Promise<void> => {
  try {
    console.log('[CacheManager] Starting cache clear operation...');
    
    const keys = await AsyncStorage.getAllKeys();
    const keysToRemove: string[] = [];
    
    // Preserve essential keys that should not be cleared
    const preserveKeys = [
      'authToken',
      'refreshToken', 
      'userCredentials',
      'selectedLanguage', // Keep user's language preference
    ];
    
    for (const key of keys) {
      if (!preserveKeys.some(preserve => key.includes(preserve))) {
        keysToRemove.push(key);
      }
    }
    
    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
      console.log(`[CacheManager] Removed ${keysToRemove.length} cache entries`);
    }
    
    // Clear in-memory caches
    MyListStatusManager.getInstance().clearCache();
    
    console.log('[CacheManager] Cache clear operation completed successfully');
  } catch (error) {
    console.error('[CacheManager] Error clearing cache:', error);
    throw new Error('Failed to clear cache. Please try again.');
  }
};

/**
 * Clears cache for a specific category
 */
export const clearCacheCategory = async (category: keyof typeof CACHE_CATEGORIES): Promise<void> => {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const patterns = CACHE_CATEGORIES[category];
    const keysToRemove = keys.filter(key => 
      patterns.some(pattern => key.includes(pattern) || key.startsWith(pattern))
    );
    
    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
      console.log(`[CacheManager] Cleared ${keysToRemove.length} items from ${category} cache`);
    }
  } catch (error) {
    console.error(`[CacheManager] Error clearing ${category} cache:`, error);
    throw new Error(`Failed to clear ${category} cache`);
  }
};

/**
 * Gets the current cache size in a formatted string
 */
export const getCacheSize = async (): Promise<string> => {
  try {
    const stats = await getCacheStats();
    return stats.totalSizeFormatted;
  } catch (error) {
    console.error('[CacheManager] Error getting cache size:', error);
    return '0 B';
  }
};

/**
 * Performs cache cleanup by removing expired entries
 */
export const performCacheCleanup = async (): Promise<void> => {
  try {
    console.log('[CacheManager] Starting cache cleanup...');
    
    const keys = await AsyncStorage.getAllKeys();
    const keysToCheck = keys.filter(key => 
      key.includes('_cache') || key.includes('cached_at') || key.includes('expires_at')
    );
    
    const expiredKeys: string[] = [];
    const now = Date.now();
    
    for (const key of keysToCheck) {
      try {
        const value = await AsyncStorage.getItem(key);
        if (value) {
          const parsed = JSON.parse(value);
          
          // Check for expiration patterns
          if (parsed.expires_at && parsed.expires_at < now) {
            expiredKeys.push(key);
          } else if (parsed.cachedAt) {
            // Generic expiration check - 24 hours for most cached data
            const maxAge = 24 * 60 * 60 * 1000;
            if (now - parsed.cachedAt > maxAge) {
              expiredKeys.push(key);
            }
          }
        }
      } catch (parseError) {
        // If we can't parse it, it might be corrupted - add to removal list
        expiredKeys.push(key);
      }
    }
    
    if (expiredKeys.length > 0) {
      await AsyncStorage.multiRemove(expiredKeys);
      console.log(`[CacheManager] Cleaned up ${expiredKeys.length} expired cache entries`);
    }
    
    // Clean up in-memory caches
    MyListStatusManager.getInstance().cleanupOldEntries();
    
  } catch (error) {
    console.error('[CacheManager] Error during cache cleanup:', error);
  }
};