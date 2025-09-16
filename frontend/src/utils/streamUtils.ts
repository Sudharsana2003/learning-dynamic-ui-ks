/**
 * Stream URL management utilities for video playback
 * 
 * Provides comprehensive caching, expiration detection, and automatic refresh
 * capabilities for authenticated video stream URLs to ensure uninterrupted playback
 * and optimal performance.
 */

import apiClient from "api/apiClient";
import { getVideoStream } from "api/video";
import { DEFAULT_QUALITY } from "manualData/VideoPlayer";

export interface StreamCacheEntry {
  /** The complete stream data object returned from the API */
  stream_data: any;
  /** ISO timestamp when the stream URL expires, or null for permanent URLs */
  expires_at: string | null;
  /** Timestamp when this entry was created and cached */
  cached_at: number;
  /** The episode ID this stream belongs to */
  episode_id: number;
  /** Video quality setting used for this stream */
  quality: string;
  /** Audio language code used for this stream */
  language_code?: string;
}

export interface StreamCache {
  /** Map of episode IDs to their cached stream entries */
  [episodeId: number]: StreamCacheEntry;
}

/**
 * Determines if a cached stream URL has expired or will expire soon
 * 
 * Uses a configurable buffer time to proactively identify URLs that should be
 * refreshed before they actually expire, preventing playback interruptions.
 * 
 * @param cacheEntry - The stream cache entry to evaluate
 * @param bufferMinutes - Safety buffer in minutes before actual expiration (default: 5)
 * @returns true if the stream should be considered expired and refreshed
 */
export const isStreamExpired = (
  cacheEntry: StreamCacheEntry,
  bufferMinutes: number = 5
): boolean => {
  if (!cacheEntry.expires_at) return false;
  
  const expiresAt = new Date(cacheEntry.expires_at);
  const now = new Date();
  
  // Apply safety buffer to prevent playback interruptions due to network delays
  const bufferTime = bufferMinutes * 60 * 1000; // Convert minutes to milliseconds
  return (expiresAt.getTime() - now.getTime()) <= bufferTime;
};

/**
 * Calculates the remaining time until a stream URL expires
 * 
 * Provides precise timing information for cache management and proactive
 * refresh scheduling. Returns 0 for already expired URLs.
 * 
 * @param cacheEntry - The stream cache entry to evaluate
 * @returns Milliseconds until expiration, 0 if expired, or null if no expiration
 */
export const getTimeUntilExpiration = (cacheEntry: StreamCacheEntry): number | null => {
  if (!cacheEntry.expires_at) return null;
  
  const expiresAt = new Date(cacheEntry.expires_at);
  const now = new Date();
  
  return Math.max(0, expiresAt.getTime() - now.getTime());
};

/**
 * Fetches a fresh authenticated stream URL from the backend API
 * 
 * Makes a new request to the video streaming endpoint to obtain a current,
 * authenticated URL with updated expiration time. Includes comprehensive error
 * handling for different failure scenarios.
 * 
 * @param episodeId - The episode to generate a stream URL for
 * @param quality - Video quality preference (default from VideoPlayer constants)
 * @param language_code - Audio language preference for multi-language content
 * @param platform - Platform identifier for analytics (default: "mobile")
 * @returns Promise resolving to fresh stream data, or null if request fails
 */
export const refreshStreamUrl = async (
  episodeId: number,
  quality: string = DEFAULT_QUALITY,
  language_code?: string,
  platform: string = "mobile"
): Promise<any | null> => {
  try {
    console.log(`Requesting fresh stream URL for episode ${episodeId}`);
    
    const streamResponse = await getVideoStream({
      episode_id: episodeId,
      quality,
      duration_seconds: 3600, // Request 1-hour token duration
      language_code,
      platform
    });

    if (streamResponse.data?.stream_data) {
      console.log(`Successfully obtained fresh stream URL for episode ${episodeId}`);
      return streamResponse.data.stream_data;
    } else {
      console.warn(`API returned no stream data for episode ${episodeId}`);
      return null;
    }
  } catch (error: any) {
    console.error(`Stream URL request failed for episode ${episodeId}:`, error);
    
    // Provide specific error context for debugging and monitoring
    if (error?.response?.status === 403) {
      console.error(`Access denied for episode ${episodeId} - user lacks unlock permissions`);
    } else if (error?.response?.status === 404) {
      console.error(`Episode ${episodeId} not found or inactive`);
    } else if (error?.response?.status >= 500) {
      console.error(`Server error for episode ${episodeId} - backend service issue`);
    }
    
    return null;
  }
};

/**
 * Removes cache entries for episodes that are no longer actively displayed
 * 
 * Performs selective cleanup to prevent memory growth while preserving
 * cache entries for episodes that are still part of the current viewing session.
 * This is typically called when the episode list changes.
 * 
 * @param cache - Current stream cache containing all entries
 * @param activeEpisodeIds - Set of episode IDs currently in use
 * @returns New cache containing only entries for active episodes
 */
export const cleanupStreamCache = (
  cache: StreamCache,
  activeEpisodeIds: Set<number>
): StreamCache => {
  const newCache: StreamCache = {};
  
  Object.keys(cache).forEach(episodeIdStr => {
    const episodeId = parseInt(episodeIdStr);
    if (activeEpisodeIds.has(episodeId)) {
      newCache[episodeId] = cache[episodeId];
    } else {
      console.log(`Removing cache entry for inactive episode ${episodeId}`);
    }
  });
  
  return newCache;
};

/**
 * Filters out expired cache entries to maintain cache health
 * 
 * Performs time-based cleanup by removing entries whose URLs have expired
 * or are about to expire. This prevents the cache from accumulating stale
 * entries and helps maintain optimal memory usage.
 * 
 * @param cache - Current stream cache to filter
 * @returns New cache with only valid, non-expired entries
 */
export const removeExpiredEntries = (cache: StreamCache): StreamCache => {
  const newCache: StreamCache = {};
  
  Object.keys(cache).forEach(episodeIdStr => {
    const episodeId = parseInt(episodeIdStr);
    const entry = cache[episodeId];
    
    if (!isStreamExpired(entry)) {
      newCache[episodeId] = entry;
    } else {
      console.log(`Removing expired cache entry for episode ${episodeId}`);
    }
  });
  
  return newCache;
};

/**
 * Constructs a properly formatted cache entry from stream API response data
 * 
 * Standardizes the cache entry format and ensures all required metadata
 * is captured for effective cache management and expiration tracking.
 * 
 * @param episodeId - The episode this stream data belongs to
 * @param streamData - Raw stream data object from the API response
 * @param quality - Video quality setting used for this request
 * @param language_code - Audio language code for multi-language support
 * @returns Complete StreamCacheEntry with all metadata populated
 */
export const createCacheEntry = (
  episodeId: number,
  streamData: any,
  quality: string = "hls",
  language_code?: string
): StreamCacheEntry => {
  return {
    stream_data: streamData,
    expires_at: streamData.expires_at,
    cached_at: Date.now(),
    episode_id: episodeId,
    quality,
    language_code
  };
};

/**
 * Analyzes current cache state and provides diagnostic metrics
 * 
 * Generates comprehensive statistics about cache health, performance,
 * and maintenance needs. Useful for monitoring cache efficiency and
 * identifying potential issues in production environments.
 * 
 * @param cache - Current stream cache to analyze
 * @returns Object containing cache metrics and statistics
 */
export const getCacheStats = (cache: StreamCache) => {
  const entries = Object.values(cache);
  const now = Date.now();
  
  return {
    /** Total number of cached stream entries */
    totalEntries: entries.length,
    /** Number of entries that have expired or will expire soon */
    expiredEntries: entries.filter(entry => isStreamExpired(entry)).length,
    /** Average age of cache entries in seconds */
    averageAge: entries.length > 0 
      ? Math.round(entries.reduce((sum, entry) => sum + (now - entry.cached_at), 0) / entries.length / 1000)
      : 0,
    /** Age of the oldest cache entry in seconds */
    oldestEntry: entries.length > 0 
      ? Math.round((now - Math.min(...entries.map(entry => entry.cached_at))) / 1000)
      : 0
  };
};
