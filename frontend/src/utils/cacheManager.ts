/**
 * Cache Management Utility
 *
 * Provides comprehensive cache management for KadhaiShorts app including:
 * - Cache size calculation with caching (industry-standard 10-minute TTL)
 * - Cache clearing functionality
 * - Individual cache type management
 *
 * Uses MMKV (via cacheStore) for cache-prefixed keys and AsyncStorage for non-cache keys.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cacheStore } from '../services/cache';
import { MyListStatusManager } from './myListStatusManager';

// In-memory cache for cache size (industry-standard: 10 minutes for non-critical data)
const CACHE_SIZE_TTL = 10 * 60 * 1000; // 10 minutes
let cachedSize: string | null = null;
let cacheSizeTimestamp: number | null = null;

const CACHE_PREFIX = 'ks_cache_v1';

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
  videoCache: ['video_qualities_cache', 'stream_cache_', 'episode_metadata_', 'playback_data_'],
  userPreferences: ['userBalance', 'selectedLanguage', 'notificationSettings', 'videoQuality'],
  analytics: ['analytics_queued_events', 'user_activity_', 'performance_metrics'],
  episodeData: ['episode_', 'series_', 'mylist_status_', 'watch_history_'],
  authentication: ['authToken', 'refreshToken', 'userCredentials', 'isNewUser'],
  other: [],
};

/**
 * Formats bytes to human-readable format
 */
export const formatBytes = (bytes: number): string => {
  if (bytes === 0) return '0 B';

  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return `${Math.round((bytes / Math.pow(k, i)) * 100) / 100} ${sizes[i]}`;
};

/**
 * Estimates the size of a value in bytes
 */
const estimateSize = (value: string): number => {
  // Blob is not reliably available in React Native on Android.
  // Use byte-length estimation instead (accounts for UTF-16 → UTF-8).
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else bytes += 3;
  }
  return bytes;
};

/**
 * Categorizes a cache key into one of the predefined categories
 */
const categorizeKey = (key: string): keyof typeof CACHE_CATEGORIES => {
  for (const [category, patterns] of Object.entries(CACHE_CATEGORIES)) {
    if (patterns.some((pattern) => key.includes(pattern) || key.startsWith(pattern))) {
      return category as keyof typeof CACHE_CATEGORIES;
    }
  }
  return 'other';
};

/**
 * Gets comprehensive cache statistics.
 * Reads MMKV for cache-prefixed keys, AsyncStorage for non-cache keys.
 */
export const getCacheStats = async (): Promise<CacheStats> => {
  try {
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

    // MMKV cache-prefixed keys
    const mmkvKeys = cacheStore.getAllKeys();
    for (const key of mmkvKeys) {
      const raw = cacheStore.getRawValue(key);
      if (raw) {
        const size = raw.length;
        totalSize += size;
        itemCount++;

        const category = categorizeKey(key);
        categoryStats[category] += size;
      }
    }

    // AsyncStorage non-cache keys
    const asyncKeys = await AsyncStorage.getAllKeys();
    const nonCacheKeys = asyncKeys.filter((key) => !key.startsWith(CACHE_PREFIX));

    const batchSize = 50;
    for (let i = 0; i < nonCacheKeys.length; i += batchSize) {
      const batch = nonCacheKeys.slice(i, i + batchSize);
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
 * Clears all cache data except essential authentication tokens.
 * Clears MMKV cache store + non-essential AsyncStorage keys.
 */
export const clearAllCache = async (): Promise<void> => {
  try {
    console.log('[CacheManager] Starting cache clear operation...');

    // Clear all MMKV cache entries
    cacheStore.clearMemory();

    // Clear non-essential AsyncStorage keys
    const asyncKeys = await AsyncStorage.getAllKeys();
    const keysToRemove: string[] = [];

    const preserveKeys = ['authToken', 'refreshToken', 'userCredentials', 'selectedLanguage'];

    for (const key of asyncKeys) {
      if (!preserveKeys.some((preserve) => key.includes(preserve))) {
        keysToRemove.push(key);
      }
    }

    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
      console.log(`[CacheManager] Removed ${keysToRemove.length} AsyncStorage entries`);
    }

    // Clear in-memory caches
    MyListStatusManager.getInstance().clearCache();

    // Invalidate cache size cache after clearing
    invalidateCacheSizeCache();

    console.log('[CacheManager] Cache clear operation completed successfully');
  } catch (error) {
    console.error('[CacheManager] Error clearing cache:', error);
    throw new Error('Failed to clear cache. Please try again.');
  }
};

/**
 * Clears cache for a specific category
 */
export const clearCacheCategory = async (
  category: keyof typeof CACHE_CATEGORIES
): Promise<void> => {
  try {
    const patterns = CACHE_CATEGORIES[category];

    // Clear from MMKV
    const mmkvKeys = cacheStore.getAllKeys();
    for (const key of mmkvKeys) {
      if (patterns.some((pattern) => key.includes(pattern) || key.startsWith(pattern))) {
        await cacheStore.remove(key);
      }
    }

    // Clear from AsyncStorage
    const asyncKeys = await AsyncStorage.getAllKeys();
    const keysToRemove = asyncKeys.filter((key) =>
      patterns.some((pattern) => key.includes(pattern) || key.startsWith(pattern))
    );

    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
    }

    console.log(`[CacheManager] Cleared ${category} cache`);
  } catch (error) {
    console.error(`[CacheManager] Error clearing ${category} cache:`, error);
    throw new Error(`Failed to clear ${category} cache`);
  }
};

/**
 * Gets the current cache size in a formatted string (not cached)
 * Use getCachedCacheSize() for better performance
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
 * Gets cached cache size with industry-standard 10-minute TTL
 * Only recalculates if:
 * - Cache is empty
 * - Cache has expired (>10 minutes old)
 * - Force refresh is requested
 */
export const getCachedCacheSize = async (forceRefresh = false): Promise<string> => {
  const now = Date.now();
  const isCacheValid =
    cachedSize !== null && cacheSizeTimestamp !== null && now - cacheSizeTimestamp < CACHE_SIZE_TTL;

  if (!forceRefresh && isCacheValid) {
    console.log('[CacheManager] Returning cached cache size:', cachedSize);
    return cachedSize!;
  }

  console.log('[CacheManager] Recalculating cache size...');
  const size = await getCacheSize();
  cachedSize = size;
  cacheSizeTimestamp = now;

  return size;
};

/**
 * Invalidates the cached cache size (call after cache operations)
 */
export const invalidateCacheSizeCache = (): void => {
  cachedSize = null;
  cacheSizeTimestamp = null;
  console.log('[CacheManager] Cache size cache invalidated');
};

/**
 * Performs cache cleanup by removing expired entries.
 * Iterates MMKV cache keys for cache-prefixed expired entries,
 * and AsyncStorage for non-cache expired entries.
 */
export const performCacheCleanup = async (): Promise<void> => {
  try {
    console.log('[CacheManager] Starting cache cleanup...');

    const now = Date.now();
    const expiredKeys: string[] = [];

    // Clean expired MMKV cache entries
    const mmkvKeys = cacheStore.getAllKeys();
    for (const key of mmkvKeys) {
      const raw = cacheStore.getRawValue(key);
      if (!raw) continue;

      try {
        const parsed = JSON.parse(raw);

        if (parsed.expires_at && parsed.expires_at < now) {
          await cacheStore.remove(key);
          expiredKeys.push(key);
        } else if (parsed.timestamp && parsed.ttlMs) {
          if (now - parsed.timestamp > parsed.ttlMs) {
            await cacheStore.remove(key);
            expiredKeys.push(key);
          }
        }
      } catch {
        // Corrupted entry — remove it
        await cacheStore.remove(key);
        expiredKeys.push(key);
      }
    }

    // Clean expired AsyncStorage entries (non-cache keys)
    const asyncKeys = await AsyncStorage.getAllKeys();
    const nonCacheKeysToCheck = asyncKeys.filter(
      (key) =>
        !key.startsWith(CACHE_PREFIX) &&
        (key.includes('_cache') || key.includes('cached_at') || key.includes('expires_at'))
    );

    const asyncExpiredKeys: string[] = [];
    for (const key of nonCacheKeysToCheck) {
      try {
        const value = await AsyncStorage.getItem(key);
        if (value) {
          const parsed = JSON.parse(value);

          if (parsed.expires_at && parsed.expires_at < now) {
            asyncExpiredKeys.push(key);
          } else if (parsed.cachedAt) {
            const maxAge = 24 * 60 * 60 * 1000;
            if (now - parsed.cachedAt > maxAge) {
              asyncExpiredKeys.push(key);
            }
          }
        }
      } catch {
        asyncExpiredKeys.push(key);
      }
    }

    if (asyncExpiredKeys.length > 0) {
      await AsyncStorage.multiRemove(asyncExpiredKeys);
    }

    const totalCleaned = expiredKeys.length + asyncExpiredKeys.length;
    if (totalCleaned > 0) {
      console.log(`[CacheManager] Cleaned up ${totalCleaned} expired cache entries`);
    }

    // Clean up in-memory caches
    MyListStatusManager.getInstance().cleanupOldEntries();
  } catch (error) {
    console.error('[CacheManager] Error during cache cleanup:', error);
  }
};
