# Frontend Caching Infrastructure

This document describes the caching infrastructure introduced for the Home screen and its related data sets (genres, home sections, Continue Watching, Watch Again). It covers storage strategy, TTLs, refresh events, and key naming.

## Overview

The frontend cache is built on three layers:

- In-memory cache (fast access during session)
- AsyncStorage (persistent cache across sessions)
- Network (API source of truth, with conditional requests where supported)

The cache is implemented via `CacheStore` and coordinated by `HomeCacheService` for Home-related data.

## Approach

Plan for implementation and how it works end-to-end:

1. Define cache scope for every request using `useCacheScope` (language + user ID) to avoid cross-language or cross-user data.
2. Standardize cache keys in `cacheKeys` so all entries follow a predictable, versioned format.
3. Read from cache first via `CacheStore` (memory, then AsyncStorage) and compute freshness using TTL.
4. If fresh, return cached data immediately to keep the UI responsive.
5. If stale or missing, perform a network request and include `If-None-Match` when an ETag exists.
6. On `304 Not Modified`, keep cached data and simply refresh the timestamp (no payload download).
7. On `200`, store payload + ETag + TTL in the cache for future reads.
8. On Home screen, fetch a bundle (genres + sections) and prefetch extras (Continue Watching + Watch Again).
9. On focus/foreground, trigger refresh if stale using `useCacheRefreshEvents`.
10. On pagination, merge new items and persist updated sections back to cache.

## Core Building Blocks

**Cache Services:**
- `CacheStore` (frontend/src/services/cache/CacheStore.ts) - Two-tier storage
- `cacheKeys` (frontend/src/services/cache/cacheKeys.ts) - Key generation
- `cachePolicies` (frontend/src/services/cache/cachePolicies.ts) - TTL configs
- `etag` (frontend/src/services/cache/etag.ts) - ETag helper
- `HomeCacheService` (frontend/src/services/cache/HomeCacheService.ts) - Home data caching
- `MyListCacheService` (frontend/src/services/cache/MyListCacheService.ts) - MyList data caching
- `ShowCacheService` (frontend/src/services/cache/ShowCacheService.ts) - Show detail caching

**Hooks:**
- `useCacheScope` (frontend/src/hooks/useCacheScope.ts) - Scope builder (language + userId)
- `useCacheRefreshEvents` (frontend/src/hooks/useCacheRefreshEvents.ts) - Foreground refresh
- `useStreamCache` (frontend/src/hooks/useStreamCache.ts) - Stream URL caching
- `useVideoCache` (frontend/src/hooks/useVideoCache.ts) - Video metadata caching

**Utils:**
- `cacheManager` (frontend/src/utils/cacheManager.ts) - Cache stats & clearing
- `streamUtils` (frontend/src/utils/streamUtils.ts) - Stream URL management

**Components:**
- `CacheDebugPanel` (frontend/src/components/CacheDebugPanel.tsx) - Dev-only inspector
- `ClearCacheModal` (frontend/src/components/settingsScreen/ClearCacheModal.tsx) - User cache clearing

## Data Sets Cached

**Home Screen (via HomeCacheService):**
- Genres list (`/contents/genres/`)
- Home sections (`/user_progress/home/`)
  - Sections: `latest_releases`, `coming_soon`, `you_might_like`
- Continue Watching (episodes + series)
- Watch Again (episodes + series)

**MyList Screen (via MyListCacheService):**
- Following/bookmarked shows (`/user_progress/mylist/following/`)
- Reserved shows (`/user_progress/mylist/reserved/`)
- Watch history with pagination (`/user_progress/watch-history/`)
- Coming soon shows (`/user_progress/mylist/coming-soon/`)

**Stream URLs (via useStreamCache):**
- Signed video stream URLs with 30-min TTL
- Automatic expiration tracking and refresh
- In-memory only (not persisted)

Note: Continue Watching and Watch Again are cached separately but are prefetched as part of the Home flow.

## TTLs

Defined in `frontend/src/services/cache/cachePolicies.ts`:

**Home Screen:**
- Genres: 24 hours (fairly static)
- Home bundle: 10 minutes (content updates frequently)
- Continue Watching: 5 minutes (progress changes often)
- Watch Again: 5 minutes (similar to progress)

**MyList Screen:**
- Following: 5 minutes (user-driven changes)
- Reserved: 5 minutes (user-driven changes)
- History: 3 minutes (frequently updated)
- Coming Soon: 30 minutes (less frequently changed)

**Profile Screen (Industry-Standard):**
- Transactions: 2 minutes (financial data - industry standard for real-time financial transactions)
- Consumption: 3 minutes (user activity logs - industry standard for activity tracking)

**Settings Screen:**
- Cache size: 10 minutes (non-critical data - industry standard for infrequently changing metrics)

**Stream URLs:**
- 30 minutes (server-signed URL TTL)
- 5-minute buffer for proactive refresh

These TTLs are stored alongside each cache entry (`timestamp` + `ttlMs`).

## Refresh Events

Home bundle refresh:

- Uses `useCacheRefreshEvents` in `HomeScreen`.
- Triggers on screen focus and app foreground if the cached bundle is stale.
- Pull-to-refresh forces a bundle reload and refreshes genres.

Continue Watching refresh:

- `useContinueWatching` loads from cache first.
- Refreshes when stale, or on foreground if auto refresh is enabled.
- Still uses a 60s interval when the app is active and screen is focused.

Watch Again refresh:

- `useWatchAgain` loads from cache first.
- Refreshes when stale.
- No interval refresh by default.

## Cache Keys

All keys share a prefix: `ks_cache_v1`

**Home Screen Keys:**
- Genres: `ks_cache_v1:home:genres:lang=<lang>:user=<id|anon>`
- Home bundle: `ks_cache_v1:home:bundle:genre=<id|new>:limit=<n>:lang=<lang>:user=<id|anon>`
- Continue Watching: `ks_cache_v1:home:continue-watching:genre=<id|new>:epLimit=<n>:seriesLimit=<n>:lang=<lang>:user=<id|anon>`
- Watch Again: `ks_cache_v1:home:watch-again:genre=<id|new>:epLimit=<n>:seriesLimit=<n>:lang=<lang>:user=<id|anon>`

**MyList Screen Keys:**
- Following: `ks_cache_v1:mylist:following:lang=<lang>:user=<id|anon>`
- Reserved: `ks_cache_v1:mylist:reserved:lang=<lang>:user=<id|anon>`
- History: `ks_cache_v1:mylist:history:page=<n>:lang=<lang>:user=<id|anon>`
- Coming Soon: `ks_cache_v1:mylist:coming-soon:lang=<lang>:user=<id|anon>`

**Profile Screen Keys:**
- Transactions: `ks_cache_v1:profile:transactions:lang=<lang>:user=<id|anon>`
- Consumption: `ks_cache_v1:profile:consumption:lang=<lang>:user=<id|anon>`

Language and user ID are included in keys to prevent cross-user or cross-language contamination.

## Conditional Requests (ETag)

Backend ETag support is implemented for:

- Genres (`/contents/genres/`)
- Home bundle (`/user_progress/home/`) and section pagination (`/user_progress/home/section/`)
- Continue Watching episodes/series
- Watch Again episodes/series

When an ETag is present in the cached entry, requests include `If-None-Match`. A `304` response reuses cached data and updates the cache timestamp.

ETag values are computed server-side from the full JSON payload and returned with
`Cache-Control: private, no-cache, must-revalidate`. The client sends `If-None-Match`
on subsequent requests and reuses cached data on `304 Not Modified`.

## Debugging

A development-only cache monitor is available:

- `CacheDebugPanel` shows cache keys, TTL state, size, and raw payloads.
- It supports manual refresh and cache clearing for `ks_cache_v1` entries.

## Cache Invalidation

**MyListCacheService provides selective invalidation:**

```typescript
// After bookmark/unbookmark
await myListCacheService.invalidateFollowing(scope);

// After reserve/unreserve
await myListCacheService.invalidateReserved(scope);

// After delete history
await myListCacheService.invalidateHistory(scope, page);
```

**When to invalidate:**
- Bookmark/unbookmark show → `invalidateFollowing()`
- Reserve/cancel reservation → `invalidateReserved()`
- Delete watch history → `invalidateHistory()`
- Language change → All caches (scope changes)
- Logout → All user-scoped caches

## Stream URL Caching

Stream URLs are signed with 30-min TTL and cached in-memory:

```typescript
const { getValidStreamData, cacheStream } = useStreamCache();

// Get valid stream or auto-refresh if expired (5-min buffer)
const streamData = await getValidStreamData(episodeId);

// Manual caching
cacheStream(episodeId, streamData);
```

**Features:**
- Automatic expiration detection (5-min buffer before 30-min TTL)
- Auto-refresh expired URLs
- Cleanup every 60s removes expired entries
- In-memory only (not persisted to AsyncStorage)

## Cache Management

**User-facing:**
- Settings → Clear Cache (preserves auth tokens + language preference)
- Clears all cached data except: `authToken`, `refreshToken`, `userCredentials`, `selectedLanguage`

**Developer-facing:**
- `CacheDebugPanel` - Dev-only UI showing all cache entries, states, ETags, sizes
- `cacheManager` utilities:
  ```typescript
  const stats = await getCacheStats();        // Get cache statistics
  await clearAllCache();                       // Clear all (preserves auth)
  await clearCacheCategory('videoCache');      // Clear specific category
  await performCacheCleanup();                 // Remove expired entries
  ```

**Cache categories tracked:**
- `videoCache` - Stream URLs, quality settings, episode metadata
- `userPreferences` - Balance, language, notification settings
- `analytics` - Queued events, user activity metrics
- `episodeData` - Episode data, series data, MyList status, watch history
- `authentication` - Auth tokens, refresh tokens, credentials
- `other` - Uncategorized entries

## Request De-duplication

Both cache services prevent concurrent duplicate requests:

```typescript
// In-flight tracking prevents redundant API calls
private followingInFlight = new Map<string, Promise<CacheFetchResult>>();

async fetchFollowing(scope) {
  const key = cacheKeys.myListFollowing(scope);

  // Return existing promise if already in-flight
  if (this.followingInFlight.has(key)) {
    return this.followingInFlight.get(key)!;
  }

  // Track new request
  const request = (async () => {
    try {
      // Fetch and cache...
      return result;
    } finally {
      this.followingInFlight.delete(key);
    }
  })();

  this.followingInFlight.set(key, request);
  return request;
}
```

## Stale-While-Revalidate

Cache services implement stale-while-revalidate for better UX:

1. Check cache for fresh data → Return immediately if fresh
2. Check network with ETag → Return cached if 304 Not Modified
3. Update cache with new data if 200 OK
4. On network error → Return stale cache as fallback

This provides instant UI updates with cached data while ensuring eventual freshness.

## Notes

- Home bundle cache does not include Continue Watching or Watch Again payloads directly. These are cached separately and prefetched during Home load.
- Cache entries are updated when pagination loads more items (home sections).
- If you change TTLs or key structure, invalidate old keys by bumping `CACHE_PREFIX`.
- Stream URLs are in-memory only and not persisted across app restarts.
- Cache scope (language + userId) ensures proper isolation between users and languages.
- ETag validation saves bandwidth by avoiding payload transfers on 304 responses.
