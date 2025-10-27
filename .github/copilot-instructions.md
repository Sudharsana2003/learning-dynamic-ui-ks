# Kadhai Shorts - AI Coding Instructions

> **Note to AI Agents & Developers**: When making architectural changes, introducing new patterns, or updating critical workflows, please update this document to keep it current and useful for future development. Describe the **current state** (what exists and why), not what changed—that's what Git is for.

## Architecture Overview

**Kadhai Shorts** is a cross-platform video streaming platform with a Django REST API backend and React Native Expo frontend. Key characteristics:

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
- `admin_dashboard/models.py`: `CMSRole`, `UserCMSRole` - Role-based access control for admin dashboard

## Admin Dashboard (Django Templates CMS)

The platform includes a comprehensive admin dashboard built with Django templates for content management:

**Access**: `http://localhost:8000/dashboard/`

### Key Features
- **Content Management**: Shows, episodes, multi-language audio tracks
- **Video Upload**: Direct Cloudflare Stream integration with drag-and-drop
- **Role-Based Access Control**: 13 specialized roles across 4 modules (User, Content, Revenue, Coin)
- **Real-time Monitoring**: Live video processing status updates
- **Revenue Analytics**: Purchase tracking and revenue reporting
- **User Management**: User roles and permissions

### Important Files
- `admin_dashboard/views.py` - Django view functions for dashboard pages
- `admin_dashboard/templates/admin_dashboard/` - HTML templates using Django template language
- `admin_dashboard/models.py` - CMS roles and permissions models
- `admin_dashboard/permissions.py` - Permission decorators and RBAC logic
- `admin_dashboard/README.md` - Complete dashboard documentation

### Permission Decorators
Views are protected with role-based decorators:
```python
# Role-specific decorators (hierarchical)
@requires_content_reader   # Read access
@requires_content_manager  # Create + Read
@requires_content_admin    # Full CRUD

# Module-specific: user, content, coin, revenue
@requires_user_reader, @requires_coin_manager, @requires_revenue_admin

# Convenience decorators
@requires_any_cms_role     # Any CMS user
@requires_admin_role       # Any admin-level role
@requires_manager_role     # Any manager or admin
```

### Creating CMS Users
```bash
# Create superuser with CMS access
python manage.py createsuperuser

# Initialize CMS roles
python manage.py init_cms_roles
```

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

**Video Upload Methods**:
- **Direct Upload**: For files <200MB, uses Cloudflare's direct upload API via browser
- **URL Import**: For any file size, Cloudflare downloads from publicly accessible URLs (Dropbox, direct links, etc.)

**Why TUS Protocol Was Removed**:
TUS (resumable upload protocol) requires exposing the Cloudflare API token in browser requests, which grants full account access. This is a security risk. Browser-based TUS was removed in favor of the Azure Blob → Cloudflare URL import pattern.

**Future Large File Upload Pattern** (not yet implemented):
- Upload large video files to Azure Blob Storage (same pattern as audio files today)
- Use URL import to pull from Azure Blob to Cloudflare Stream
- Provides reliable large file handling without API token exposure
- Azure handles the chunked upload from browser, Cloudflare downloads from Azure

```python
# Dashboard UI exposes two methods:
# 1. Direct upload for small files
episode.generate_upload_url()  # Returns uploadURL for <200MB files

# 2. URL import for cloud files
CloudflareStreamClient().upload_from_url(video_url)  # Any size, Cloudflare downloads

# Future: Azure Blob → Cloudflare pattern (similar to audio uploads)
# 1. Upload video to Azure Blob Storage (browser → Azure, no API token needed)
# 2. Get public/SAS URL from Azure Blob
# 3. Call CloudflareStreamClient().upload_from_url(azure_blob_url)
# This mirrors the proven audio upload architecture
```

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

### Python Virtual Environment
**Always use `.venv` at the project root** for Python dependency management:

```bash
# Create virtual environment if it doesn't exist (Python 3.12+)
python3.12 -m venv .venv

# Activate virtual environment (from project root)
source .venv/bin/activate               # macOS/Linux
.venv\Scripts\activate                  # Windows

# All Python commands should run with .venv activated
```

### Backend Development
**Important**: Virtual environment (`.venv`) is at project root, but Django commands run from `backend/` directory:
```bash
# From project root - activate virtual environment first
source .venv/bin/activate

# Then navigate to backend directory
cd backend

# Now run Django commands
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
# Backend utilities (run from backend/ directory with .venv activated)
python manage.py shell                 # Django shell
python manage.py collectstatic         # Static files (production)
python manage.py createsuperuser      # Admin access

# Database operations (run from backend/ directory)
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

### Error Handling Pattern
Cloudflare operations use standardized `CloudflareResponse` objects:
```python
# contents/cloudflare_utils.py
class CloudflareResponse:
    def __init__(self, success: bool, data: Dict = None, error: str = None)
    
# Usage pattern
response = client.get_video_details(video_id)
if response.success:
    # Handle success - response.data contains the result
    video_data = response.data
else:
    # Handle error - response.error contains error message
    logger.error(f"Failed: {response.error}")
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

1. **Virtual Environment**: Always activate `.venv` from project root before running any Python commands
2. **Django Settings Module**: When running Python scripts directly, set `DJANGO_SETTINGS_MODULE=core.settings`
3. **Working Directory**: Django's `manage.py` must be run from `backend/` directory
4. **Cloudflare Stream IDs**: Always validate `cloudflare_video_id` exists before generating stream URLs
5. **Language Switching**: Audio tracks are switched client-side during playback, not via new URL requests
6. **Download Security**: Never set `downloadable=True` in token generation - defaults to `False` for security
7. **Coin Transactions**: Must use `CoinAccountService` to ensure transaction consistency
8. **Cross-Platform URLs**: Mobile apps require different URL patterns than web for deep linking
9. **Signed URLs**: Have 30-minute TTL by default - implement refresh logic for long sessions
10. **Push Notifications**: Both FCM and Expo Push API implemented - use Expo for bulk notifications
11. **Upload Methods**: Dashboard UI exposes direct upload (<200MB) and URL import (any size). For future large file support, use Azure Blob → Cloudflare pattern like audio files.
12. **Google Drive URLs**: Not recommended for URL import - use Dropbox with `?dl=1` or direct server URLs instead

## File Structure Priorities

When working on features, focus on these key directories:
- `backend/user_progress/` - Core streaming and access logic
- `backend/contents/` - Content management and Cloudflare integration  
- `backend/coin_management/` - Virtual economy
- `backend/admin_dashboard/` - Django templates-based CMS with role-based access
- `frontend/src/api/` - API integration layer
- `frontend/src/components/` - Reusable UI components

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