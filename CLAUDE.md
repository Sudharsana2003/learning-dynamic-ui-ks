# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Kadhai Shorts is a cross-platform video streaming platform for short-form content with Django REST API backend and React Native Expo frontend. Features multi-language audio support, coin-based episode access, and multi-provider video delivery (Cloudflare Stream + Bunny CDN).

**Stack:**
- Backend: Django 5.2 + Django REST Framework with service layer pattern
- Frontend: React Native 0.81 with Expo 54 and TypeScript
- Video: Multi-provider (Cloudflare Stream primary, Bunny CDN fallback)
- Storage: Azure Blob Storage, PostgreSQL (prod), SQLite (dev)
- Analytics: PostHog (40 events, 27 auto-enriched properties)
- Payments: RevenueCat integration with coin-based economy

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

## Key Gotchas

1. **Django scripts outside manage.py**: Set `DJANGO_SETTINGS_MODULE=core.settings`
2. **Video duration**: Single field shared across all languages
3. **Signed URLs**: 30-min TTL, always `downloadable=False`
4. **Provider status**: Use `episode.primary_provider` property
5. **Language switching**: Generates new signed URL via POST `/user_progress/video/stream/`
6. **Push notifications**: Both FCM and Expo Push API - use Expo for bulk

## Documentation References

- `docs/` - Consolidated documentation directory
- `docs/PERFORMANCE_OPTIMIZATION_GUIDE.md` - Performance best practices
- `docs/TRANSLATION_SYSTEM_README.md` - Multi-language system
- `docs/POSTHOG_IMPLEMENTATION_SUMMARY.md` - Analytics (40 events)
- `backend/DEPLOY_EXPLAINED.md` - Azure deployment
- `backend/admin_dashboard/ACCESS_MANAGEMENT_README.md` - RBAC
- `backend/tests/README.md` - Test organization
- `.github/copilot-instructions.md` - Comprehensive AI coding instructions
