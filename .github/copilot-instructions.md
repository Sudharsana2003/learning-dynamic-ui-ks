# KadhaiShorts - AI Coding Instructions

## Architecture Overview

**KadhaiShorts** is a cross-platform video streaming platform with a Django REST API backend and React Native Expo frontend. Key characteristics:

- **Backend**: Django 5.2 + DRF with modular app architecture
- **Frontend**: React Native Expo with TypeScript
- **Video Delivery**: Cloudflare Stream with signed URLs and multi-language audio tracks
- **Economy**: Coin-based episode unlocking system
- **Deployment**: Azure App Service with automated CI/CD pipelines

## Core Domain Models

```python
# The streaming architecture revolves around these key relationships:
Episode (content) → EpisodeAudioTrack (multi-language) → UserEpisodeUnlock (access) → VideoWatchHistory (analytics)
```

**Critical Models to Understand:**
- `contents/models.py`: `Episode`, `EpisodeAudioTrack`, `EpisodeMetadata` - Content management with Cloudflare integration
- `user_progress/models.py`: `UserEpisodeUnlock`, `VideoWatchHistory` - Access control and analytics
- `coin_management/models.py`: Virtual currency for episode purchases

## Key Architectural Patterns

### 1. Service Layer Pattern
Business logic lives in dedicated service classes, not views:
```python
# Example: coin_management/services.py
class CoinAccountService:
    def deduct_coins(user, amount, reason): # Transaction logic here

# Example: user_progress/services.py  
class EpisodeUnlockService:
    def unlock_episode(user, episode, method): # Unlock business logic
```

### 2. Cloudflare Stream Integration
Video streaming uses signed URLs with JWT tokens (Option 2 - self-signing):
```python
# contents/cloudflare_utils.py
def create_authenticated_stream_url(episode, expires_in=1800, quality='auto')
# Returns time-limited, secure streaming URL with downloadable=False by default
```

**Security**: All tokens have `downloadable=False` by default to prevent video downloads.

### 3. Multi-Language Audio Support
Episodes have multiple audio tracks, switched seamlessly during playback:
```python
# EpisodeAudioTrack model links episodes to language tracks
# Audio switching happens client-side during playback, not via new URLs
```

### 4. Cross-Platform API Design
Single API serves web, iOS, and Android with platform-specific optimizations:
```python
# All API responses include platform compatibility checks
# User-agent logging for cross-platform access tracking
```

## Development Workflows

### Backend Development
```bash
cd backend
pip install -r requirements.txt          # Install dependencies
python manage.py migrate                 # Run migrations
python manage.py runserver              # Start development server
python manage.py test                   # Run test suite
```

### Frontend Development
```bash
cd frontend
npm install                             # Install dependencies
expo start --dev-client                # Start with dev client
expo run:ios                           # iOS simulator
expo run:android                       # Android emulator
```

### Key Management Commands
```bash
# Backend utilities
python manage.py shell                 # Django shell
python manage.py collectstatic         # Static files (production)
python manage.py createsuperuser      # Admin access

# Database operations
python manage.py makemigrations app_name
python manage.py migrate
python manage.py dbshell              # Direct DB access
```

## Critical Configuration Files

- `backend/core/settings.py` - Main Django settings with environment-based configs
- `backend/core/cloudflare_settings.py` - Video streaming security settings
- `frontend/app.config.ts` - Expo configuration with platform-specific settings
- `azure-backend-test-deploy.yml` - CI/CD pipeline for backend deployment

## API Patterns & Security

### Authentication
Uses JWT tokens with custom user model (`user_management.models.CustomUser`):
```python
# All protected endpoints require: Authorization: Bearer <token>
# Token validation in user_management/views.py
```

### Video Streaming Flow
```python
# 1. Check episode access: GET /user_progress/api/unlocks/check-access/{episode_id}/
# 2. Unlock if needed: POST /user_progress/api/unlocks/unlock/
# 3. Get metadata: GET /user_progress/video/metadata/{episode_id}/  
# 4. Request stream: POST /user_progress/video/stream/ (with language_code)
```

### Rate Limiting & Throttling
Custom throttle classes for sensitive operations:
```python
class EpisodeUnlockThrottle(UserRateThrottle):
    scope = "episode_unlock"
    rate = "10/min"
```

## Database & Deployment Notes

- **Development**: SQLite (backend/db.sqlite3)
- **Production**: PostgreSQL on Azure with Redis caching
- **Media Storage**: Azure Blob Storage for static assets
- **Video Storage**: Cloudflare Stream (not local storage)

### Environment Variables
Key variables (check settings.py for full list):
```bash
CLOUDFLARE_ACCOUNT_ID=          # Video streaming
CLOUDFLARE_API_TOKEN= 
AZURE_STORAGE_ACCOUNT_NAME=     # Static files
DATABASE_URL=                   # Production DB
REDIS_URL=                      # Caching
# Push Notifications (supports both FCM and Expo Push API)
FIREBASE_CREDENTIALS=           # FCM setup (legacy)
```

## Testing & Quality

- Backend tests in `backend/tests/` with comprehensive coverage
- Frontend uses Expo development tools and device testing
- Performance monitoring via Sentry integration
- Analytics tracking through Microsoft Clarity
- Push notifications via both FCM and Expo Push API (dual implementation)

### Push Notifications (Dual Implementation)
```python
# Django backend supports both FCM and Expo Push API
# POST /api/notifications/register/      - Register FCM token
# POST /api/notifications/register-expo/ - Register Expo push token
# POST /api/notifications/send-to-all/   - Send to all users (supports both systems)

# Frontend automatically registers both token types (non-blocking)
# utils/notificationUtils.js - Gets both FCM and Expo tokens
# services/notificationsAPI.js - Registers both tokens independently

# Example: Send to all users from Django
from notification.expo_service import ExpoPushService
ExpoPushService.send_to_all_users("New Episode!", "Watch now!")
```

## Common Gotchas

1. **Cloudflare Stream IDs**: Always validate `cloudflare_video_id` exists before generating stream URLs
2. **Language Switching**: Audio tracks are switched client-side during playback, not via new URL requests
3. **Download Security**: Never set `downloadable=True` in token generation - defaults to `False` for security
4. **Coin Transactions**: Must use `CoinAccountService` to ensure transaction consistency
5. **Cross-Platform URLs**: Mobile apps require different URL patterns than web for deep linking
6. **Signed URLs**: Have 30-minute TTL by default - implement refresh logic for long sessions
7. **Push Notifications**: Both FCM and Expo Push API implemented - use Expo for bulk notifications

## File Structure Priorities

When working on features, focus on these key directories:
- `backend/user_progress/` - Core streaming and access logic
- `backend/contents/` - Content management and Cloudflare integration  
- `backend/coin_management/` - Virtual economy
- `frontend/src/api/` - API integration layer
- `frontend/src/components/` - Reusable UI components

## Code Quality Standards

### Comments & Documentation
- **Present-focused**: Describe what code currently does, not historical changes
- **Intent over implementation**: Explain the "why" and business purpose
- **Examples**:
  - ✅ Good: "Authenticates user with email and OTP verification"
  - ❌ Avoid: "Removed password field, now uses OTP"
  - ✅ Good: "Generates signed URLs with 30-minute expiration for secure video streaming"
  - ❌ Avoid: "Updated to use new Cloudflare API endpoint"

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