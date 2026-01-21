import { useState, useEffect, useCallback } from 'react';
import {
  isStreamExpired,
  refreshStreamUrl,
  removeExpiredEntries,
  createCacheEntry,
  getCacheStats,
  type StreamCache,
  type StreamCacheEntry,
} from '../utils/streamUtils';

export const useStreamCache = () => {
  const [streamCache, setStreamCache] = useState<StreamCache>({});

  // Automatic cleanup with memory management
  useEffect(() => {
    const cleanupInterval = setInterval(() => {
      setStreamCache((prevCache) => {
        const cleanedCache = removeExpiredEntries(prevCache);
        if (Object.keys(cleanedCache).length !== Object.keys(prevCache).length) {
          console.log(
            `🧹 Cleaned up expired cache entries. Before: ${
              Object.keys(prevCache).length
            }, After: ${Object.keys(cleanedCache).length}`
          );
        }
        return cleanedCache;
      });
    }, 60000); // Check every minute

    return () => {
      clearInterval(cleanupInterval);
      setStreamCache({});
    };
  }, []);

  // Check if a cached stream URL has expired
  const isStreamExpiredLocal = useCallback((cacheEntry: StreamCacheEntry): boolean => {
    return isStreamExpired(cacheEntry, 5); // 5 minute buffer
  }, []);

  const getValidStreamData = useCallback(
    async (episodeId: number) => {
      const cacheEntry = streamCache[episodeId];

      if (!cacheEntry || isStreamExpiredLocal(cacheEntry)) {
        console.log(`🔄 Refreshing expired/missing stream for episode ${episodeId}`);
        try {
          const streamData = await refreshStreamUrl(episodeId.toString());
          if (streamData) {
            const newCacheEntry = createCacheEntry(episodeId, streamData);
            setStreamCache((prev) => ({ ...prev, [episodeId]: newCacheEntry }));
            return streamData;
          }
        } catch (error) {
          console.error(`Failed to refresh stream URL for episode ${episodeId}:`, error);
          setStreamCache((prev) => {
            const newCache = { ...prev };
            delete newCache[episodeId];
            return newCache;
          });
          throw error;
        }
      }

      return cacheEntry.stream_data;
    },
    [streamCache, isStreamExpiredLocal]
  );

  const cacheStream = useCallback((episodeId: number, streamData: any) => {
    const cacheEntry = createCacheEntry(episodeId, streamData);
    setStreamCache((prev) => ({ ...prev, [episodeId]: cacheEntry }));
  }, []);

  const getCachedStream = useCallback(
    (episodeId: number) => {
      const cacheEntry = streamCache[episodeId];
      if (!cacheEntry || isStreamExpiredLocal(cacheEntry)) {
        return null;
      }
      return cacheEntry.stream_data;
    },
    [streamCache, isStreamExpiredLocal]
  );

  // Clean up cache entries for episodes that are no longer in the list
  const cleanupObsoleteEntries = useCallback((episodeIds: Set<number>) => {
    setStreamCache((prevCache) => {
      const currentEpisodeIds = episodeIds;
      const cleaned: StreamCache = {};

      Object.entries(prevCache).forEach(([episodeId, cacheEntry]) => {
        if (currentEpisodeIds.has(parseInt(episodeId))) {
          cleaned[parseInt(episodeId)] = cacheEntry;
        }
      });

      // Log stats after cleaning
      const stats = getCacheStats(cleaned);
      if (stats.totalEntries > 0) {
        console.log('📊 Stream cache stats:', stats);
      }

      return cleaned;
    });
  }, []);

  return {
    streamCache,
    getValidStreamData,
    cacheStream,
    getCachedStream,
    cleanupObsoleteEntries,
  };
};
