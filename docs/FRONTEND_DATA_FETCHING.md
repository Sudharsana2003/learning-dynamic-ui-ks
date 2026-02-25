# Kadhai Shorts - Frontend Data Fetching Documentation

This document describes the data flow between the frontend and backend, covering what data is fetched, when, how long it's cached, and how often it's refreshed.

## Overview

The app uses intelligent caching with:
- **MMKV persistence** — ~30x faster than AsyncStorage, synchronous reads, LRU eviction at 50MB
- **30-min TTL** for stream URLs (with 5-min safety buffer)
- **Hybrid prefetching** — metadata early prefetch, stream URL late prefetch
- **Automatic refresh** on app foreground and screen focus (event-driven, no polling)

---

## User Journey Data Flow

### 1. App Open & Splash Screen

| Phase | API Call | Purpose |
|-------|----------|---------|
| AUTH | `GET /user/validate_token/` | Verify stored tokens are valid |
| AUTH | Token refresh (automatic) | If access token expired |
| SERVICES | RevenueCat, Sentry, Clarity init | Analytics setup |

**Timing**: 2-8 seconds (min 2s for branding, max 8s safety)

---

### 2. Login Flow

| Step | API Call | Data |
|------|----------|------|
| Enter phone | `POST /user/send_otp/` | Sends OTP, returns verificationId |
| Verify OTP | `POST /user/verify_otp/` | Returns access_token, refresh_token, user_id |

**Cache**: Tokens stored in SecureStore (encrypted)

---

### 3. Home Page (Initial Load)

| API Call | Data Fetched | Cache |
|----------|--------------|-------|
| `GET /languages/translations/` | Available languages | Session (in-memory) |
| `GET /user/profile/` | Name, image, language prefs | Session (in-memory) |
| `GET /contents/genres/` | Genre list for tabs | MMKV (24h TTL) |
| `GET /user_progress/home/` | Latest releases, coming soon, you might like | MMKV (10 min TTL) |
| `GET /user_progress/continue-watching/episodes/` | Continue watching episodes | MMKV (5 min TTL) |
| `GET /user_progress/continue-watching/series/` | Continue watching series | MMKV (5 min TTL) |
| `GET /user_progress/watch-again/episodes/` | Watch again episodes | MMKV (5 min TTL) |
| `GET /user_progress/watch-again/series/` | Watch again series | MMKV (5 min TTL) |
| `GET /payments/dashboard/` | Coin balance | 5-min cache, 24h fallback |

**Total**: ~8 API calls

**Refresh**: Event-driven via `useCacheRefreshEvents` (focus + foreground). No polling.

---

### 4. Browse for a Series (Tap Show)

**On EpisodeEntryScreen mount**:

| API Call | Data Fetched | Cache |
|----------|--------------|-------|
| `GET /user_progress/show/{showId}/episodes/` | Episode list with lock status, coin costs | MMKV (30 min TTL via `ShowCacheService`, respects `X-Cache-Until`) |
| `GET /user_progress/show/{showId}/trailers/` | Trailer list for show | MMKV (1h TTL via `ShowCacheService`) |

Episode list uses `ShowCacheService.fetchEpisodes()` with optimistic lock protection (see Cache Keys doc for details).

---

### 5. Watch Episode 1

**On tap**:

| API Call | Data | Cache |
|----------|------|-------|
| `GET /user_progress/video/playback/{episodeId}/` | Metadata: audio tracks, languages, resume position, has_access | In-memory (useVideoCache ref) |
| `POST /user_progress/video/stream/` | Signed stream URL (30-min TTL) | In-memory (25-min effective, 5-min buffer) |

**If episode locked**:

| API Call | Purpose |
|----------|---------|
| `POST /coins/account/user_spend_coins/` | Unlock episode, deduct coins |

After unlock, `markEpisodeUnlocked()` writes `locked: false` optimistically to React state and MMKV — no full episode list re-fetch needed. If an episode was unlocked on another device, the playback metadata fetch detects the mismatch (`has_access: true` vs `locked: true`) and `reconcileUnlock()` busts the stale cache.

**During playback (periodic)**:

| API Call | Frequency |
|----------|-----------|
| `POST /user_progress/watch-progress/update/` | Every N seconds (position tracking) |

---

### 6. Prefetch Strategy for Next Episodes

**Early Prefetch** (5 seconds after playback starts):
- Fetches **metadata only** for next 2-3 episodes
- Purpose: Know audio tracks, language availability early

**Late Prefetch** (adaptive threshold based on duration):
- Short episodes (<3 min): 65% progress
- Medium episodes (<10 min): 80% progress
- Long episodes: 90% progress
- Fetches **stream URL** for next episode only
- Purpose: URL ready for seamless "Next Episode"

```
Episode 1: Watch → [5s] Prefetch E2-E3 metadata
                 → [90%] Prefetch E2 stream URL
Episode 2: Uses cached stream URL (no fetch!)
           → [5s] Prefetch E3-E4 metadata
           → [90%] Prefetch E3 stream URL
...repeats...
```

**Result**: Episodes 2-10 use cached stream URLs = near-instant playback

---

### 7. Watch 10 Episodes Consecutively

| Episode | Metadata Call | Stream Call | Progress Updates |
|---------|--------------|-------------|------------------|
| Ep 1 | Fetch | Fetch | Periodic |
| Ep 2 | Cached (from prefetch) | Cached (from prefetch) | Periodic |
| Ep 3-10 | Cached | Cached | Periodic |

**Stream URL refresh**: Only if cached URL expired (>25 min since fetch)

---

### 8. Switch to Another Series

Same flow as "Browse for a Series" + "Watch Episode 1"
- Previous series cache cleared on screen unmount
- Fresh data for new series

---

### 9. Explore Page (Trailer Feed)

**On mount**:

| API Call | Data |
|----------|------|
| `GET /user_progress/home/?page=1&limit=100` | All trailers in one batch |

**On scroll**: No additional API calls (all loaded upfront)

**On trailer play**:

| API Call | Data |
|----------|------|
| `GET /user_progress/video/trailer/playback/{trailerId}/` | Trailer metadata |
| `POST /user_progress/video/trailer/stream/` | Signed trailer URL |

**On like**:

| API Call | Data |
|----------|------|
| `POST /contents/trailers/{trailerId}/like/` | Optimistic UI update |

---

### 10. Search & Scroll

| Action | API Call |
|--------|----------|
| Type search | `GET /user_progress/search/?q=query&page=1&limit=20` (debounced) |
| Scroll to bottom | `GET /user_progress/search/?q=query&page=2&limit=20` |
| Continue scrolling | `GET /user_progress/search/?q=query&page=N&limit=20` |

**Cache**: None - fresh results on each search

---

### 11. My Lists Screen

**Tab-based lazy loading**:

| Tab | API Call | Trigger |
|-----|----------|---------|
| Following | `GET /user_progress/following/shows/` | On tab focus |
| History | `GET /user_progress/video/history/?page=1` | On tab focus |
| Reserved | `GET /user_progress/reserve/` | On tab focus |
| Coming Soon | `GET /user_progress/home/?section=coming_soon` | Always loaded |

---

### 12. Like/Follow Actions

| Action | API Call | UI Update |
|--------|----------|-----------|
| Follow show | `POST /user_progress/following/actions/add/` | Optimistic (instant) |
| Unfollow show | `DELETE /user_progress/following/actions/remove/{showId}/` | Optimistic |
| Reserve show | `POST /user_progress/reserve/` | Optimistic |
| Delete history | `DELETE /user_progress/video/history/` | Optimistic |

---

### 13. Close App

**What's preserved** (MMKV + AsyncStorage):
- All MMKV cache entries (genres, home sections, CW, WA, MyList, episodes, trailers)
- Coin balance (24h fallback in AsyncStorage)
- Audio/UI language preferences (AsyncStorage)
- Auth tokens (SecureStore)

**What's lost** (in-memory):
- useVideoCache caches (stream URLs, metadata via useRef)
- In-flight request Maps
- Show metadata cache (HomeCacheService)

---

### 14. Reopen App

| Phase | What Happens |
|-------|-----------|
| Splash | Token validation, token refresh if needed |
| Home | MMKV cache serves instantly if within TTL. Fresh fetch if expired. |
| Balance | Load from AsyncStorage, check if stale (>5 min) |
| Background | If app was backgrounded, `BackgroundCacheRefresh` may have already warmed the cache |

**Key benefit**: Home screen renders instantly from persisted MMKV cache when within TTL. No loading spinner for cached data.

---

## Caching Summary

| Data Type | Cache Duration | Storage | Refresh Trigger |
|-----------|---------------|---------|-----------------|
| **Access Token** | Until expired | SecureStore | Auto-refresh on 401 |
| **Coin Balance** | 5 min (24h fallback) | Context + AsyncStorage | Manual, on spend, app open |
| **Genres** | 24 hours | MMKV | Focus, foreground, background fetch |
| **Home Sections** | 10 min | MMKV | Focus, foreground, pull-to-refresh |
| **Continue Watching** | 5 min (2 min during playback) | MMKV | Focus, foreground, optimistic updates |
| **Watch Again** | 5 min | MMKV | Focus, foreground, optimistic updates |
| **MyList (Following/Reserved)** | 5 min | MMKV | Focus, foreground, invalidation on actions |
| **Watch History** | 3 min | MMKV | Focus, foreground |
| **Show Episodes** | 30 min | MMKV | On navigate to show |
| **Show Trailers** | 1 hour | MMKV | On navigate to show |
| **Stream URLs** | 25 min effective | In-memory (useVideoCache ref) | Late prefetch, on play |
| **Episode Metadata** | In-memory ref | In-memory (useVideoCache ref) | Early prefetch, on play |
| **User Profile** | Session | Context | On login only |
| **Language Prefs** | Permanent | AsyncStorage | Manual change |
| **Search Results** | None | Component state | Fresh each search |

---

## API Call Count Estimate (Full Journey)

| Phase | Approx. Calls |
|-------|---------------|
| App startup + login | 2-4 |
| Home page load | 8 |
| Browse series | 1-2 (cached on revisit) |
| Watch 10 episodes | 2 (first ep) + ~4 (prefetch) + 10 (progress updates) |
| Another series | 4 |
| Explore + scroll | 1-3 |
| Search + results | 2-5 |
| My lists | 4 |
| Like/follow actions | 2-3 |
| **Total session** | **~30-45 API calls** |

---

## Key Performance Optimizations

1. **MMKV persistence**: ~30x faster than AsyncStorage, survives app close, LRU eviction at 50MB
2. **Two-tier video prefetch**: Early metadata prefetch (5s), late stream URL prefetch (adaptive threshold)
3. **Request deduplication**: All cache services dedupe concurrent fetches via in-flight Maps
4. **Optimistic updates**: CW/WA cache updated in-place on episode transitions
5. **Background cache refresh**: expo-background-fetch warms home data while app is backgrounded
6. **ETag conditional requests**: 304 responses save bandwidth, `touch()` refreshes TTL
7. **Adaptive prefetch thresholds**: Short-form content prefetches earlier (65% vs 90%)
8. **Stream URL buffer**: 5-min safety margin prevents expired URLs

---

## API Endpoints Reference

### Authentication
- `POST /user/send_otp/` - Send OTP to phone
- `POST /user/verify_otp/` - Verify OTP, get tokens
- `POST /user/token/refresh/` - Refresh access token
- `GET /user/validate_token/` - Validate current token

### User Profile
- `GET /user/profile/` - Get user profile
- `PATCH /user/profile/update/` - Update profile (name, image)
- `PATCH /user/update_theme/` - Update theme preference
- `POST /user/update_language/` - Update language preference
- `DELETE /user/delete_account/` - Delete account

### Content & Browse
- `GET /contents/genres/` - Get genre list
- `GET /user_progress/home/` - Get home feed sections
- `GET /user_progress/show/{showId}/episodes/` - Get episodes for show
- `GET /user_progress/show/{showId}/trailers/` - Get trailers for show
- `GET /user_progress/search/` - Search content

### Video Playback
- `GET /user_progress/video/playback/{episodeId}/` - Get episode metadata
- `POST /user_progress/video/stream/` - Get signed stream URL
- `POST /user_progress/video/switch-language/` - Switch audio language
- `POST /user_progress/watch-progress/update/` - Update watch progress
- `GET /user_progress/video/trailer/playback/{trailerId}/` - Get trailer metadata
- `POST /user_progress/video/trailer/stream/` - Get trailer stream URL

### Continue Watching
- `GET /user_progress/continue-watching/episodes/` - Continue watching episodes
- `GET /user_progress/continue-watching/series/` - Continue watching series
- `GET /user_progress/watch-again/episodes/` - Watch again episodes
- `GET /user_progress/watch-again/series/` - Watch again series
- `GET /user_progress/show/{showId}/next-episode/` - Get next episode

### My Lists
- `GET /user_progress/following/shows/` - Get followed shows
- `POST /user_progress/following/actions/add/` - Follow show
- `DELETE /user_progress/following/actions/remove/{showId}/` - Unfollow show
- `GET /user_progress/reserve/` - Get reserved shows
- `POST /user_progress/reserve/` - Reserve show
- `DELETE /user_progress/reserve/` - Unreserve shows
- `GET /user_progress/video/history/` - Get watch history
- `DELETE /user_progress/video/history/` - Delete history items

### Coins & Payments
- `GET /coins/account/balance/` - Get coin balance
- `POST /coins/account/user_spend_coins/` - Spend coins to unlock
- `GET /payments/dashboard/` - Get payment dashboard (balance + orders)
- `GET /payments/packages/` - Get coin packages
- `POST /payments/orders/create/` - Create purchase order
- `GET /payments/orders/{orderId}/status/` - Check order status

### Languages
- `GET /languages/` - Get available languages
- `GET /languages/translations/` - Get translation languages

### Analytics
- `POST /analytics/video/quality-choice/` - Track quality selection
- `POST /contents/trailers/{trailerId}/like/` - Like/unlike trailer

---

## Improvement Ideas

> Tracked in `docs/OPTIMIZATION_PLAN.md`. Key opportunities:

| # | Idea | Impact | Effort |
|---|------|--------|--------|
| 1 | **N+1 query fixes** (CW, WA, reservations) | High | Low |
| 2 | **Stale-While-Revalidate** on Home + MyList | High | Medium |
| 3 | **Combined CW/WA endpoints** (4→2 calls) | Medium | Medium |
| 4 | **Home bundle endpoint** (8→1 call) | High | Medium |
| 5 | **Merge playback+stream** (2→1 call) | Medium | Medium |
| 6 | **Public/User cache split** (V3) | High | High |
| 7 | **Lazy-load Explore trailers** | High | Medium |
| 8 | **Search result LRU cache** | Medium | Low |
