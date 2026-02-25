/**
 * Video Cache Hook - Smart caching for stream data and metadata
 *
 * Hybrid Prefetch Strategy:
 * 1. Early prefetch: Metadata only (5 seconds after playback starts)
 * 2. Late prefetch: Stream URL (adaptive threshold based on video duration)
 * 3. Stream URLs have 30-min TTL - late prefetch ensures fresh URLs
 * 4. Always validates expiry before using cached streams
 * 5. Automatic cache cleanup for expired entries
 *
 * Stream cache keys include language code to prevent collision when switching languages.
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
  streams: { [key: string]: StreamCacheEntry };
  metadata: { [episodeId: number]: MetadataCacheEntry };
}

/**
 * Build composite stream cache key to avoid language collision.
 */
const streamCacheKey = (episodeId: number, languageCode?: string): string =>
  `${episodeId}_${languageCode || 'default'}`;

/**
 * Adaptive prefetch threshold based on video duration.
 * Short videos need earlier prefetch so the next URL is ready.
 */
export const getStreamPrefetchThreshold = (durationSec: number): number => {
  if (durationSec < 180) return 0.65; // <3 min → ~18s remaining at 50s video
  if (durationSec < 600) return 0.8; // <10 min
  return 0.9; // 10+ min (current behavior)
};

// Module-level singletons: survive VideoFeedScreen unmount/remount (back-nav, tab switches).
// Stream entries self-evict via expires_at validation; metadata has no TTL but is cheap.
const moduleCache: CacheState = { streams: {}, metadata: {} };
const modulePrefetchedEpisodes = new Set<number>();
const moduleInflightMetadata = new Map<number, Promise<any>>();
const moduleInflightStreams = new Map<string, Promise<any>>();

/** Total outstanding API calls (metadata + stream). Used to throttle prefetch. */
let outstandingCallCount = 0;
const MAX_OUTSTANDING_CALLS = 5;
/** Higher threshold for active video fetch — delays but never blocks. */
export const MAX_OUTSTANDING_CALLS_ACTIVE = 8;

export const useVideoCache = () => {
  const cacheRef = useRef<CacheState>(moduleCache);

  const prefetchTimerRef = useRef<NodeJS.Timeout | null>(null);
  const prefetchedEpisodesRef = useRef<Set<number>>(modulePrefetchedEpisodes);

  // Track in-flight requests to prevent duplicate API calls
  const inflightMetadataRequests = useRef<Map<number, Promise<any>>>(moduleInflightMetadata);
  const inflightStreamRequests = useRef<Map<string, Promise<any>>>(moduleInflightStreams);

  useEffect(() => {
    return () => {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }
    };
  }, []);

  const isStreamExpired = useCallback((cacheEntry: StreamCacheEntry): boolean => {
    if (!cacheEntry.expires_at) return false;

    const expiresAt = new Date(cacheEntry.expires_at);
    const now = new Date();

    // Consider expired if less than 5 minutes remaining
    const bufferTime = 5 * 60 * 1000;
    return expiresAt.getTime() - now.getTime() <= bufferTime;
  }, []);

  /**
   * Get cached stream data if valid, otherwise return null.
   * Uses composite key (episodeId + languageCode) to avoid language collision.
   */
  const getCachedStream = useCallback(
    (episodeId: number, languageCode?: string): any | null => {
      const key = streamCacheKey(episodeId, languageCode);
      const cacheEntry = cacheRef.current.streams[key];

      if (!cacheEntry) return null;

      if (isStreamExpired(cacheEntry)) {
        delete cacheRef.current.streams[key];
        return null;
      }

      return cacheEntry.stream_data;
    },
    [isStreamExpired]
  );

  /**
   * Write stream data directly into the cache (e.g. from unlock response).
   * Avoids a separate POST /stream/ round-trip when stream_data is already available.
   */
  const setCachedStream = useCallback(
    (episodeId: number, streamData: any, languageCode?: string): void => {
      const key = streamCacheKey(episodeId, languageCode);
      cacheRef.current.streams[key] = {
        stream_data: streamData,
        expires_at: streamData.expires_at,
        cached_at: Date.now(),
      };
    },
    []
  );

  const getCachedMetadata = useCallback((episodeId: number): any | null => {
    const cacheEntry = cacheRef.current.metadata[episodeId];
    return cacheEntry ? cacheEntry.metadata : null;
  }, []);

  /**
   * Fetch and cache stream data with composite language key.
   */
  const fetchAndCacheStream = useCallback(
    async (episodeId: number, languageCode?: string): Promise<any> => {
      outstandingCallCount++;
      try {
        const requestData: { episode_id: number; language_code?: string } = {
          episode_id: episodeId,
        };
        if (languageCode) {
          requestData.language_code = languageCode;
        }

        const response = await getVideoStream(requestData);
        const streamData = response.data.stream_data;

        const key = streamCacheKey(episodeId, languageCode);
        const cacheEntry: StreamCacheEntry = {
          stream_data: streamData,
          expires_at: streamData.expires_at,
          cached_at: Date.now(),
        };

        cacheRef.current.streams[key] = cacheEntry;

        return streamData;
      } catch (error) {
        console.error(`Failed to fetch stream for episode ${episodeId}:`, error);
        throw error;
      } finally {
        outstandingCallCount--;
      }
    },
    []
  );

  const fetchAndCacheMetadata = useCallback(async (episodeId: number): Promise<any> => {
    outstandingCallCount++;
    try {
      const response = await getVideoPlayback(episodeId);
      const metadata = response.data;

      const cacheEntry: MetadataCacheEntry = {
        metadata,
        cached_at: Date.now(),
      };

      cacheRef.current.metadata[episodeId] = cacheEntry;

      return metadata;
    } catch (error) {
      console.error(` [fetchAndCacheMetadata] Episode ${episodeId} - API call failed:`, error);
      throw error;
    } finally {
      outstandingCallCount--;
    }
  }, []);

  /**
   * Get stream data - returns cached or fetches new.
   * Uses composite key for cache lookup to handle language switching.
   */
  const getStreamData = useCallback(
    async (episodeId: number, languageCode?: string): Promise<any> => {
      const cachedStream = getCachedStream(episodeId, languageCode);
      if (cachedStream) {
        return cachedStream;
      }

      const requestKey = `${episodeId}_${languageCode || 'default'}`;

      const inflightRequest = inflightStreamRequests.current.get(requestKey);
      if (inflightRequest) {
        return inflightRequest;
      }

      const requestPromise = fetchAndCacheStream(episodeId, languageCode).finally(() => {
        inflightStreamRequests.current.delete(requestKey);
      });

      inflightStreamRequests.current.set(requestKey, requestPromise);
      return requestPromise;
    },
    [getCachedStream, fetchAndCacheStream]
  );

  const getMetadata = useCallback(
    async (episodeId: number): Promise<any> => {
      const cachedMetadata = getCachedMetadata(episodeId);
      if (cachedMetadata) {
        return cachedMetadata;
      }

      const inflightRequest = inflightMetadataRequests.current.get(episodeId);
      if (inflightRequest) {
        return inflightRequest;
      }

      const requestPromise = fetchAndCacheMetadata(episodeId).finally(() => {
        inflightMetadataRequests.current.delete(episodeId);
      });

      inflightMetadataRequests.current.set(episodeId, requestPromise);
      return requestPromise;
    },
    [getCachedMetadata, fetchAndCacheMetadata]
  );

  const prefetchStreamForNextEpisode = useCallback(
    async (currentEpisodeId: number, allEpisodes: any[], languageCode?: string) => {
      const currentIndex = allEpisodes.findIndex((ep) => ep.id === currentEpisodeId);
      if (currentIndex === -1) return;

      const nextEpisode = allEpisodes[currentIndex + 1];
      if (!nextEpisode || nextEpisode.locked) return;

      try {
        const cachedStream = getCachedStream(nextEpisode.id, languageCode);
        if (cachedStream) {
          return;
        }

        const metadata = await getMetadata(nextEpisode.id);

        if (!metadata?.has_access) {
          return;
        }

        await fetchAndCacheStream(nextEpisode.id, languageCode);
      } catch (error) {
        // Silent fail - will fetch on demand if prefetch fails
      }
    },
    [getCachedStream, getMetadata, fetchAndCacheStream]
  );

  /**
   * Prefetch metadata for next N episodes after a delay (early prefetch).
   * Default count increased to 2 for better UX.
   */
  const prefetchNextEpisodes = useCallback(
    (currentEpisodeId: number, allEpisodes: any[], count: number = 2, delayMs: number = 5000) => {
      if (prefetchTimerRef.current) {
        clearTimeout(prefetchTimerRef.current);
      }

      prefetchTimerRef.current = setTimeout(async () => {
        const currentIndex = allEpisodes.findIndex((ep) => ep.id === currentEpisodeId);
        if (currentIndex === -1) return;

        const nextEpisodes = allEpisodes.slice(currentIndex + 1, currentIndex + 1 + count);

        for (const episode of nextEpisodes) {
          if (prefetchedEpisodesRef.current.has(episode.id)) {
            continue;
          }

          if (episode.locked) {
            continue;
          }

          try {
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

  const cancelPrefetch = useCallback(() => {
    if (prefetchTimerRef.current) {
      clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  /**
   * Clear all cached data including in-flight request maps.
   */
  const clearCache = useCallback(() => {
    // Clear in-place to preserve module-level reference
    for (const key of Object.keys(cacheRef.current.streams)) delete cacheRef.current.streams[key];
    for (const key of Object.keys(cacheRef.current.metadata))
      delete cacheRef.current.metadata[Number(key)];
    prefetchedEpisodesRef.current.clear();
    inflightMetadataRequests.current.clear();
    inflightStreamRequests.current.clear();
    cancelPrefetch();
  }, [cancelPrefetch]);

  /**
   * Remove specific episode from cache.
   * Removes all language variants by prefix match on stream keys.
   */
  const removeCachedEpisode = useCallback((episodeId: number) => {
    const prefix = `${episodeId}_`;
    for (const key of Object.keys(cacheRef.current.streams)) {
      if (key.startsWith(prefix)) {
        delete cacheRef.current.streams[key];
      }
    }
    delete cacheRef.current.metadata[episodeId];
    prefetchedEpisodesRef.current.delete(episodeId);
  }, []);

  const getCacheStats = useCallback(() => {
    return {
      totalStreams: Object.keys(cacheRef.current.streams).length,
      totalMetadata: Object.keys(cacheRef.current.metadata).length,
      expiredStreams: Object.values(cacheRef.current.streams).filter(isStreamExpired).length,
    };
  }, [isStreamExpired]);

  /**
   * Check if an episode has any in-flight API request (metadata or stream).
   * Used by VideoFeedScreen to skip prefetch for episodes already being fetched.
   */
  const hasInflightRequest = useCallback((episodeId: number, languageCode?: string): boolean => {
    const streamKey = `${episodeId}_${languageCode || 'default'}`;
    return (
      inflightMetadataRequests.current.has(episodeId) ||
      inflightStreamRequests.current.has(streamKey)
    );
  }, []);

  /** True when outstanding API calls exceed the given threshold (default: prefetch cap). */
  const isOverCapacity = useCallback((threshold?: number): boolean => {
    return outstandingCallCount >= (threshold ?? MAX_OUTSTANDING_CALLS);
  }, []);

  return {
    // Core functions
    getStreamData,
    getMetadata,
    getCachedStream,
    setCachedStream,
    getCachedMetadata,

    // Prefetch control
    prefetchNextEpisodes,
    prefetchStreamForNextEpisode,
    cancelPrefetch,

    // Cache management
    clearCache,
    removeCachedEpisode,
    getCacheStats,

    // In-flight tracking
    hasInflightRequest,
    isOverCapacity,
  };
};
