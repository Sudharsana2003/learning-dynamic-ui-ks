/**
 * Stream Cache Management Example
 *
 * This example demonstrates how to use the stream caching system
 * with automatic cleanup and URL expiration handling.
 */

import React, { useState, useCallback } from 'react';
import { View, Button, ScrollView } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { getCacheStats, type StreamCache } from 'utils/streamUtils';

export const StreamCacheExample: React.FC = () => {
  const [streamCache, setStreamCache] = useState<StreamCache>({});

  // Example of monitoring cache health
  const checkCacheHealth = useCallback(() => {
    const stats = getCacheStats(streamCache);

    console.log('=== Stream Cache Health Report ===');
    console.log(`Total cached episodes: ${stats.totalEntries}`);
    console.log(`Expired entries: ${stats.expiredEntries}`);
    console.log(`Average age: ${stats.averageAge} seconds`);
    console.log(`Oldest entry: ${stats.oldestEntry} seconds`);

    // Alert if too many expired entries
    if (stats.expiredEntries > stats.totalEntries * 0.3) {
      console.warn('⚠️ Warning: More than 30% of cache entries are expired');
    }

    // Alert if cache is getting too large
    if (stats.totalEntries > 50) {
      console.warn('⚠️ Warning: Cache has more than 50 entries, consider cleanup');
    }

    return stats;
  }, [streamCache]);

  return (
    <ScrollView style={{ padding: 20 }}>
      <GlobalText style={{ fontSize: 18, fontWeight: 'bold', marginBottom: 20 }}>
        Stream Cache Management Example
      </GlobalText>

      <GlobalText style={{ marginBottom: 10 }}>
        Current cache entries: {Object.keys(streamCache).length}
      </GlobalText>

      <Button title="Check Cache Health" onPress={checkCacheHealth} />

      <View style={{ marginTop: 20 }}>
        <GlobalText style={{ fontWeight: 'bold' }}>Cache Features:</GlobalText>
        <GlobalText>• ✅ Automatic expiration detection (5 min buffer)</GlobalText>
        <GlobalText>• ✅ Automatic URL refresh when expired</GlobalText>
        <GlobalText>• ✅ Cleanup of non-active episodes</GlobalText>
        <GlobalText>• ✅ Periodic removal of expired entries</GlobalText>
        <GlobalText>• ✅ Memory leak prevention</GlobalText>
        <GlobalText>• ✅ Comprehensive error handling</GlobalText>
        <GlobalText>• ✅ Debug logging and statistics</GlobalText>
      </View>
    </ScrollView>
  );
};

/**
 * Usage in VideoFeedScreen:
 *
 * 1. Stream URLs are automatically cached with expiration timestamps
 * 2. Before using a cached URL, the system checks if it's expired
 * 3. If expired, a new URL is automatically fetched
 * 4. Failed refresh attempts are handled gracefully
 * 5. Cache is cleaned up when episodes change or component unmounts
 * 6. Periodic cleanup removes expired entries every minute
 *
 * Error Handling:
 * - 403 errors: User needs to unlock episode
 * - 404 errors: Episode not found
 * - 500+ errors: Server issues, may retry
 * - Network errors: Removes expired entry from cache
 *
 * Memory Management:
 * - Cache entries removed when episodes no longer active
 * - Expired entries automatically removed
 * - Entire cache cleared on component unmount
 * - Periodic cleanup prevents memory growth
 *
 * Performance Benefits:
 * - Avoids unnecessary API calls for valid cached URLs
 * - Automatically refreshes expired URLs before they cause playback issues
 * - Reduces network usage and improves user experience
 * - Prevents video playback interruptions from expired URLs
 */
