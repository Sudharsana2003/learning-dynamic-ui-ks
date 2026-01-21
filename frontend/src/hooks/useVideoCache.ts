/**
 * Video Cache Hook - Smart caching for stream data and metadata
 *
 * Hybrid Prefetch Strategy:
 * 1. Early prefetch: Metadata only (5 seconds after playback starts)
 * 2. Late prefetch: Stream URL (when 90% through video or <2 min remaining)
 * 3. Stream URLs have 30-min TTL - late prefetch ensures fresh URLs
 * 4. Always validates expiry before using cached streams
 * 5. Automatic cache cleanup for expired entries
 */

import { useCallback, useRef, useEffect } from 'react';
import { getVideoStream, getVideoPlayback } from '../api/video';

interface StreamCacheEntry {
  stream_data: any;
  expires_at: string | null;
  cached_at: number;
}

interface MetadataCacheEntry {
  metadata: any;
  cached_at: number;
}

interface CacheState {
  streams: { [episodeId: number]: StreamCacheEntry };
  metadata: { [episodeId: number]: MetadataCacheEntry };
}

export const useVideoCache = () => {
  // Use refs for cache to ensure synchronous updates (no race conditions)
  // State updates are async and cause cache misses when checking immediately after update
  const cacheRef = useRef<CacheState>({
    streams: {},
    metadata: {},
  });

  // Track prefetch timers
  const prefetchTimerRef = useRef<NodeJS.Timeout | null>(null);
  const prefetchedEpisodesRef = useRef<Set<number>>(new Set());

  // Track in-flight requests to prevent duplicate API calls
  const inflightMetadataRequests = useRef<Map<number, Promise<any>>>(new Map());
  const inflightStreamRequests = useRef<Map<string, Promise<any>>>(new Map());

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }
    };
  }, []);

  /**
   * Check if stream data has expired
   */
  const isStreamExpired = useCallback((cacheEntry: StreamCacheEntry): boolean => {
    if (!cacheEntry.expires_at) return false;

    const expiresAt = new Date(cacheEntry.expires_at);
    const now = new Date();

    // Consider expired if less than 5 minutes remaining
    const bufferTime = 5 * 60 * 1000;
    return expiresAt.getTime() - now.getTime() <= bufferTime;
  }, []);

  /**
   * Get cached stream data if valid, otherwise return null
   */
  const getCachedStream = useCallback(
    (episodeId: number): any | null => {
      const cacheEntry = cacheRef.current.streams[episodeId];

      if (!cacheEntry) return null;

      if (isStreamExpired(cacheEntry)) {
        // Remove expired entry synchronously
        delete cacheRef.current.streams[episodeId];
        return null;
      }

      return cacheEntry.stream_data;
    },
    [isStreamExpired]
  );

  /**
   * Get cached metadata
   */
  const getCachedMetadata = useCallback((episodeId: number): any | null => {
    const cacheEntry = cacheRef.current.metadata[episodeId];
    return cacheEntry ? cacheEntry.metadata : null;
  }, []);

  /**
   * Fetch and cache stream data
   */
  const fetchAndCacheStream = useCallback(
    async (episodeId: number, languageCode?: string): Promise<any> => {
      try {
        // Only include language_code if explicitly provided
        const requestData: { episode_id: number; language_code?: string } = {
          episode_id: episodeId,
        };
        if (languageCode) {
          requestData.language_code = languageCode;
        }

        const response = await getVideoStream(requestData);

        const streamData = response.data.stream_data;

        // Cache the stream data synchronously
        const cacheEntry: StreamCacheEntry = {
          stream_data: streamData,
          expires_at: streamData.expires_at,
          cached_at: Date.now(),
        };

        cacheRef.current.streams[episodeId] = cacheEntry;

        return streamData;
      } catch (error) {
        console.error(`Failed to fetch stream for episode ${episodeId}:`, error);
        throw error;
      }
    },
    []
  );

  /**
   * Fetch and cache metadata from playback API
   *
   * Retrieves comprehensive episode data including audio_tracks, available_languages,
   * default_language, resume_position, watch_percentage, and processing_status.
   */
  const fetchAndCacheMetadata = useCallback(async (episodeId: number): Promise<any> => {
    try {
      // Use playback API for comprehensive metadata
      const response = await getVideoPlayback(episodeId);
      const metadata = response.data;

      // Cache the metadata
      const cacheEntry: MetadataCacheEntry = {
        metadata,
        cached_at: Date.now(),
      };

      cacheRef.current.metadata[episodeId] = cacheEntry;

      return metadata;
    } catch (error) {
      console.error(` [fetchAndCacheMetadata] Episode ${episodeId} - API call failed:`, error);
      throw error;
    }
  }, []);

  /**
   * Get stream data - returns cached or fetches new
   * Deduplicates in-flight requests to prevent duplicate API calls
   */
  const getStreamData = useCallback(
    async (episodeId: number, languageCode?: string): Promise<any> => {
      const cachedStream = getCachedStream(episodeId);
      if (cachedStream) {
        return cachedStream;
      }

      // Create unique key for stream request (episode + language)
      const requestKey = `${episodeId}_${languageCode || 'default'}`;

      // Check if there's already an in-flight request
      const inflightRequest = inflightStreamRequests.current.get(requestKey);
      if (inflightRequest) {
        return inflightRequest;
      }

      // Start new request and track it
      const requestPromise = fetchAndCacheStream(episodeId, languageCode).finally(() => {
        inflightStreamRequests.current.delete(requestKey);
      });

      inflightStreamRequests.current.set(requestKey, requestPromise);
      return requestPromise;
    },
    [getCachedStream, fetchAndCacheStream]
  );

  /**
   * Get metadata - returns cached or fetches new
   * Deduplicates in-flight requests to prevent duplicate API calls
   */
  const getMetadata = useCallback(
    async (episodeId: number): Promise<any> => {
      const cachedMetadata = getCachedMetadata(episodeId);
      if (cachedMetadata) {
        return cachedMetadata;
      }

      // Check if there's already an in-flight request for this episode
      const inflightRequest = inflightMetadataRequests.current.get(episodeId);
      if (inflightRequest) {
        // Return the existing promise instead of making a new request
        return inflightRequest;
      }

      // Start new request and track it
      const requestPromise = fetchAndCacheMetadata(episodeId).finally(() => {
        // Clean up the in-flight tracker when done
        inflightMetadataRequests.current.delete(episodeId);
      });

      inflightMetadataRequests.current.set(episodeId, requestPromise);
      return requestPromise;
    },
    [getCachedMetadata, fetchAndCacheMetadata]
  );

  /**
   * Prefetch stream URL for next episode (called late - 90% through video)
   * This ensures stream URL is fresh when user needs it
   * Only prefetches if user has access (checks metadata/playback first)
   */
  const prefetchStreamForNextEpisode = useCallback(
    async (currentEpisodeId: number, allEpisodes: any[]) => {
      const currentIndex = allEpisodes.findIndex((ep) => ep.id === currentEpisodeId);
      if (currentIndex === -1) return;

      const nextEpisode = allEpisodes[currentIndex + 1];
      if (!nextEpisode || nextEpisode.locked) return;

      try {
        // Check if stream is already cached and valid
        const cachedStream = getCachedStream(nextEpisode.id);
        if (cachedStream) {
          return; // Already have valid stream
        }

        // Check access control before fetching expensive stream URL
        // Use getMetadata (with deduplication) instead of direct fetch
        const metadata = await getMetadata(nextEpisode.id);

        // Only prefetch stream if user has access
        if (!metadata?.has_access) {
          return; // User doesn't have access, skip stream prefetch
        }

        // Fetch and cache stream URL
        await fetchAndCacheStream(nextEpisode.id);
      } catch (error) {
        // Silent fail - will fetch on demand if prefetch fails
      }
    },
    [getCachedStream, getMetadata, fetchAndCacheStream]
  );

  /**
   * Prefetch metadata for next N episodes after a delay (early prefetch)
   * Only prefetches metadata - stream URLs are prefetched later
   */
  const prefetchNextEpisodes = useCallback(
    (currentEpisodeId: number, allEpisodes: any[], count: number = 1, delayMs: number = 5000) => {
      // Clear any existing prefetch timer
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }

      prefetchTimerRef.current = setTimeout(async () => {
        const currentIndex = allEpisodes.findIndex((ep) => ep.id === currentEpisodeId);
        if (currentIndex === -1) return;

        // Get next N episodes
        const nextEpisodes = allEpisodes.slice(currentIndex + 1, currentIndex + 1 + count);

        for (const episode of nextEpisodes) {
          if (prefetchedEpisodesRef.current.has(episode.id)) {
            continue;
          }

          if (episode.locked) {
            continue; // Skip locked episodes
          }

          try {
            // Use getMetadata (with deduplication) for prefetching
            // It will check cache first, then fetch if needed
            await getMetadata(episode.id);
            prefetchedEpisodesRef.current.add(episode.id);
          } catch (error) {
            // Silent fail for prefetch errors
          }
        }
      }, delayMs);
    },
    [getMetadata]
  );

  /**
   * Clear prefetch timer
   */
  const cancelPrefetch = useCallback(() => {
    if (prefetchTimerRef.current) {
      clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  /**
   * Clear all cached data
   */
  const clearCache = useCallback(() => {
    cacheRef.current = { streams: {}, metadata: {} };
    prefetchedEpisodesRef.current.clear();
    cancelPrefetch();
  }, [cancelPrefetch]);

  /**
   * Remove specific episode from cache
   */
  const removeCachedEpisode = useCallback((episodeId: number) => {
    delete cacheRef.current.streams[episodeId];
    delete cacheRef.current.metadata[episodeId];
    prefetchedEpisodesRef.current.delete(episodeId);
  }, []);

  /**
   * Get cache statistics
   */
  const getCacheStats = useCallback(() => {
    return {
      totalStreams: Object.keys(cacheRef.current.streams).length,
      totalMetadata: Object.keys(cacheRef.current.metadata).length,
      expiredStreams: Object.values(cacheRef.current.streams).filter(isStreamExpired).length,
    };
  }, [isStreamExpired]);

  return {
    // Core functions
    getStreamData,
    getMetadata,
    getCachedStream,
    getCachedMetadata,

    // Prefetch control
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
    cancelPrefetch,

    // Cache management
    clearCache,
    removeCachedEpisode,
    getCacheStats,
  };
};
