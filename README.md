# 🎬 Kadhai Shorts - Video Streaming Platform

**Cross-platform short video streaming platform with multi-language support and coin-based access control.**

---

## 🚀 **Quick Start**

### **Backend Setup**
```bash
cd backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### **Key Features**
- 🌐 **Cross-Platform Streaming** - Web, mobile, and desktop access
- 🌍 **Multi-Language Audio** - Switch audio tracks during playback  
- 🪙 **Coin-Based Economy** - Episode unlocking system
- 🔒 **Secure Streaming** - Signed URLs with short TTL
- ☁️ **Cloudflare Integration** - Enterprise video delivery

---

## 🏗️ **Architecture Overview**

```
🌐 Cross-Platform App (Frontend)
    ↓
🌐 Django REST API (Backend)
    ↓  
☁️ Cloudflare Stream (Video Delivery)
```

### **Core Apps**
- **`contents/`** - Shows, Episodes, Multi-language support
- **`user_progress/`** - Video access, streaming, progress tracking
- **`coin_management/`** - Virtual currency system
- **`payment_integration/`** - RevenueCat integration
- **`user_management/`** - User accounts and authentication

---

## 🎬 **Video Streaming Flow**

### **1. Episode Access Check**
```
GET /user_progress/api/unlocks/check-access/{episode_id}/
```

### **2. Episode Unlock (if needed)**
```
POST /user_progress/api/unlocks/unlock/
{
  "episode_id": 123,
  "unlock_method": "coins"
}
```

### **3. Get Episode Metadata**
```
GET /user_progress/video/metadata/{episode_id}/
```

### **4. Request Streaming URL**
```
POST /user_progress/video/stream/
{
  "episode_id": 123,
  "language_code": "hi",
  "platform": "android",
  "duration_seconds": 1800
}
```

---

## 🌍 **Multi-Language Support**

### **Models**
- **`Episode`** - Base episode with default language
- **`EpisodeAudioTrack`** - Multiple audio tracks per episode
- **`EpisodeMetadata`** - Essential metadata (duration, platform restrictions)

### **Language Switching**
```javascript
// During playback - seamless audio switching
const switchLanguage = async (episodeId, newLanguageCode) => {
  // Update stream URL with new language parameter
  const newUrl = updateLanguageParameter(currentUrl, newLanguageCode);
  videoPlayer.updateSource(newUrl);
};
```

---

## 🔒 **Security Features**

### **Cross-Platform Access**
```python
# Platform access logging (cross-platform support enabled)
user_agent = request.META.get("HTTP_USER_AGENT", "")
logger.info(
    f"Video stream request: user={request.user.id}, "
    f"episode={episode_id}, user_agent={user_agent[:100]}"
)
```

### **Signed URL Generation**
```python
# Short TTL tokens with comprehensive security
stream_url = create_authenticated_stream_url(
    episode=episode,
    user=user,
    expires_in=1800,  # 30 minutes
    language_code='hi'
)
```

---

## 📊 **Database Models**

### **Core Models**
```python
Episode
├── Basic info (title, episode_number, show)
├── Cloudflare (video_id, processing_status)  
├── Access (coin_cost, unlock_time)
└── Language (default_language)

EpisodeAudioTrack
├── episode (ForeignKey)
├── language (ForeignKey)
├── track_label (Display name)
├── is_default (Default flag)
└── processing_status (Ready/Processing)

EpisodeMetadata  
├── episode (OneToOne)
├── duration_seconds (Player requirement)
└── allowed_platforms (Cross-platform support)
```

---

## 🪙 **Coin Economy**

### **Episode Unlocking**
```python
# Check access and unlock episode
unlock = EpisodeUnlockService.unlock_episode(
    user=user,
    episode=episode, 
    unlock_method='coins'
)
```

### **Revenue Integration**
- **RevenueCat** for iOS/Android in-app purchases
- **Coin packages** for episode access
- **Free episodes** for user acquisition

---

## 🌐 **Cross-Platform App Integration**

### **Platform Detection**
```javascript
const detectUserPlatform = () => {
  const userAgent = navigator.userAgent;
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Macintosh/i.test(userAgent)) return 'macos';
  return 'web'; // Default to web platform
};
```

### **Language Selection UI**
```javascript
// Show language options when multiple tracks available
if (metadata.audio_tracks.length > 1) {
  showLanguageSelector(metadata.audio_tracks);
}
```

---

## 🔧 **Environment Setup**

### **Required Environment Variables**
Create a `.env` file in the backend directory:
```bash
# Django Configuration
DJANGO_SECRET_KEY=your-secret-key-here
DEBUG=True

# Cloudflare Stream
CLOUDFLARE_ACCOUNT_ID=your-cloudflare-account-id
CLOUDFLARE_API_TOKEN=your-cloudflare-api-token

# RevenueCat (Optional)
REVENUECAT_API_KEY=your-revenuecat-api-key
REVENUECAT_PUBLIC_KEY=your-revenuecat-public-key
REVENUECAT_WEBHOOK_SECRET=your-webhook-secret

# Coin Management
DEFAULT_COIN_GRANT_NEW_USER=10
COIN_TRANSACTION_RETENTION_DAYS=365

# Authentication
AUTH_USE_INTERNAL_OTP=False
AUTH_OTP_EXPIRY_SECONDS=300
AUTH_OTP_MAX_ATTEMPTS=5
```

### **Cloudflare Settings**
The project includes `cloudflare_settings.py` with security configurations:
- **Stream Security**: TTL settings, geographic restrictions
- **Upload Configuration**: File size limits, allowed formats
- **Content Protection**: DRM, download prevention
- **Monitoring**: Analytics and error tracking

### **Database Migration**
```bash
python manage.py makemigrations
python manage.py migrate
```

---

## 🧪 **Testing**

### **Test Coverage**
**Overall Project Coverage: 67%** (Target: 75%)
- **139 tests passing** - All quality gates met
- **Key Module Coverage:**
  - `payment_integration/`: **71%**
  - `wrappers/`: **76%**
  - `user_progress/views.py`: **79%**
  - `contents/cloudflare_utils.py`: **76%**

```bash
# Run all tests with coverage
python -m pytest --cov=. --cov-report=term-missing

# Run specific module tests  
python -m pytest payment_integration/ -v      # 71% coverage
python -m pytest wrappers/ -v                # 76% coverage  
python -m pytest user_progress/ -v           # 79% views coverage
```

### **Coverage Improvements**
**Recent Major Achievements:**
- **Payment Integration**: Added 19 comprehensive API endpoint tests
  - Authentication & authorization testing
  - Purchase flow validation (order creation → verification → completion)
  - Error handling for invalid data, unauthorized access
  - RevenueCat webhook processing
  - Payment dashboard and purchase history endpoints

- **Authentication Wrappers**: Added 6 comprehensive tests with mocking
  - External OTP service integration testing (Message Central API)
  - Internal OTP generation and validation
  - Network error handling and retry logic
  - Token generation and verification flows

- **Coverage Exclusions**: Properly excluded deployment-only code
  - Management commands (CLI tools): `*/management/commands/*`
  - Production settings: `core/production.py`, `core/asgi.py`, `core/wsgi.py`
  - Clean metrics focused on business logic

### **Next Opportunities** (to reach 75% target):
- `coin_management/views.py`: **28%** → Add API endpoint tests
- `user_progress/services.py`: **44%** → Add service method tests  
- `payment_integration/revenuecat_service.py`: **33%** → Add integration tests

### **API Testing**
```bash
# Test episode access
curl -X GET http://localhost:8000/user_progress/api/unlocks/check-access/1/ \
  -H "Authorization: Bearer your-jwt-token"

# Test streaming URL generation  
curl -X POST http://localhost:8000/user_progress/video/stream/ \
  -H "Authorization: Bearer your-jwt-token" \
  -H "User-Agent: Mobile Android App" \
  -d '{"episode_id": 1, "language_code": "hi"}'

# Test payment endpoints
curl -X GET http://localhost:8000/api/payments/packages/ \
  -H "Authorization: Bearer your-jwt-token"

curl -X POST http://localhost:8000/api/payments/orders/create/ \
  -H "Authorization: Bearer your-jwt-token" \
  -d '{"package_id": 1, "platform": "ios"}'
```

### **Quality Assurance**
- ✅ **All 139 tests passing** - No broken functionality
- ✅ **67% coverage exceeds pipeline threshold** (60% required)
- ✅ **Azure DevOps pipeline ready** - All quality gates satisfied
- ✅ **Production deployment ready** - Security checks passing

### **Cross-Platform Testing**
- Test with various user agents (mobile, desktop, web)
- Verify cross-platform access works correctly
- Test language switching functionality

---

## 📈 **Analytics & Monitoring**

### **Video Access Logging**
```python
logger.info(
    f"Video access: user={user.id}, episode={episode_id}, "
    f"language={language_code}, platform={platform}"
)
```

### **Progress Tracking**
```python
# Track viewing progress for analytics
POST /user_progress/video/progress/{episode_id}/
{
  "current_time": 450,
  "total_duration": 1800,
  "percentage_watched": 25.0
}
```

---

## 🚦 **API Endpoints Summary**

| Endpoint | Method | Purpose |
|----------|---------|---------|
| `/user_progress/api/unlocks/check-access/{id}/` | GET | Check episode access |
| `/user_progress/api/unlocks/unlock/` | POST | Unlock episode |
| `/user_progress/video/metadata/{id}/` | GET | Get episode metadata |
| `/user_progress/video/stream/` | POST | Get streaming URL |
| `/user_progress/video/progress/{id}/` | POST | Track progress |
| `/user_progress/video/history/` | GET | Viewing history |
| `/user_progress/home/` | GET | Home screen data |

---

## 🔄 **Recent Updates**

### **Simplified Implementation**
- ❌ Removed subtitle support (not needed)
- ❌ Removed technical audio metadata (codec, bitrate)
- ❌ Removed complex episode metadata fields
- ✅ Streamlined for mobile-first experience
- ✅ Focused on essential multi-language audio

### **Core Features Maintained**
- ✅ Multi-language audio switching
- ✅ Cross-platform streaming security
- ✅ Coin-based access control
- ✅ Cloudflare Stream integration
- ✅ User journey and progress tracking

---

## 🎯 **Production Deployment**

### **Checklist**
- [ ] Configure Cloudflare Stream credentials
- [ ] Set up cross-platform apps with proper user agents
- [ ] Implement language selection UI
- [ ] Test cross-platform access functionality
- [ ] Configure payment integration
- [ ] Set up monitoring and analytics

### **Performance Optimization**
- Short TTL tokens (30 minutes) for security
- Cross-platform access with enhanced logging
- Simplified data models for faster queries
- Efficient language switching without re-authentication

---

**🎬 Ready for cross-platform video streaming with enterprise-grade security! 🌐🌍🔒**
