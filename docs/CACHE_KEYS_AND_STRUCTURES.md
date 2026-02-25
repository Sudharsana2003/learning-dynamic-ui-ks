# Cache Keys & Data Structures Reference

Complete reference for every cache key, its JSON structure, TTL, storage layer, and data ownership classification. Written for the **50 series x 30 episodes = 1,500 episode** launch target.

---

## 1. Scale Assessment (50 x 30 Launch)

| Layer | Limit | Typical User Footprint | Headroom |
|-------|-------|----------------------|----------|
| **MMKV (frontend)** | 50 MB (LRU eviction at `evictIfNeeded()`) | ~200-250 KB per user | ~225x |
| **Redis (backend)** | 50 connections, zlib compression >1 KB | ~500 KB per active user's cached endpoints | Comfortable for 10k+ concurrent |

**Verdict:** The architecture handles 1,500 episodes easily.

- **MMKV**: With ~20-30 cache keys updated every 5-30 min, the MMKV file stays <4 MB. LRU eviction kicks in at 50 MB, evicts 25% of entries by oldest timestamp.
- **Redis**: Signal-based invalidation (via `CacheKeyBuilder.pattern_for_entity()`), circuit breaker after 5 failures, XFetch probabilistic early recomputation prevents thundering herd.

---

## 2. Data Ownership Classification

| Category | Data | Why This Classification |
|----------|------|------------------------|
| **User-Specific** | Continue Watching, Watch Again, My List (following/reserved/history), episode `locked` field, `has_access`, `resume_position`, `user_balance`, stream URLs | Depends on user's unlocks, subscription status, watch progress |
| **Common** | Genres, home sections (latest_releases, coming_soon, you_might_like), show metadata, trailers (minus `is_liked`) | Same for all users at same language/genre |
| **Ephemeral** | Stream URLs (30-min signed), prefetch metadata (useRef cache) | In-memory only, not persisted to MMKV |

### Key Callout: Episode Lists Are User-Specific

Episode lists (`showEpisodes`) **look common** but contain the `locked` field, which is computed per-user from their unlocks + subscription status (see `EpisodeListSerializer.get_locked()`). Every user gets their own cached copy. The cache key includes `user={userId}` for this reason.

Similarly, `is_reserved` on `ShowListSerializer` and `is_liked` on `TrailerListSerializer` are user-specific fields embedded in otherwise-common data.

---

## 3. Frontend Cache Keys — Full Reference

All keys use the prefix `ks_cache_v1` and include `lang={language}:user={userId|anon}`.

### Wrapper Structure (MMKV)

Every MMKV entry is stored as a `CacheEntry<T>`:

```json
{
  "data": T,
  "etag": "\"abc123\"",
  "timestamp": 1708000000000,
  "ttlMs": 600000,
  "version": 1
}
```

Cache state is computed from `timestamp + ttlMs` vs `Date.now()`:
- **fresh**: within TTL → serve directly
- **stale**: past TTL → not served (triggers fresh fetch)
- **miss**: not in MMKV

### 3.1 Home Screen

| Key Pattern | TTL | Storage | Ownership |
|------------|-----|---------|-----------|
| `ks_cache_v1:home:genres:lang={lang}:user={uid}` | 24h | MMKV | Common* |
| `ks_cache_v1:home:bundle:genre={gid}:limit={n}:lang={lang}:user={uid}` | 10 min | MMKV | Mixed** |
| `ks_cache_v1:home:continue-watching:genre={gid}:epLimit={n}:seriesLimit={n}:lang={lang}:user={uid}` | 5 min (2 min during playback) | MMKV | User |
| `ks_cache_v1:home:watch-again:genre={gid}:epLimit={n}:seriesLimit={n}:lang={lang}:user={uid}` | 5 min | MMKV | User |

\* Genres are the same for all users, but key includes `user=` for cache scope consistency.
\** Home bundle contains `is_reserved` (user-specific) on coming_soon shows.

### 3.2 My List

| Key Pattern | TTL | Storage | Ownership |
|------------|-----|---------|-----------|
| `ks_cache_v1:mylist:following:lang={lang}:user={uid}` | 5 min | MMKV | User |
| `ks_cache_v1:mylist:reserved:lang={lang}:user={uid}` | 5 min | MMKV | User |
| `ks_cache_v1:mylist:history:page={n}:lang={lang}:user={uid}` | 3 min | MMKV | User |
| `ks_cache_v1:mylist:coming-soon:lang={lang}:user={uid}` | 30 min | MMKV | User |

### 3.3 Show Detail

| Key Pattern | TTL | Storage | Ownership |
|------------|-----|---------|-----------|
| `ks_cache_v1:show:episodes:showId={id}:lang={lang}:user={uid}` | 30 min | MMKV | User*** |
| `ks_cache_v1:show:trailers:showId={id}:lang={lang}:user={uid}` | 1h | MMKV | Mixed**** |

\*** Contains `locked` field — user-specific.
\**** Contains `is_liked` — user-specific.

### 3.4 Video Playback (Ephemeral — In-Memory Only)

Video caching is handled by the `useVideoCache` hook using `useRef`. Data is stored in component-local refs, not in a global service:

| Ref | Key | Storage | Ownership |
|-----|-----|---------|-----------|
| `cacheRef.streams` | `"{episodeId}_{langCode|default}"` | useRef object | User |
| `cacheRef.metadata` | `episodeId` | useRef object | User |

These caches live for the duration of the `VideoFeedScreen` component mount. Stream URLs have a 30-min TTL from the server, with a 5-min safety buffer (25-min effective use).

---

## 4. Backend Cache Keys — Full Reference

All Redis keys follow the pattern: `{env}:{service}:{entity}:{identifier}:{scope}:{variant}:v{version}`

Where `{env}` = `prod` or `test`, `{version}` = `CACHE_SCHEMA_VERSION` (currently `2`).

### 4.1 API Response Cache (Tier 1)

| Endpoint | Redis Key Format | TTL | Decorator | Ownership |
|----------|-----------------|-----|-----------|-----------|
| Genres list | `{env}:api:endpoint:{view}_lang={lang}_params={hash}:v2` | 24h (`CACHE_TTL_GENRES`) | `@cache_public_api` | Common |
| Home sections | `{env}:api:endpoint:{view}_lang={lang}_params={hash}:v2` | 1h (`CACHE_TTL_API_RESPONSE`) | `@cache_public_api` | Common |
| Episode list | `{env}:api:endpoint:{view}_{show_id}_lang={lang}_user={uid}_params={hash}:v2` | 30 min (`CACHE_TTL_EPISODES`) | `@cache_user_api` | User |
| Trailers | `{env}:api:endpoint:{view}_{show_id}_lang={lang}_params={hash}:v2` | 1h (`CACHE_TTL_TRAILERS`) | `@cache_public_api` | Mixed |
| Reservations | `{env}:api:endpoint:{view}_lang={lang}_user={uid}_params={hash}:v2` | 30 min (`CACHE_TTL_RESERVATIONS`) | `@cache_user_api` | User |

### 4.2 Service Layer Cache (Tier 2)

| Data | Redis Key Format | TTL | Ownership |
|------|-----------------|-----|-----------|
| Show episodes | `{env}:content:show:{show_id}:episodes:{lang}:v2` | 1h | Common (base data) |
| Show metadata | `{env}:content:show:{show_id}:meta:v2` | 1h | Common |
| User coin balance | `{env}:coins:user:{user_id}:balance:v2` | 1h | User |

### 4.3 Cache Invalidation Patterns

| Event | Pattern Deleted | Method |
|-------|----------------|--------|
| Episode created/updated | `{env}:content:show:{show_id}:*` | `invalidate_entity("content", "show", show_id)` |
| Coin transaction | `{env}:coins:user:{user_id}:*` | `invalidate_entity("coins", "user", user_id)` |
| Any entity change | `{env}:{service}:{entity}:{id}:*` | `delete_pattern()` via Redis `SCAN` |

---

## 5. JSON Structures

### 5.1 Genre[]

```jsonc
// Source: GenreSerializer (backend/contents/serializers.py)
// Cache key: homeGenres
[
  {
    "id": 1,
    "name": "Drama",           // Translated via get_translated_field_value()
    "tag_image": "https://..."  // nullable
  }
]
```

### 5.2 PaginatedHomeData

```jsonc
// Source: ShowListSerializer (backend/contents/serializers.py)
// Cache key: homeBundle
{
  "latest_releases": {
    "items": [/* ShowListItem[] */],
    "pagination": {
      "has_next_page": true,
      "total_count": 50,
      "current_page": 1,
      "items_per_page": 10
    }
  },
  "coming_soon": {
    "items": [/* ShowListItem[] */],
    "pagination": { /* ... */ }
  },
  "you_might_like": {
    "items": [/* ShowListItem[] */],
    "pagination": { /* ... */ }
  }
}
```

**ShowListItem** (from `ShowListSerializer`):

```jsonc
{
  "id": 42,
  "title": "காதை",                // Translated
  "description": "A love story...", // Translated
  "thumbnail": "https://...",
  "genre": { "id": 1, "name": "Drama", "tag_image": "..." },
  "is_coming_soon": false,
  "created_at": "2025-01-15T10:00:00Z",
  "tags": "romance,thriller",
  "episode_count": 30,
  "reserved_count": 1200,
  "total_views": 45000,
  "is_reserved": true             // USER-SPECIFIC — only on coming_soon shows
}
```

### 5.3 ContinueWatchingBundle

```jsonc
// Source: continueWatching.ts interfaces
// Cache key: homeContinueWatching
{
  "episodes": [
    {
      "episode_id": 101,
      "show_id": 42,
      "show_title": "காதை",
      "episode_title": "Episode 5",
      "episode_number": 5,
      "thumbnail_url": "https://..."  // optional
    }
  ],
  "series": [
    {
      "show_id": 42,
      "show_title": "காதை",
      "show_thumbnail": "https://...",  // optional
      "next_episode": {
        "episode_id": 106,
        "episode_number": 6,
        "episode_title": "Episode 6"
      }
    }
  ]
}
```

### 5.4 WatchAgainBundle

```jsonc
// Source: continueWatching.ts interfaces
// Cache key: homeWatchAgain
{
  "episodes": [
    {
      "episode_id": 101,
      "show_id": 42,
      "show_title": "காதை",
      "episode_title": "Episode 1",
      "episode_number": 1,
      "thumbnail_url": "https://...",     // optional
      "completed_at": "2025-01-20T15:00:00Z",
      "watch_percentage": 98.5
    }
  ],
  "series": [
    {
      "show_id": 42,
      "show_title": "காதை",
      "show_thumbnail": "https://...",    // optional
      "first_episode": {
        "episode_id": 101,
        "episode_number": 1,
        "episode_title": "Episode 1"
      },
      "total_episodes": 30,
      "completion_status": "completed"
    }
  ]
}
```

### 5.5 EpisodeListSerializer (frontend Episode[])

```jsonc
// Source: EpisodeListSerializer (backend/user_progress/serializers.py)
// Cache key: showEpisodes
[
  {
    "id": 101,
    "name": "Episode 1",           // = episode.title
    "show": {                       // Full ShowSerializer
      "id": 42,
      "title": "காதை",
      "description": "A love story...",
      "thumbnail": "https://...",
      "genre": { "id": 1, "name": "Drama", "tag_image": "..." },
      "is_coming_soon": false,
      "episode_count": 30,
      "reserved_count": 1200,
      "total_views": 45000,
      "tags": "romance,thriller",
      "created_at": "2025-01-15T10:00:00Z"
    },
    "unlock_time": "2025-01-01T00:00:00Z",
    "episode_number": 1,
    "season_number": 1,             // nullable
    "season_title": "Season 1",     // nullable
    "coin_cost": 5,
    "video_duration": 180.0,
    "locked": true,                 // USER-SPECIFIC — computed from unlocks + subscription
    "thumbnail_url": "https://..."  // nullable
  }
]
```

### 5.6 EpisodePlaybackSerializer

```jsonc
// Source: EpisodePlaybackSerializer (backend/user_progress/serializers.py)
// Storage: in-memory useVideoCache ref
{
  "episode_id": 101,
  "show_id": 42,
  "episode_title": "Episode 1",
  "show_title": "காதை",

  // Access control — all USER-SPECIFIC
  "has_access": true,
  "access_reason": "unlocked",
  "is_show_saved": true,

  // Episode metadata
  "description": "A thrilling start...",
  "duration": 180,
  "episode_number": 1,
  "season_number": 1,

  // Multi-language support
  "available_languages": ["ta", "en", "hi"],
  "default_language": "ta",
  "audio_tracks": [
    {
      "language_code": "ta",
      "language_name": "Tamil",
      "track_label": "Tamil",
      "is_default": true,
      "is_ready": true,
      "processing_status": "ready",
      "cloudflare_track_id": "abc123"
    }
  ],
  "processing_status": "ready",

  // User progress — USER-SPECIFIC
  "resume_position": 45.5,
  "watch_percentage": 25.3,

  // Unlock information — USER-SPECIFIC
  "coin_cost": 5,
  "user_balance": 100,
  "can_afford": true,
  "already_unlocked": true,
  "unlock_method": "coins",
  "unlocked_at": "2025-01-10T12:00:00Z",

  // Subscription — USER-SPECIFIC
  "has_subscription": false,
  "subscription_plan": null
}
```

### 5.7 VideoStreamSerializer (stream_data)

```jsonc
// Source: VideoStreamSerializer (backend/user_progress/serializers.py)
// Storage: in-memory useVideoCache ref
// Returned from POST /user_progress/video/stream/
{
  "stream_url": "https://customer-xyz.cloudflarestream.com/signed-token/manifest/video.m3u8",
  "thumbnail_url": "https://...",
  "poster_url": "https://...",
  "expires_at": "2025-01-15T10:30:00Z",   // 30-min TTL from signing
  "duration_seconds": 1800,                 // URL validity duration
  "quality": "auto",
  "language_code": "ta",
  "is_authenticated": true,
  "requires_entitlement": true,
  "ip_restricted": true
}
```

### 5.8 FollowingShow[]

```jsonc
// Source: FollowingShow type (frontend/src/types/myList.ts)
// Cache key: myListFollowing
[
  {
    "id": 1,                        // SavedShow record id
    "show": {
      "id": 42,
      "title": "காதை",
      "description": "A love story...",
      "thumbnail": "https://...",
      "genre": { "name": "Drama" },
      "episode_count": 30
    },
    "created_at": "2025-01-15T10:00:00Z"
  }
]
```

### 5.9 ReservationItem[]

```jsonc
// Source: ReservationItem type (frontend/src/types/myList.ts)
// Cache key: myListReserved
[
  {
    "id": 1,                        // Reservation record id
    "show": {
      "id": 43,
      "title": "Upcoming Show",
      "description": "Coming in February...",
      "thumbnail": "https://...",
      "genre": { "id": 2, "name": "Thriller" },
      "is_coming_soon": true,
      "reserved_count": 500,
      "episode_count": 0
    },
    "created_at": "2025-01-15T10:00:00Z"
  }
]
```

### 5.10 WatchHistoryResponse

```jsonc
// Source: MyListCacheService (frontend/src/services/cache/MyListCacheService.ts)
// Cache key: myListHistory
{
  "results": [
    {
      "id": 1,                      // VideoWatchHistory record id
      "episode": {
        "id": 101,
        "title": "Episode 1",
        "episode_number": 1,
        "show": {
          "id": 42,
          "title": "காதை",
          "thumbnail": "https://...",
          "genre": { "name": "Drama" },
          "episode_count": 30
        }
      },
      "last_position": 45.5,
      "total_duration": 180.0,
      "watch_percentage": 25.3,
      "completed": false,
      "watched_at": "2025-01-15T10:00:00Z"
    }
  ],
  "page": 1,
  "has_next": true
}
```

### 5.11 TrendingShow[] (Coming Soon)

```jsonc
// Source: TrendingShow type (frontend/src/types/myList.ts)
// Cache key: myListComingSoon
[
  {
    "id": 43,
    "title": "Upcoming Show",
    "thumbnail": "https://...",
    "genre": { "id": 2, "name": "Thriller" },
    "is_coming_soon": true,
    "description": "Coming in February...",
    "episode_count": 0,
    "reserved_count": 500
  }
]
```

### 5.12 TrailerListSerializer[]

```jsonc
// Source: TrailerListSerializer (backend/contents/serializers.py)
// Cache key: showTrailers
[
  {
    "id": 1,
    "show": 42,
    "show_title": "காதை",
    "title": "காதை",
    "order": 1,
    "video_duration": 60.0,
    "is_active": true,
    "is_streamable": true,
    "is_liked": false              // USER-SPECIFIC
  }
]
```

---

## 6. Stream URL Lifecycle

```
User taps episode card
        |
        v
  VideoFeedScreen mounts
        |
        +-- useVideoCache hook initializes (empty refs)
        |
        +-- getVideoPlayback(episodeId) → metadata
        |       |
        |       v
        |   cacheRef.metadata[episodeId] = { metadata, cached_at }
        |
        +-- getVideoStream({ episode_id, ... }) → signed URL
                |
                v
            cacheRef.streams["101_default"] = { stream_data, expires_at, cached_at }
                |
                v
        Playback starts with signed URL
                |
                v
        Signed URL valid for 30 minutes
        Effective use window: ~25 minutes (5-min safety margin)
                |
                v
        Late prefetch: new stream URL requested at adaptive threshold
                |
                v
        Language switch → POST /user_progress/video/stream/
                         → new signed URL for different language track
```

---

## 7. Access Control Data Flow

Shows how `locked`, `has_access`, and unlock state flow from backend to frontend cache to UI.

```
Backend (per-request computation)
+-------------------------------------------------------------+
|  EpisodeListSerializer.get_locked(episode)                   |
|    +-- coin_cost == 0 -> False (free)                        |
|    +-- user has active subscription -> False                 |
|    +-- user has UserEpisodeUnlock -> False                   |
|    +-- else -> True (locked)                                 |
|                                                              |
|  EpisodePlaybackSerializer                                   |
|    +-- has_access: bool (can user watch this episode?)       |
|    +-- access_reason: "free" | "subscription" | "unlocked"   |
|    +-- coin_cost: int                                        |
|    +-- user_balance: int                                     |
|    +-- can_afford: bool                                      |
|    +-- already_unlocked: bool                                |
|    +-- resume_position: float                                |
+-------------------------------------------------------------+
                            |
                    HTTP response
                            |
                            v
Frontend Cache
+-------------------------------------------------------------+
|  MMKV (showEpisodes key)                                     |
|    episodes[].locked -> drives lock icon / unlock prompt     |
|                                                              |
|  In-memory (useVideoCache ref)                               |
|    playback.has_access -> gate playback start                |
|    playback.coin_cost + user_balance -> unlock dialog        |
|    playback.resume_position -> seek to resume point          |
+-------------------------------------------------------------+
                            |
                    State update
                            |
                            v
UI Rendering
+-------------------------------------------------------------+
|  Episode card: locked -> lock icon + coin cost badge         |
|  Episode card: !locked -> play button                        |
|  Playback screen: !has_access -> LockedEpisodeOverlay        |
|  Playback screen: has_access -> video player                 |
+-------------------------------------------------------------+
```

### Cache Invalidation on Unlock

When a user unlocks an episode:

1. **Backend**: `UserEpisodeUnlock` record created -> coin balance cache invalidated (`{env}:coins:user:{uid}:*`)
2. **Frontend**: `markEpisodeUnlocked(episodeId)` writes `locked: false` optimistically to both React state and MMKV (`showEpisodes` key) via `ShowCacheService.optimisticMarkUnlocked()`. Uses `setEntry()` (not `setIfNoOptimisticLock`) so the write always succeeds and preserves `cacheUntil` to block stale fetch responses.
3. **Frontend**: `user_balance` context updated -> UI reflects new balance
4. **Optimistic updates**: `HomeCacheService.optimisticUpdateNextEpisode()` updates CW cache immediately, background revalidation follows
5. **Optimistic lock**: `ShowCacheService.fetchEpisodes()` uses `setIfNoOptimisticLock()` — if a fetch response arrives after an optimistic unlock, it's blocked while the existing `cacheUntil` hasn't expired, preventing the stale `locked: true` from overwriting the optimistic `locked: false`.

### Cross-Device Unlock Detection

When an episode is unlocked on another device, the MMKV cache may still have `locked: true`. Detection happens in `VideoFeedScreen`:

1. Active episode's playback metadata is always fetched (no lock guard on the active episode fetch path)
2. If `playbackData[episodeId].has_access === true` but `episode.locked === true`, the mismatch is detected
3. `reconcileUnlock(episodeId)` fires: sets `locked: false` in React state + calls `showCacheService.invalidateEpisodes()` to bust the stale MMKV cache
4. Next episode list fetch hits the network (cache was invalidated) and gets fresh data
5. The unlock modal never flashes because React state is updated before the lock-check effect runs

### Cache Invalidation Summary

| User Action | Frontend Cache Invalidated | Backend Cache Invalidated |
|-------------|---------------------------|--------------------------|
| Unlock episode | `showEpisodes`, balance context | `coins:user:{uid}:*`, episode API cache |
| Follow/unfollow show | `myListFollowing` | API cache for following endpoint |
| Reserve/unreserve show | `myListReserved` + `myListComingSoon` | API cache for reservation endpoint |
| Delete history | `myListHistory` (all pages) | API cache for history endpoint |
| Watch progress update | CW optimistic update (in-place) | CW/WA endpoint data |
| Complete series | WA optimistic insert | WA endpoint data |
| Logout | MMKV `clearAll()` | N/A (server-side persists) |
