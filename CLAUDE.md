# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Kadhai Shorts is a cross-platform video streaming platform for short-form content with Django REST API backend and React Native Expo frontend. Features multi-language audio support, coin-based episode access, and multi-provider video delivery (Cloudflare Stream + Bunny CDN).

**Stack:**
- Backend: Django 5.2 + Django REST Framework with service layer pattern
- Frontend: React Native 0.81 with Expo 54 and TypeScript
- Video: Multi-provider (Cloudflare Stream primary, Bunny CDN fallback)
- Cache: MMKV (react-native-mmkv) with in-memory Map fallback for Expo Go
- Storage: Azure Blob Storage, PostgreSQL (prod), SQLite (dev)
- Analytics: PostHog (40 events, 27 auto-enriched properties)
- Payments: RevenueCat integration with coin-based economy + direct IAP content purchases

## Common Commands

### Backend (from `backend/` directory)
```bash
# Setup
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver

# Testing (via Makefile in backend/tests/)
make test              # All tests
make test-unit         # Unit tests only
make test-integration  # Integration tests only
make test-coverage     # With coverage report

# Alternative: Django test runner
python manage.py test tests.unit
python manage.py test tests.integration.api

# Single test file
python manage.py test tests.unit.contents.test_models
```

### Frontend (from `frontend/` directory)
```bash
npm install
npm run dev      # Development with cache clear
npm run android  # Run on Android
npm run ios      # Run on iOS
```

### Virtual Environment
The `.venv` lives at **project root**, Django commands run from `backend/`:
```bash
# From project root
source .venv/bin/activate
cd backend
python manage.py runserver
```

## Architecture

### Backend Structure
```
backend/
├── contents/           # Shows, episodes, multi-language videos (django-modeltranslation)
├── user_progress/      # Video access, streaming URLs, watch history
├── coin_management/    # Virtual currency and transactions
├── payment_integration/# RevenueCat webhooks, coin packages
├── user_management/    # Authentication, user profiles
├── admin_dashboard/    # Django templates CMS with RBAC (13 roles)
├── notification/       # FCM + Expo Push API
├── wrappers/           # OTP and auth decorators
└── core/               # Settings, Cloudflare config
```

### Frontend Structure
```
frontend/src/
├── api/        # API client and endpoint modules
├── screens/    # Feature screens
├── components/ # Reusable UI components
├── hooks/      # Custom hooks (navigation, analytics, caching)
├── services/   # Business logic (PostHog, notifications)
├── contexts/   # React contexts (auth, balance, preferences)
└── utils/      # Helper functions
```

## Critical Patterns

### 1. Service Layer Pattern
Business logic in services, not views:
```python
# user_progress/services.py - handles episode unlocking
# coin_management/services.py - handles coin transactions
# Always use CoinAccountService for coin operations
```

### 2. Multi-Language Video System
Videos stored using **django-modeltranslation fields** on Episode model:
```python
# Access language-specific videos
video_id = episode.get_language_video_id('ta', 'cloudflare')
episode.set_language_video_id('ta', 'abc123', 'cloudflare')

# NOT a separate model - translation fields auto-generate:
# cloudflare_video_id_en, cloudflare_video_id_ta, bunny_video_id_en, etc.
```

### 3. CloudflareResponse Pattern
All Cloudflare operations return standardized response:
```python
response = client.get_video_details(video_id)
if response.success:
    video_data = response.data  # Guaranteed if success=True
else:
    error_msg = response.error  # Guaranteed if success=False
# Never check both data and error - use success boolean
```

### 4. Video Streaming Flow (2-API Pattern)
```python
# 1. GET /user_progress/video/playback/{episode_id}/ - metadata + access check
# 2. POST /user_progress/video/stream/ - signed URL with 30-min TTL
```

### 5. Admin Dashboard RBAC
```python
# Permission decorators in admin_dashboard/permissions.py
@requires_content_admin     # Full CRUD
@requires_content_manager   # Create + Read + Update
@requires_any_cms_role      # Any CMS user
```

### 6. PostHog Analytics
All tracking functions are async - use await:
```typescript
await trackEvent('event_name', { prop: 'value' });
// In useEffect, use async IIFE
useEffect(() => { (async () => { await trackScreenView('Screen'); })(); }, []);
```

### 7. Quality Selection (Client-Side)
Quality changes happen on frontend without API call:
- Cloudflare: `?clientBandwidthHint=<Mbps>` query parameter
- Bunny: Filename pattern (`playlist.m3u8` ↔ `play_720p.mp4`)

### 8. Frontend Caching Infrastructure
Multi-layer caching system with ETag validation and TTL-based freshness:

**Core Components:**
- `CacheStore` - Two-tier storage (in-memory + AsyncStorage)
- `HomeCacheService` / `MyListCacheService` - Domain-specific cache services
- `cacheKeys` - Scoped key generation (language + userId)
- `useCacheScope`, `useCacheRefreshEvents`, `useStreamCache` - React hooks

**Key Features:**
- **ETag validation**: HTTP 304 Not Modified support for bandwidth savings
- **TTL-based freshness**: Configurable expiration (5min-24h depending on data type)
- **Stale-while-revalidate**: Returns cached data while fetching fresh data
- **Request de-duplication**: In-flight request tracking prevents redundant fetches
- **Foreground refresh**: Auto-refresh when screen gains focus or app returns to foreground
- **Stream URL caching**: Manages signed URLs with 30-min TTL and auto-refresh

**Cache Services Usage:**
```typescript
// Get cache scope (language + user)
const scope = useCacheScope();

// Fetch with caching
const result = await homeCacheService.fetchGenres(scope, forceRefresh);
const bundle = await homeCacheService.fetchBundle(scope, genreId);

// Check staleness
const isStale = await homeCacheService.isGenresStale(scope);

// Invalidate after mutations
await myListCacheService.invalidateFollowing(scope);  // After bookmark
await myListCacheService.invalidateReserved(scope);   // After reservation
```

**TTL Configuration:**
```typescript
HOME_CACHE_TTLS = {
  genres: 24h,           // Genres are fairly static
  homeBundle: 10min,     // Content updates frequently
  continueWatching: 5min // Progress changes often
}

MYLIST_CACHE_TTLS = {
  following: 5min,       // User-driven changes
  reserved: 5min,
  history: 3min,         // Frequently updated
  comingSoon: 30min      // Less frequently changed
}
```

**Foreground Refresh:**
```typescript
useCacheRefreshEvents({
  isFocused,
  isStale: () => homeCacheService.isBundleStale(scope, genreId),
  onRefresh: (reason) => fetchData(true), // 'focus' or 'foreground'
});
```

**Stream URL Caching:**
```typescript
const { getValidStreamData, cacheStream } = useStreamCache();

// Auto-refresh if expired (5-min buffer before 30-min TTL)
const streamData = await getValidStreamData(episodeId);

// Automatic cleanup every 60s removes expired entries
```

### 8. Cache Layer (MMKV)
Frontend cache uses MMKV via `CacheStore` for persistent TTL-based caching:
```typescript
// Cache architecture: services/cache/
// MMKVStorage.ts  → MMKV instance (id: 'ks-cache'), Map fallback for Expo Go
// CacheStore.ts   → TTL, ETag, custom LRU eviction, setIfNoOptimisticLock
// HomeCacheService.ts → home screen data orchestration
// MyListCacheService.ts → my list data orchestration
// ShowCacheService.ts → episode list caching with optimistic lock

// Reading/writing cache entries
const entry = await cacheStore.getEntry<T>(key);    // sync MMKV read under async API
await cacheStore.setEntry(key, { data, timestamp, ttlMs, etag });
await cacheStore.setIfNoOptimisticLock(key, entry);  // blocks if optimistic write active
cacheStore.evictIfNeeded();  // LRU eviction when >50MB
```
**Key rules:**
- MMKV fallback MUST be functional (not no-op) — no-op causes infinite fetch loops
- Stream cache keys MUST include language: `` `${episodeId}_${languageCode || 'default'}` ``
- `useVideoCache` uses adaptive prefetch: 65% (<3min), 80% (<10min), 90% (10+min)
- `EpisodesModalEnhanced` uses module-level `Map` cache for show episodes (survives unmount)
- `useEpisodeData` uses `ShowCacheService` for MMKV-backed episode list caching
- Episode unlock uses optimistic lock: `markEpisodeUnlocked` writes `locked: false` to MMKV via `setEntry`, fetch responses blocked by `setIfNoOptimisticLock` until `cacheUntil` expires
- Cross-device unlock detection: when playback API returns `has_access: true` for a `locked: true` episode, `reconcileUnlock` busts the stale MMKV cache and fixes React state

### 10. Video Feed Prefetch & Pre-Warm Strategy
The vertical video feed uses a 2-stage prefetch to minimize loading delay:
```typescript
// Stage 1 — Aggressive prefetch (2s after current video starts):
//   VideoScreen.tsx useEffect triggers:
//   - prefetchNextEpisodes(id, eps, 2, 0)  → metadata for next 2 episodes
//   - prefetchStreamForNextEpisode(id, eps) → stream URL for N+1 (cached in useVideoCache)

// Stage 2 — Player pre-warm (N+1 only):
//   VideoFeedItem computes: isNextVideo = index === activeIndex + 1
//   VideoScreen polls getCachedStream() → setStreamData → player.replaceAsync(url)
//   When user scrolls: source already loaded → skip replaceAsync → near-instant play

// Safety net — Late prefetch (90% progress or <2min remaining):
//   Fires if aggressive prefetch missed (e.g., user scrolled in <2s)
```
**Key rules:**
- Pre-warm ONLY the single N+1 video (`isNextVideo` prop) — never all non-active videos
- Calling `replaceAsync` on multiple non-active players causes OOM on Android (200MB heap limit)
- Pre-warmed players must NOT call `play()` — only load source (manifest + decoder config)
- Use `preLoadedUrlRef` to skip duplicate `replaceAsync` when video becomes active
- `estimatedLoadTime={1200}` on VideoLoadingScreen (tuned for cached scenario)

### 9. Show Episodes API
Two endpoints serve episode data — use the right one:
```typescript
// Flat list for video feed player (useEpisodeData hook)
getEpisodesForShow(showId)  // GET /user_progress/show/{id}/episodes/

// Seasons + show metadata for episodes modal (EpisodesModalEnhanced)
getShowEpisodes(showId)     // GET /user_progress/video/episodes/{id}/
```

### 11. Coin Purchase Flow (Webhook + Client Verify)
See **[docs/payment-flow.md](docs/payment-flow.md)** for the full payment architecture.

Summary: Frontend purchases directly via RevenueCat SDK (no pre-order). Two paths credit coins — client verify (`POST /payments/orders/verify/`) and webhook (`POST /payments/webhooks/revenuecat/`) — both call `PaymentService.find_or_create_and_complete_purchase()`. Whichever runs first credits coins; second is an idempotent no-op. Protected by `@transaction.atomic` + `select_for_update()`.

Key files:
- `backend/payment_integration/services.py` — `PaymentService` (shared logic)
- `backend/payment_integration/views.py` — `VerifyPurchaseView`, `RevenueCatWebhookView`
- `frontend/src/services/PurchaseService.ts` — Purchase orchestration
- `frontend/src/api/payment.ts` — `verifyPurchase()` API function

### 12. IAP Content Purchase (Episode/Series Unlock)
**Separate from the coin economy.** Direct real-money IAP via RevenueCat for per-episode or full-series unlock.

**Three mutually exclusive monetization modes (only one enabled at a time):**
- **Coin economy** (`enable_coin_system`): locks episodes where `coin_cost > 0`, unlocks via coin spend
- **IAP content purchase** (`enable_show_level_unlock`): locks episodes at global position > 5, unlocks via ₹2/episode or ₹15/series IAP
- **Subscription/Membership** (`enable_membership`): premium access via subscription plan

**Packages (seeded via migration):**
```
episode_unlock_2  — ₹2 per episode (platform_store_id: episode_unlock_2)
series_unlock_15  — ₹15 full series (platform_store_id: series_unlock_15)
```

**"First 5 free" rule:**
- Uses **global episode position** across all seasons (ordered by season_number, episode_number)
- NOT per-season `episode_number` — e.g., S1 has 3 eps + S2 has 10 eps → eps 1-5 globally are free, ep 6+ locked
- Computed in `EpisodeListSerializer._get_global_episode_index()` (request-level cached)

**Access control flow (IAP path):**
```
Episode global position <= 5 → FREE (no lock)
Episode global position > 5 →
  ├─ ContentPurchaseOrder exists (series or episode)? → UNLOCKED
  ├─ UserEpisodeUnlock record exists (method=promotion)? → UNLOCKED
  └─ Otherwise → LOCKED (show EpisodeUnlockSheet)
```

**Frontend flow:**
```
VideoScreen detects locked episode
  → isTicketMode? (showLevelUnlockEnabled && !coinSystemEnabled && !membershipEnabled)
  → YES: show EpisodeUnlockSheet (₹2 episode / ₹15 series)
  → User taps plan → ContentPurchaseService.purchaseContent()
    → RevenueCat SDK purchase → verifyContentPurchase() backend call
    → Backend creates ContentPurchaseOrder + UserEpisodeUnlock records
    → Frontend marks episodes unlocked in state + refreshes playback
```

**Key rules:**
- Only ONE monetization flag should be enabled at a time (coin OR IAP OR subscription)
- `coin_cost` is ONLY for coin economy — IAP episodes can have `coin_cost=0` and still be locked
- `is_valid_unlock()` invalidates `method=free` unlock records on IAP-locked episodes (global pos > 5)
- Stream view auto-unlock only fires when `access_reason == "Free episode"` (truly free under all systems)
- Idempotent: both client verify and webhook call `ContentPurchaseService.find_or_create_and_complete_purchase()`

**Key files:**
- `backend/payment_integration/models.py` — `ContentPurchasePackage`, `ContentPurchaseOrder`
- `backend/payment_integration/services.py` — `ContentPurchaseService`
- `backend/payment_integration/views.py` — `ContentPurchaseVerifyView`, `ContentPurchasePackagesView`
- `backend/user_progress/serializers.py` — `get_locked()` dual-system logic
- `backend/user_progress/services.py` — `check_episode_access()` IAP path
- `backend/user_progress/models.py` — `is_valid_unlock()` IAP-aware validation
- `frontend/src/services/ContentPurchaseService.ts` — RevenueCat IAP flow
- `frontend/src/components/video/EpisodeUnlockSheet.tsx` — Purchase UI
- `frontend/src/api/payment.ts` — `verifyContentPurchase()`, `getContentPurchasePackages()`

## Key Gotchas

1. **Django scripts outside manage.py**: Set `DJANGO_SETTINGS_MODULE=core.settings`
2. **Video duration**: Single field shared across all languages
3. **Signed URLs**: 30-min TTL, always `downloadable=False`
4. **Provider status**: Use `episode.primary_provider` property
5. **Language switching**: Generates new signed URL via POST `/user_progress/video/stream/`
6. **Push notifications**: Both FCM and Expo Push API - use Expo for bulk
7. **MMKV in Expo Go**: NitroModules unavailable — falls back to in-memory Map (no persistence, but functional)
8. **Stream cache keys**: Must include language code or switching languages serves wrong cached URL
9. **Module-level caches**: Use `Map` outside component for data that must survive unmount/remount cycles (e.g., `showEpisodesCache` in EpisodesModalEnhanced)
10. **Android OOM with multiple players**: Never call `replaceAsync` on more than 1 non-active player — each HLS player allocates native decoder memory. With `windowSize=5`, pre-warm only N+1 via `isNextVideo` prop
11. **Video pre-warm flow**: `isNextVideo` computed in VideoFeedItem → VideoScreen polls cache → `replaceAsync` on N+1 player → `preLoadedUrlRef` tracks loaded URL → skip duplicate on activation
12. **IAP vs Coin locking are independent**: `coin_cost` is coin economy ONLY. IAP uses global episode position > 5. An episode with `coin_cost=0` can still be IAP-locked. Never use `coin_cost` to determine IAP lock state
13. **Free unlock records + IAP**: `UserEpisodeUnlock(method=free)` is invalid on IAP-locked episodes (global pos > 5). Stream view only auto-creates free records when `access_reason == "Free episode"`

## Cache Architecture (Frontend)

```
frontend/src/services/cache/
├── MMKVStorage.ts        # MMKV adapter (ks-cache instance) + in-memory Map fallback
├── CacheStore.ts         # Core: TTL, ETag, LRU eviction, sync reads via MMKV
├── cacheKeys.ts          # Centralized key builders (scoped by language + user)
├── cachePolicies.ts      # TTL configs, foreground refresh policies
├── HomeCacheService.ts   # Home screen: genres, sections, continue watching, watch again
├── MyListCacheService.ts # My list: bookmarks, reserved shows
├── ShowCacheService.ts   # Episode list: MMKV cache, optimistic unlock, cross-device reconciliation
├── etag.ts               # ETag header helpers for conditional requests
└── index.ts              # Public exports

frontend/src/hooks/
├── useVideoCache.ts      # Stream + metadata caching with language-aware keys
└── useEpisodeData.ts     # Episode list via ShowCacheService, optimistic + reconcile unlock
```

## Design System — Buttons & Gradients

### Brand Gradient (source of truth)
```
linear-gradient(135deg, #F16623, #E71F2C, #991C4A)
```
- Direction: **135deg** (top-left → bottom-right)
- Stops: 0% `#F16623` → 30% `#E71F2C` → 100% `#991C4A`
- In RN LinearGradient: `start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}`
- Theme tokens: `colors.brand.gradientStart`, `colors.brand.gradientMid`, `colors.brand.gradientEnd`

### Button Shape (Squircle — no pills ever)
- Standard (≤ 46px height) → **10px radius**
- Large CTA (≥ 52px height) → **12px radius**
- `borderRadius: 9999px` or `25` is always wrong on buttons

### Button Types
| Type | Background | Text Color | Token |
|------|-----------|------------|-------|
| Primary | Brand gradient | `#FFFFFF` | `colors.button.primaryText` |
| Gold/Premium | `linear-gradient(90deg, #F9D684, #FBF1BF)` | `#673B21` | `colors.premium.text` |
| Stroke | Transparent + 1px border | `#CF2E4E` | `colors.button.strokeText` / `colors.button.strokeBorder` |
| Disabled | `#5C5C5C` | `#FFFFFF` | `colors.button.disabledBackground` / `colors.button.disabledText` |

### Text on Dark Backgrounds (Accessibility)
- ≥ 16px → `colors.brand.primary` (`#CF2E4E`)
- ≤ 14px → `colors.brand.primaryLight` (`#FF6B81`) — needed for WCAG AA on `#0F0F0F`

### Code Review Checklist
- Radius not 10px / 12px on buttons → **reject**
- `borderRadius: 9999px` or `25` → **reject**
- Wrong gradient direction (not 135deg for brand) → **reject**
- Solid `#CF2E4E` used as button background → **reject** (use gradient)
- Small red text (≤14px) using `colors.brand.primary` on dark bg → **reject** (use `colors.brand.primaryLight`)

## Feature Documentation

- [Bookmark (Follow / My List) Feature](docs/BOOKMARK_FEATURE.md) – Flow documentation for the bookmark/follow feature including user flows, API reference, error handling, and key files
- [Payment Flow](docs/payment-flow.md) – Coin purchase architecture (RevenueCat webhook + client verify)
- IAP Content Purchase – See section 12 in Critical Patterns above. Episode/series unlock via direct IAP, independent from coin system
