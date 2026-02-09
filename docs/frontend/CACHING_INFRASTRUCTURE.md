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

- `CacheStore` (frontend/src/services/cache/CacheStore.ts)
- `cacheKeys` (frontend/src/services/cache/cacheKeys.ts)
- `cachePolicies` (frontend/src/services/cache/cachePolicies.ts)
- `HomeCacheService` (frontend/src/services/cache/HomeCacheService.ts)
- `useCacheRefreshEvents` (frontend/src/hooks/useCacheRefreshEvents.ts)
- `CacheDebugPanel` (frontend/src/components/CacheDebugPanel.tsx)

## Data Sets Cached

Home bundle:

- Genres list (`/contents/genres/`)
- Home sections (`/user_progress/home/`)
- Sections included: `latest_releases`, `coming_soon`, `you_might_like`

Home extras:

- Continue Watching (episodes + series)
- Watch Again (episodes + series)

Note: Continue Watching and Watch Again are cached separately but are prefetched as part of the Home flow.

## TTLs

Defined in `frontend/src/services/cache/cachePolicies.ts`:

- Genres: 24 hours
- Home bundle: 10 minutes
- Continue Watching: 5 minutes
- Watch Again: 5 minutes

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

All keys share a prefix:

- `ks_cache_v1`

Key patterns (simplified):

- Genres: `ks_cache_v1:home:genres:lang=<lang>:user=<id|anon>`
- Home bundle: `ks_cache_v1:home:bundle:genre=<id|new>:limit=<n>:lang=<lang>:user=<id|anon>`
- Continue Watching: `ks_cache_v1:home:continue-watching:genre=<id|new>:epLimit=<n>:seriesLimit=<n>:lang=<lang>:user=<id|anon>`
- Watch Again: `ks_cache_v1:home:watch-again:genre=<id|new>:epLimit=<n>:seriesLimit=<n>:lang=<lang>:user=<id|anon>`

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

## Notes

- Home bundle cache does not include Continue Watching or Watch Again payloads directly. These are cached separately and prefetched during Home load.
- Cache entries are updated when pagination loads more items (home sections).
- If you change TTLs or key structure, invalidate old keys by bumping `CACHE_PREFIX`.
