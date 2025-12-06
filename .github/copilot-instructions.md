# Kadhai Shorts - AI Coding Instructions

> **Note to AI Agents**: When making architectural changes, introducing new patterns, or updating critical workflows, update this document to reflect the **current state** (what exists and why), not what changed. Git tracks history; this file explains the present.

## Architecture Overview

**Kadhai Shorts** is a cross-platform video streaming platform with Django REST API backend and React Native Expo frontend.

**Stack:**
- **Backend**: Django 5.2 + DRF with service layer pattern
- **Frontend**: React Native Expo with TypeScript  
- **Video**: Multi-provider architecture (Cloudflare Stream + Bunny CDN) with provider-specific status tracking
- **Streaming**: JWT-signed URLs (Option 2: self-signing) with 30-minute TTL
- **Storage**: Azure Blob Storage (static), SQLite (dev), PostgreSQL (prod)
- **Deployment**: Azure App Service + CI/CD via Azure Pipelines
- **Economy**: Coin-based episode purchases with RevenueCat integration
- **Analytics**: PostHog (40 events, 27 auto-enriched properties, 5 OTT intelligence helpers)
- **Audit**: Django Easy Audit (login, CRUD, request tracking)

## Core Domain Models

The streaming architecture centers on this relationship chain:
```python
Episode → EpisodeAudioTrack (multi-lang) → UserEpisodeUnlock (access) → VideoWatchHistory (analytics)
```

**Key Models:**
- `contents/models.py`: `Episode`, `EpisodeAudioTrack`, `EpisodeMetadata` - Multi-provider content management with provider-specific status tracking
- `user_progress/models.py`: `UserEpisodeUnlock`, `VideoWatchHistory` - Access control + analytics  
- `coin_management/models.py`: `CoinAccount`, `CoinTransaction` - Virtual currency system
- `admin_dashboard/models.py`: `CMSRole`, `UserCMSRole` - RBAC for dashboard (13 roles, 4 modules)

## Critical Architectural Patterns

### 1. Service Layer (Business Logic Isolation)
Business logic lives in service classes, **not views**. Views orchestrate, services implement.

```python
# ✅ Correct: user_progress/services.py
class EpisodeUnlockService:
    @staticmethod
    def unlock_episode(user, episode, unlock_method="coins"):
        # Validation, coin deduction, unlock creation in transaction
        
# ✅ Correct: coin_management/services.py  
class CoinAccountService:
    def deduct_coins(user, amount, reason):
        # Atomic transaction with audit trail
```

**When to use services:**
- Multi-model transactions (episode unlock + coin deduction)
- Complex validation logic
- Operations called from multiple views
- Business rules that might change independently of API contracts

### 2. Multi-Provider Video Architecture (Cloudflare + Bunny CDN)

**Primary Architecture**: Multi-provider support with provider-specific status tracking and unified metadata API.

**Cloudflare Stream Integration** (Legacy + Active):
Uses **Option 2** (self-signing) - tokens generated locally without API calls for performance.

```python
# contents/cloudflare_utils.py
class CloudflareStreamClient:
    def create_direct_upload(self, **kwargs) -> CloudflareResponse
    def upload_from_url(self, video_url) -> CloudflareResponse
    
# contents/stream_key_manager.py
def create_signed_token(video_id, expires_in=1800, downloadable=False)
```

**Bunny CDN Integration** (Active):
```python
# contents/bunny_stream_utils.py  
class BunnyStreamClient:
    def get_video_details(self, video_id) -> CloudflareResponse
    def create_tus_upload(self, **kwargs) -> CloudflareResponse
```

**Provider-Specific Status Architecture**:
```python
# Episode model fields (contents/models.py)
cloudflare_processing_status = CharField()  # Cloudflare-specific status
bunny_processing_status = CharField()       # Bunny CDN-specific status
processing_status = CharField()             # Unified status field for compatibility
video_provider = CharField()                # Primary provider selection

# Properties for unified access
@property
def primary_provider(self):
    """Get the primary video provider based on available videos"""
    
@property 
def current_processing_status(self):
    """Get processing status for the primary provider"""
```

**Unified Playback API**: `user_progress/views.py` - `EpisodePlaybackView` provides complete player initialization data:
```python
# Single endpoint returns: access control + metadata + audio tracks + resume position
# GET /user_progress/video/playback/{episode_id}/
# Response includes all fields needed except the signed stream URL (separate request)

def _get_audio_tracks_for_provider(self, episode, provider):
    """Get audio tracks from translation fields for specific provider"""
    # Auto-detects provider and returns unified structure
    # Includes audio tracks from database for all languages
```

**Video Upload Methods:**
- **Cloudflare Direct Upload**: Browser → Cloudflare (files <200MB), requires `generate_upload_url()`  
- **Cloudflare URL Import**: Cloudflare downloads from public URL (any size) - Dropbox, direct links, etc.
- **Bunny TUS Upload**: Resumable uploads via TUS protocol for large files
- **Secure Upload Pattern**: Azure Blob → URL import prevents API token exposure in browser

**Security Defaults:**
- All tokens have `downloadable=False` to prevent downloads
- Default TTL: 1800s (30 min) - refresh for long sessions
- `require_signed_urls=True` on all video uploads
- Never use `downloadable=True` without explicit security review

### 3. Admin Dashboard (Django Templates CMS with RBAC)

Built with Django templates (not DRF), accessed at `/dashboard/`. Uses hierarchical role-based access control.

**Permission Decorators (13 roles across 4 modules):**
```python
# admin_dashboard/permissions.py
@requires_content_admin     # Full CRUD on content
@requires_content_manager   # Create + Read + Update
@requires_content_reader    # Read-only

# Module-specific: user, content, coin, revenue
@requires_user_admin, @requires_coin_manager, @requires_revenue_reader

# Convenience
@requires_any_cms_role      # Any CMS user
@requires_admin_role        # Any admin-level role
```

**Creating CMS users:**
```bash
python manage.py createsuperuser  # Gets super_admin by default
python manage.py init_cms_roles   # Idempotent, always safe to run
```

### 4. Standardized Error Handling (CloudflareResponse Pattern)

All Cloudflare operations return `CloudflareResponse` objects for consistency:

```python
# core/cloudflare_settings.py
class CloudflareResponse:
    def __init__(self, success: bool, data: Dict = None, error: str = None)

# Usage pattern everywhere
response = client.get_video_details(video_id)
if response.success:
    video_data = response.data  # Guaranteed to exist
else:
    logger.error(f"Failed: {response.error}")  # Guaranteed to exist
```

**Never check both `data` and `error`** - use `success` boolean and access the guaranteed field.

### 5. PostHog Analytics (Comprehensive User Intelligence)

PostHog is integrated across frontend (React Native) and backend (Django) for behavioral analytics, device profiling, and OTT intelligence. **All tracking functions are async** and must be awaited.

**Architecture:**
- **Frontend**: PostHog React Native SDK with auto-enrichment (27 properties per event)
- **Backend**: PostHog Python SDK 3.7.4 for server-side events
- **Data Layer**: `frontend/src/utils/deviceInfo.ts` - Device/network intelligence
- **Service**: `frontend/src/services/posthog.ts` - Auto-enrichment and event tracking

**Event Categories (40 total events):**
```typescript
// Lifecycle: app_opened, app_backgrounded, app_foregrounded, user_logged_in, user_logged_out
// Content: episode_detail_viewed, episode_list_viewed, search_performed
// Streaming: video_playback_started, video_paused, video_resumed, video_completed, video_quality_changed, video_language_changed, video_seek, video_error, network_quality_changed
// Monetization: episode_purchase_initiated, episode_purchase_completed, episode_purchase_failed, coin_package_viewed, coin_purchase_initiated, coin_purchase_completed, coin_purchase_failed
// Engagement: episode_bookmarked, episode_unbookmarked, share_initiated, deep_link_opened
// Settings: notification_preference_changed, cache_cleared
// Errors: error_occurred, network_error
```

**Automatic Context Enrichment (27 properties):**

Every event automatically includes device (21) + network (6) properties with `$` prefix:

```typescript
// Device Properties (21):
$device_make, $device_model, $device_year, $device_total_memory,
$os_name, $os_version, $os_build_id,
$screen_width, $screen_height, $screen_ppi, $screen_density_bucket, $screen_scale, $screen_font_scale,
$app_version, $app_build_number, $app_bundle_id,
$device_id, $device_type, $is_device,
$notifications_enabled, $user_locale, $user_timezone

// Network Properties (6):
$network_type, $network_quality, $network_effective_type, 
$network_downlink, $network_cellular_generation, $network_is_expensive
```

**OTT Intelligence Helpers (5 functions):**

Located in `frontend/src/utils/deviceInfo.ts`:

```typescript
// 1. Video Quality Recommendation
const quality = await getRecommendedVideoQuality();
// Returns: '360p' | '480p' | '720p' | '1080p' | '4k'
// Based on: Device PPI, memory, network quality, connection type

// 2. Accessibility Detection
const hasA11y = await hasAccessibilityFeaturesEnabled();
// Returns: boolean (true if font_scale > 1.3)
// Use for: Larger UI elements, default captions

// 3. Data Usage Profiling
const profile = await getDataUsageProfile();
// Returns: 'unlimited' | 'moderate' | 'limited'
// Use for: Auto-download settings, quality limits

// 4. Device Performance Score
const score = await getDevicePerformanceScore();
// Returns: 0-100 (composite: age 30pts, memory 20pts, PPI 10pts, resolution 10pts)
// Use for: UI complexity, animation enablement

// 5. Expensive Data Region Detection
const isExpensive = await isDataExpensiveRegion();
// Returns: boolean (true for India, Philippines, Nigeria, Pakistan, Indonesia, etc.)
// Use for: Data warnings, WiFi-only recommendations
```

**Integration Patterns for New Features:**

**Pattern 1: Screen Tracking (Required for all screens)**
```typescript
import { trackScreenView } from '@/services/posthog';

export default function NewFeatureScreen() {
  useEffect(() => {
    (async () => {
      await trackScreenView('New Feature Screen');
    })();
  }, []);
  
  return <View>...</View>;
}
```

**Pattern 2: User Action Tracking (Buttons, interactions)**
```typescript
import { trackEvent } from '@/services/posthog';

const handleFeatureAction = async () => {
  try {
    await performAction();
    await trackEvent('feature_action_completed', {
      feature_name: 'new_feature',
      action_type: 'button_click',
      success: true
    });
  } catch (error) {
    await trackEvent('feature_action_failed', {
      feature_name: 'new_feature',
      error_message: error.message
    });
  }
};
```

**Pattern 3: Video Quality Optimization (Video features)**
```typescript
import { getRecommendedVideoQuality, getDataUsageProfile } from '@/utils/deviceInfo';

useEffect(() => {
  (async () => {
    const recommendedQuality = await getRecommendedVideoQuality();
    const dataProfile = await getDataUsageProfile();
    
    // Auto-select quality
    setVideoQuality(recommendedQuality);
    
    // Show data warning for cellular users
    if (dataProfile === 'limited') {
      showDataWarning('Consider using WiFi for better experience');
    }
    
    await trackEvent('video_quality_auto_selected', {
      recommended_quality: recommendedQuality,
      data_profile: dataProfile
    });
  })();
}, []);
```

**Pattern 4: Accessibility-Aware UI (New UI components)**
```typescript
import { hasAccessibilityFeaturesEnabled } from '@/utils/deviceInfo';

useEffect(() => {
  (async () => {
    const needsA11y = await hasAccessibilityFeaturesEnabled();
    
    if (needsA11y) {
      // Enable larger touch targets
      setTouchTargetSize(48);
      // Enable captions by default
      setDefaultCaptions(true);
      
      await trackEvent('accessibility_mode_enabled', {
        feature: 'new_feature',
        touch_target_size: 48
      });
    }
  })();
}, []);
```

**Pattern 5: Performance-Based Features (Heavy UI/animations)**
```typescript
import { getDevicePerformanceScore } from '@/utils/deviceInfo';

useEffect(() => {
  (async () => {
    const performanceScore = await getDevicePerformanceScore();
    
    // Disable animations for low-end devices
    if (performanceScore < 40) {
      setAnimationsEnabled(false);
      setReducedMotion(true);
    }
    
    await trackEvent('performance_mode_adjusted', {
      performance_score: performanceScore,
      animations_enabled: performanceScore >= 40
    });
  })();
}, []);
```

**Pattern 6: Backend Event Tracking (Server-side events)**
```python
# Backend event tracking (Django views/services)
import posthog
from django.conf import settings

# In views or services
posthog.capture(
    distinct_id=str(user.id),
    event='server_action_performed',
    properties={
        'action_type': 'episode_unlock',
        'episode_id': episode.id,
        'unlock_method': 'coins',
        'coins_spent': episode.coin_price
    }
)
```

**Critical Rules for New Features:**

1. **Always use async/await** - All PostHog functions are async:
   ```typescript
   // ✅ Correct
   await trackEvent('event_name', { prop: 'value' });
   
   // ❌ Wrong - will not track
   trackEvent('event_name', { prop: 'value' });
   ```

2. **Use async IIFE in useEffect** - useEffect can't be async directly:
   ```typescript
   // ✅ Correct
   useEffect(() => {
     (async () => {
       await trackEvent('screen_viewed');
     })();
   }, []);
   
   // ❌ Wrong - useEffect can't be async
   useEffect(async () => {
     await trackEvent('screen_viewed');
   }, []);
   ```

3. **Use .catch() for sync contexts** - When you can't await:
   ```typescript
   // ✅ Correct - in intervals, renders, etc.
   trackEvent('periodic_check').catch(console.error);
   
   // ❌ Wrong - can't await in setInterval
   setInterval(async () => {
     await trackEvent('periodic_check');
   }, 1000);
   ```

4. **Track both success and failure** - Always track outcomes:
   ```typescript
   try {
     await performAction();
     await trackEvent('action_success', { action: 'name' });
   } catch (error) {
     await trackEvent('action_failed', { action: 'name', error: error.message });
   }
   ```

5. **Leverage automatic enrichment** - Don't manually add device/network properties:
   ```typescript
   // ✅ Correct - auto-enriched with 27 properties
   await trackEvent('custom_event', {
     custom_prop: 'value'
   });
   
   // ❌ Wrong - redundant, already auto-added
   await trackEvent('custom_event', {
     custom_prop: 'value',
     device_model: deviceInfo.device_model // Don't do this
   });
   ```

6. **Use OTT helpers for optimization** - Don't reimplement logic:
   ```typescript
   // ✅ Correct - use helper
   const quality = await getRecommendedVideoQuality();
   
   // ❌ Wrong - reimplementing logic
   const quality = deviceInfo.screen_width > 1080 ? '1080p' : '720p';
   ```

**When to Track Events:**

- **Screen Views**: Every screen component (useEffect on mount)
- **User Actions**: Button clicks, form submissions, gestures
- **State Changes**: Quality changes, language switches, playback state
- **Transactions**: Purchases, unlocks, coin operations (success + failure)
- **Errors**: All error boundaries, network failures, API errors
- **Performance**: Video buffering, load times, API latency
- **Engagement**: Bookmarks, shares, searches, deep links

**Performance Considerations:**
### Frontend Quality Selection (Client-Side Adaptation)

Quality changes are now fully handled on the frontend without a backend round-trip. The backend issues a provider-agnostic signed stream URL with a 30‑minute TTL. The React Native player modifies the URL in-place to apply quality preferences.

**Cloudflare Implementation:**
- Base URL format: `https://videodelivery.net/<signed_token>/manifest/video.m3u8`
- Quality selection via query parameter: `?clientBandwidthHint=<Mbps>`
- "auto" quality removes any existing `clientBandwidthHint` param (lets adaptive bitrate algorithm choose)
- Non-auto qualities append `clientBandwidthHint=<bandwidth>` in Mbps (e.g. `1.8` for 720p)
- Utility: `applyCloudflareQuality(baseUrl, quality)` in `qualityBandwidthUtils.ts`

**Bunny CDN Implementation:**
- Base URL format: `https://<pull_zone>/<token_params>/<video_guid>/playlist.m3u8` or `/play_<quality>.mp4`
- Quality selection via filename pattern replacement
- "auto" quality → `playlist.m3u8` (HLS adaptive streaming)
- Specific qualities → `play_720p.mp4`, `play_1080p.mp4`, etc.
- Token parameters remain unchanged (preserves signature)
- Utility: `applyQualityToBunnyUrl(baseUrl, quality)` in `qualityBandwidthUtils.ts`

**Shared Implementation:**
- Token refresh logic: if remaining TTL < 5 minutes, fetch fresh signed URL first
- Helper: `shouldRefreshBeforeQualityChange(expires_at)` decides refresh need
- Provider detection: `stream_data.provider === 'cloudflare' | 'bunny'`
- Both approaches preserve signed token security (no signature recalculation needed)

Benefits:
- Eliminates latency from quality changes (instant UI feedback, no spinner)
- Reduces backend load and request volume for high-frequency quality adjustments
- Preserves security (Cloudflare: query params; Bunny: filename only)
- Simplifies retry logic—failures revert to previous quality locally

Analytics:
- Event `video_quality_changed` is tracked with previous and new quality plus bandwidth hint
- Failure cases track `error_message` for diagnostics

Edge Cases:
- Expired/expiring tokens (<5 min remaining) are refreshed before modifying URL
- Duplicate parameters are automatically cleaned (Cloudflare)
- If the base stream URL is missing, quality change gracefully aborts and reverts state
- Bunny filename patterns: `/playlist.m3u8` ↔ `/play_720p.mp4` (idempotent)

Use this pattern for any future quality-related features (e.g. adaptive recommendations, data‑saving modes) instead of adding new backend endpoints.

- **Device info cached**: 0.1ms overhead after first call
- **Network info fresh**: 50-200ms per event (can disable with `includeNetworkInfo: false`)
- **Batch events**: PostHog automatically batches, no manual batching needed
- **Low-end devices**: Use `getDevicePerformanceScore()` to conditionally track less

**Documentation Reference:**
- Complete event list: `POSTHOG_IMPLEMENTATION_SUMMARY.md` (800 lines)
- Dashboard creation: `POSTHOG_DASHBOARD_SETUP_GUIDE.md` (594 lines)
- Device utilities: `frontend/src/utils/deviceInfo.ts` (490 lines)
- PostHog service: `frontend/src/services/posthog.ts` (330 lines)

## Development Workflows

### Python Environment Setup
**Virtual environment (`.venv`) lives at project root, Django commands run from `backend/` directory.**

```bash
# From project root - create and activate .venv
python3.12 -m venv .venv
source .venv/bin/activate  # Always activate before any Python work

# Navigate to backend for Django commands
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### Running Django Scripts Outside manage.py
When running standalone Python scripts that use Django:

```bash
# From project root with .venv activated
cd backend
DJANGO_SETTINGS_MODULE=core.settings python script.py

# Or set in script:
import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
import django
django.setup()
```

### Testing
Tests organized in `backend/tests/` with 3-tier structure:

```bash
backend/tests/
├── unit/          # Isolated component tests (models, services, utils)
├── integration/   # API endpoints, Cloudflare integration, security
└── functional/    # End-to-end workflows (streaming, server health)

# Run tests (from backend/ with .venv activated)
python manage.py test tests.unit.contents
python manage.py test tests.integration.api
python manage.py test  # All tests
```

**Testing conventions:**
- Use Django's `TestCase` for database tests (transaction rollback)
- Mock Cloudflare API calls in unit tests
- Integration tests hit real APIs (requires env vars)
- See `backend/tests/README.md` for test status matrix

### Frontend Development
```bash
cd frontend
npm install
expo start --dev-client  # Development build
expo run:ios            # iOS simulator
expo run:android        # Android emulator
```

## Critical Configuration & Environment

### Key Files
- `backend/core/settings.py` - Main Django settings (imports `cloudflare_settings.py`)
- `backend/core/cloudflare_settings.py` - Video security config + `CloudflareResponse` class
- `backend/core/auto_settings.py` - Environment-based settings (dev/staging/prod)
- `frontend/app.config.ts` - Expo config with Google Services paths
- `backend/deploy.sh` - Production deployment script (optimized Gunicorn)

### Environment Variables (Backend .env)
```bash
# Django
DJANGO_SECRET_KEY=...
DEBUG=True
DJANGO_ENVIRONMENT=development  # or production

# Cloudflare Stream
CLOUDFLARE_ACCOUNT_ID=...
CLOUDFLARE_API_TOKEN=...

# Azure Storage
AZURE_STORAGE_ACCOUNT_NAME=...
AZURE_STORAGE_ACCOUNT_KEY=...

# Database (production)
DATABASE_URL=postgresql://...
REDIS_URL=redis://...

# Push Notifications
FIREBASE_CREDENTIALS=...  # JSON credentials for FCM
```

### Deployment (Azure App Service)

**CI/CD Pipeline**: `azure-backend-test-deploy.yml`
- Trigger: Push to `test` branch
- Archive `backend/` directory only
- Deploy with `startUpCommand: ./deploy.sh`

**Production Script** (`backend/deploy.sh`):
```bash
# Key optimizations (see DEPLOY_EXPLAINED.md for rationale):
--workers=$(expr 2 \* "$CPU_CORES" + 1)  # Auto-scales to hardware
--worker-tmp-dir=/dev/shm                # RAM-based temp (100x faster)
--threads=2                              # I/O concurrency for external APIs
--timeout=600                            # 10min for video processing
--max-requests=1000                      # Prevent memory leaks
--preload                                # Load once, fork many (saves 350MB RAM)
```

**Why these matter:**
- `--preload`: 5 workers × 150MB = 750MB → 1 load + 5 forks = 400MB (saves 350MB)
- `--worker-tmp-dir=/dev/shm`: 100x faster than disk I/O for uploads
- `--threads=2`: Handle another request while waiting for Cloudflare/Azure API calls

## API Patterns & Security

### Continue Watching & Video Feed Navigation
**Continue Watching displays series cards** with resume progress, showing the next unwatched episode for each series. When clicking a card:
- Navigation passes both `showId` and `episodeId` (the specific episode to resume)
- VideoFeedScreen loads all episodes for the show
- Initial scroll position set to the resume episode (not always index 0)
- Other sections (Latest Release, You Might Like) start from first episode (index 0)

**Critical Implementation:**
```typescript
// useVideoFeedNavigation handles initial index calculation
// - Sets activeIndex IMMEDIATELY when episodes load (not in useEffect delay)
// - Returns isInitializing flag to prevent loading wrong episode
// - Only marks video as active after correct index is determined

// VideoFeedScreen skips metadata fetch during initialization
if (isInitializing && selectedEpisodeId) return; // Prevents loading episode at index 0

// VideoScreen only shows loading when active
const isLoading = isActive && !isInitialLoadComplete && (...conditions);
```

**Auto-refresh behavior:**
- Continue Watching API refreshes every 60 seconds **only when HomeScreen is focused**
- Uses `useIsFocused()` hook to prevent calls when user navigates away
- Reduces unnecessary API calls

### Video Streaming Flow (2-API Pattern)
```python
# Industry-standard pattern: 2 API calls for video playback
# 
# 1. Get playback data: GET /user_progress/video/playback/{episode_id}/
#    Returns: Access control + metadata + audio tracks + resume position
#    Response includes:
#    - has_access, access_reason, coin_cost, user_balance (access control)
#    - audio_tracks, available_languages, default_language (multi-language support)
#    - resume_position, watch_percentage (user progress)
#    - episode_title, show_title, description, episode_number, duration (metadata)
#    - stream_data with thumbnails (no stream_url yet)
#
# 2. Request stream: POST /user_progress/video/stream/
#    Body: {"episode_id": 123, "language_code": "hi"}
#    Returns: Signed URL with 30-minute expiration
#
```

### Authentication Pattern
JWT tokens with custom user model (`user_management.models.CustomUser`):

```python
# All protected endpoints require:
Authorization: Bearer <access_token>

# Token validation in user_management/views.py
# Refresh tokens handled via /user/token/refresh/
```

### Frontend API Client Pattern
Centralized API client with auth injection:

```typescript
// frontend/src/api/apiClient.ts
const apiClient = {
  get: (url) => fetch(`${BASE_URL}${url}`, {
    headers: { Authorization: `Bearer ${token}` }
  }),
  // ...
}

// Usage in API modules:
// frontend/src/api/video.ts
export const getVideoMetadata = (episodeId) => 
  apiClient.get(`/user_progress/video/metadata/${episodeId}/`);
```

### Error Handling (Cloudflare Operations)
**Always use CloudflareResponse pattern** - never check both `data` and `error`:

```python
response = client.create_direct_upload()
if response.success:
    upload_url = response.data['uploadURL']  # data is guaranteed
    video_id = response.data['uid']
else:
    return JsonResponse({'error': response.error}, status=400)  # error is guaranteed
```

### Rate Limiting
Custom throttle classes for sensitive operations:

```python
# user_progress/views.py
class EpisodeUnlockThrottle(UserRateThrottle):
    scope = "episode_unlock"
    rate = "10/min"  # Prevents abuse of coin system
```

## Common Gotchas & Production Notes

1. **Virtual Environment**: Always activate `.venv` from project root before running any Python commands
2. **Django Settings Module**: When running Python scripts directly, set `DJANGO_SETTINGS_MODULE=core.settings`
3. **Working Directory**: Django's `manage.py` must be run from `backend/` directory
4. **Provider-Specific Status**: Use `episode.current_processing_status` or `episode.primary_provider` properties for provider-agnostic status access
5. **Cloudflare Stream IDs**: Always validate `cloudflare_video_id` exists before generating stream URLs
6. **Bunny CDN Integration**: Multi-audio tracks are configured in dashboard, not exposed via API metadata
7. **Language Switching**: Audio tracks are switched client-side during playback, not via new URL requests
8. **Download Security**: Never set `downloadable=True` in token generation - defaults to `False` for security
9. **Coin Transactions**: Must use `CoinAccountService` to ensure transaction consistency
10. **Cross-Platform URLs**: Mobile apps require different URL patterns than web for deep linking
11. **Signed URLs**: Have 30-minute TTL by default - implement refresh logic for long sessions
12. **Push Notifications**: Both FCM and Expo Push API implemented - use Expo for bulk notifications
13. **Upload Methods**: Dashboard UI exposes direct upload (<200MB) and URL import (any size). For future large file support, use Azure Blob → Cloudflare pattern like audio files.
14. **URL Import Sources**: Use Dropbox with `?dl=1` parameter or direct server URLs for reliable video imports. Google Drive URLs have compatibility issues.
15. **Metadata API**: Frontend uses provider-agnostic `EpisodeMetadataView` - includes database fallback for audio tracks when provider API lacks multi-audio support

### Database & Storage
- **Development**: SQLite (`backend/db.sqlite3`)
- **Production**: PostgreSQL on Azure + Redis caching
- **Static Files**: Azure Blob Storage
- **Video Storage**: Cloudflare Stream (never stored locally)

### Push Notifications (Dual Implementation)
```python
# Backend supports both FCM and Expo Push API
# POST /api/notifications/register/      - Register FCM token
# POST /api/notifications/register-expo/ - Register Expo push token

# Send to all users from Django:
from notification.expo_service import ExpoPushService
ExpoPushService.send_to_all_users("New Episode!", "Watch now!")
```

### 6. Video Feed Navigation & Scroll Restriction

**Architecture**: Vertical video feed with FlatList pagination, enforcing single-episode navigation and locked episode restrictions.

**Component Hierarchy**:
```
VideoFeedScreen (FlatList container)
  ↓
VideoFeedItem (single episode wrapper)
  ↓
VideoScreen (video player + controls)
```

**Navigation Pattern**:
```typescript
// frontend/src/hooks/useVideoFeedNavigation.ts
// Manages FlatList state, episode selection, and scroll restrictions
export const useVideoFeedNavigation = (episodes, selectedEpisodeId) => {
  // Returns: activeIndex, flatListRef, handleSelectEpisode, scroll handlers
  // Composes useScrollRestriction hook for scroll behavior enforcement
}

// frontend/src/hooks/useScrollRestriction.ts
// Reusable hook for enforcing scroll boundaries
export const useScrollRestriction = (items, activeIndex, flatListRef, shouldRestrict, itemHeight) => {
  // Returns: onScroll, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd
}
```

**Critical Scroll Behaviors**:

1. **Single-Episode Swiping (Universal)**:
   - Users can only swipe to adjacent episode (±1) regardless of swipe force
   - Prevents multi-episode jumps from momentum or aggressive swiping
   - Calculates target index in real-time: `targetIndex = Math.round(scrollY / itemHeight)`
   - If `indexDelta > 1`, immediately clamps to adjacent episode with no animation
   - Medium haptic feedback on multi-swipe attempt

2. **Locked Episode Restriction**:
   - Blocks forward scrolling completely if `episode.locked === true`
   - Allows backward scrolling to previously unlocked episodes
   - Triggers at 30% scroll threshold (`itemHeight * 0.3`)
   - Snaps back to current position with warning haptic feedback
   - User sees slight scroll preview but cannot complete swipe

3. **FlatList Configuration**:
```typescript
<FlatList
  pagingEnabled={!hasOpenModal}
  scrollEnabled={!hasOpenModal && displayEpisodes.length > 1}
  decelerationRate="fast"
  disableIntervalMomentum={true}  // Critical: prevents momentum multi-swipe
  scrollEventThrottle={16}         // 60fps scroll monitoring
  onScroll={onScroll}              // Real-time boundary enforcement
  onScrollBeginDrag={onScrollBeginDrag}
  onScrollEndDrag={onScrollEndDrag}
  onMomentumScrollEnd={onMomentumScrollEnd}  // Catches force-swipes
/>
```

4. **Scroll Event Flow**:
   - `onScrollBeginDrag`: Captures initial position, resets feedback flags
   - `onScroll` (every 16ms): Monitors scroll delta, enforces boundaries in real-time
   - `onScrollEndDrag`: Final position check after user releases
   - `onMomentumScrollEnd`: Catches any momentum-based jumps, corrects to adjacent episode

**When to Modify**:
- **New scroll restrictions**: Update `shouldRestrict` callback in `useVideoFeedNavigation`
- **Different scroll behavior**: Adjust thresholds in `useScrollRestriction` (currently 30% for locked, indexDelta > 1 for multi-swipe)
- **Other list-based screens**: Reuse `useScrollRestriction` hook with custom `shouldRestrict` logic
- **Analytics**: Add tracking to scroll restriction events (currently has haptic feedback only)

**Type Requirements**:
```typescript
// Episodes must include locked status
type Episode = {
  id: number;
  locked?: boolean;
  // ... other fields
}
```

## File Structure Priorities

When working on features, focus on these key directories:
- `backend/user_progress/` - Core streaming and access logic
- `backend/contents/` - Content management and multi-provider video integration  
- `backend/coin_management/` - Virtual economy
- `backend/admin_dashboard/` - Django templates-based CMS with role-based access
- `frontend/src/api/` - API integration layer
- `frontend/src/components/` - Reusable UI components
- `frontend/src/hooks/` - Custom React hooks (navigation, analytics, caching)

## Additional Documentation

For specialized topics, refer to these documentation files:
- `README.md` - Project overview and quick start guide
- `PERFORMANCE_OPTIMIZATION_GUIDE.md` - Performance best practices and optimization strategies
- `TRANSLATION_SYSTEM_README.md` - Multi-language content management
- `FCM_Implementation_Guide.md` - Firebase Cloud Messaging setup and usage
- `backend/DEPLOY_EXPLAINED.md` - Detailed deployment process and Azure configuration
- `backend/admin_dashboard/ACCESS_MANAGEMENT_README.md` - Role-based access control system
- `backend/tests/README.md` - Testing strategy and test organization
- `Agent/architecture.md` - System architecture diagrams and explanations

## Code Quality Standards

### Maintaining This Documentation
When working with Copilot, update `.github/copilot-instructions.md` if you:
- Add new architectural patterns or services
- Change critical API endpoints or workflows
- Update environment variables or configuration
- Modify deployment processes or CI/CD pipelines
- Introduce new development dependencies or tools
- Change database schemas or models significantly

**Remember**: Document what exists now and why it's designed that way. Don't write "Added X" or "Changed Y to Z"—explain the current purpose and architecture. Git tracks the history; this file explains the present.

### Comments & Documentation Philosophy
**Document the present, not the past.** All comments, docstrings, and documentation (including .md files) should describe the current state and behavior of the code.

- **Present-focused**: Describe what code currently does, not what changed
- **Intent over implementation**: Explain the "why" and business purpose
- **No diff language**: Git tracks changes; comments explain current functionality
- **Examples**:
  - ✅ Good: "Authenticates user with email and OTP verification"
  - ❌ Avoid: "Removed password field, now uses OTP"
  - ✅ Good: "Generates signed URLs with 30-minute expiration for secure video streaming"
  - ❌ Avoid: "Updated to use new Cloudflare API endpoint"
  - ✅ Good: "Supports both FCM and Expo Push API for cross-platform notifications"
  - ❌ Avoid: "Added Expo Push API support alongside existing FCM implementation"

### Function Documentation
```python
def create_authenticated_stream_url(episode, expires_in=1800):
    """
    Creates secure streaming URL for episode with time-limited JWT token.
    
    Generates self-signed JWT tokens for Cloudflare Stream access control.
    All tokens have downloadable=False to prevent video downloads.
    
    Args:
        episode: Episode model instance with cloudflare_video_id
        expires_in: Token validity duration in seconds (default: 30 min)
        
    Returns:
        Signed streaming URL string or None if episode not streamable
    """
```