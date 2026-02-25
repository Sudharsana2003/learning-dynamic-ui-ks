/**
 * Background Cache Refresh
 *
 * Refreshes home screen data (genres + home bundle) and warms trailers
 * for top shows in the background so the app feels instant when the user returns.
 * Also runs LRU eviction.
 *
 * iOS limits background fetches to ~2-3 calls/day. Android is more generous.
 * This is best-effort — if it doesn't run, the user gets a normal cache miss.
 */
import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { cacheStore } from './CacheStore';
import { homeCacheService } from './HomeCacheService';
import { showCacheService } from './ShowCacheService';
import { getPersistedScope } from './cacheKeys';

const BACKGROUND_FETCH_TASK = 'ks-background-cache-refresh';

// Defines the background task. Must be called at module scope (outside components).
// Wrapped in try/catch for Expo Go where TaskManager native module may not be available.
try {
  TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    try {
      // Run LRU eviction first
      cacheStore.evictIfNeeded();

      // Read the scope persisted by the foreground app (falls back to Tamil/anon)
      const scope = getPersistedScope();

      const isStale = await homeCacheService.isBundleStale(scope, null);
      if (!isStale) {
        return BackgroundFetch.BackgroundFetchResult.NoData;
      }

      // Refresh home bundle (genres + sections)
      const bundleResult = await homeCacheService.fetchBundle(scope, null, true, true);
      console.log('[BackgroundCacheRefresh] Home data refreshed');

      // Warm trailers for top 5 shows from cached home data (best-effort, fast)
      const homeData = bundleResult.homeData?.data;
      if (homeData) {
        const shows = [
          ...(homeData.latest_releases?.items || []),
          ...(homeData.you_might_like?.items || []),
        ];
        // Deduplicate by show ID and take top 5
        const seen = new Set<number>();
        const topShows: number[] = [];
        for (const show of shows) {
          if (!seen.has(show.id)) {
            seen.add(show.id);
            topShows.push(show.id);
            if (topShows.length >= 5) break;
          }
        }

        if (topShows.length > 0) {
          await Promise.allSettled(
            topShows.map((showId) => showCacheService.fetchTrailers(scope, showId, true))
          );
          console.log(`[BackgroundCacheRefresh] Warmed trailers for ${topShows.length} shows`);
        }
      }

      return BackgroundFetch.BackgroundFetchResult.NewData;
    } catch (error) {
      console.warn('[BackgroundCacheRefresh] Failed:', error);
      return BackgroundFetch.BackgroundFetchResult.Failed;
    }
  });
} catch (error) {
  console.warn('[BackgroundCacheRefresh] defineTask failed (Expo Go?):', error);
}

// Registers the background fetch task. Call once on app startup.
export async function registerBackgroundCacheRefresh(): Promise<void> {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_FETCH_TASK);
    if (isRegistered) return;

    await BackgroundFetch.registerTaskAsync(BACKGROUND_FETCH_TASK, {
      minimumInterval: 15 * 60, // 15 minutes (iOS will throttle to ~2-3/day)
      stopOnTerminate: false,
      startOnBoot: true,
    });
    console.log('[BackgroundCacheRefresh] Registered');
  } catch (error) {
    // Background fetch not available (e.g., Expo Go, simulator)
    console.warn('[BackgroundCacheRefresh] Registration failed:', error);
  }
}

// Unregisters the background fetch task.
export async function unregisterBackgroundCacheRefresh(): Promise<void> {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_FETCH_TASK);
    if (!isRegistered) return;

    await BackgroundFetch.unregisterTaskAsync(BACKGROUND_FETCH_TASK);
    console.log('[BackgroundCacheRefresh] Unregistered');
  } catch (error) {
    console.warn('[BackgroundCacheRefresh] Unregistration failed:', error);
  }
}
