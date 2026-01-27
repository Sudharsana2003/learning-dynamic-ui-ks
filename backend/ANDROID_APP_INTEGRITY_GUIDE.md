# Android App Integrity Backend Implementation Guide

## Overview

This guide covers the backend implementation of App Integrity verification for the Kadhai Shorts API. The system validates that requests come from legitimate Android/iOS app installations.

**Key Architecture (Jan 2026):** The backend uses **unified endpoints** with **server-side enforcement** controlled by the `app_integrity_strict_mode` feature flag.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Unified Endpoints                                           │
│  POST /api/user/verify_otp/                                  │
│  POST /api/user/token/refresh/                               │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│  Feature Flag: app_integrity_strict_mode                     │
│  ┌─────────────────────────────────────────────────────────┐│
│  │ Scope Options:                                          ││
│  │ • global    - Apply to ALL users                        ││
│  │ • non_demo  - Skip demo accounts                        ││
│  │ • demo_only - Only apply to demo accounts               ││
│  └─────────────────────────────────────────────────────────┘│
└─────────────────────────────┬───────────────────────────────┘
                              │
          ┌───────────────────┴───────────────────┐
          ▼                                       ▼
┌─────────────────────┐               ┌─────────────────────┐
│ Strict Mode ON      │               │ Strict Mode OFF     │
│ • Verify integrity  │               │ • Log integrity     │
│ • Block if invalid  │               │ • Allow all         │
│ • 403 on failure    │               │ • Monitor only      │
└─────────────────────┘               └─────────────────────┘
```

## Unified Endpoints

### POST /api/user/verify_otp/

OTP verification with optional integrity checking.

**Request:**
```json
{
  "phoneNumber": "919876543210",
  "otp_code": "123456",
  "verificationId": "abc123xyz",
  "device_info": { ... },
  "integrity_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6...",
  "integrity_platform": "android",
  "integrity_supported": true
}
```

**Success Response (200):**
```json
{
  "user": 123,
  "verified": true,
  "message": "OTP validated successfully.",
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "integrity_verification": {
    "verified": true,
    "risk_level": "low"
  }
}
```

**Strict Mode Block (403):**
```json
{
  "error": "App integrity verification required.",
  "code": "integrity_strict_mode"
}
```

### POST /api/user/token/refresh/

Token refresh with optional integrity checking.

**Request:**
```json
{
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "integrity_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6...",
  "integrity_platform": "android",
  "integrity_supported": true
}
```

**Success Response (200):**
```json
{
  "access": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "refresh": "eyJ0eXAiOiJKV1QiLCJhbGc...",
  "integrity_verified": true,
  "risk_level": "low"
}
```

## Feature Flag Configuration

### Database Model

```python
# core/models.py
class FeatureFlag(models.Model):
    SCOPE_GLOBAL = 'global'
    SCOPE_DEMO_ONLY = 'demo_only'
    SCOPE_NON_DEMO = 'non_demo'

    key = models.CharField(max_length=100, unique=True)
    enabled = models.BooleanField(default=False)
    scope = models.CharField(max_length=20, default=SCOPE_GLOBAL)
    allow_posthog_override = models.BooleanField(default=True)
```

### Checking the Flag

```python
from core.feature_flags import is_feature_enabled

# In view
user = get_user_from_token(request)
strict_mode_enabled = is_feature_enabled("app_integrity_strict_mode", user)

if strict_mode_enabled:
    if not integrity_verification or not integrity_verification.get("integrity_verified"):
        return JsonResponse({
            "error": "App integrity verification required.",
            "code": "integrity_strict_mode"
        }, status=403)
```

### Scope Behavior

| Scope | Demo User | Non-Demo User |
|-------|-----------|---------------|
| `global` | Enforced | Enforced |
| `non_demo` | Bypassed | Enforced |
| `demo_only` | Enforced | Bypassed |

## Demo Accounts

Demo accounts allow testing without integrity verification:

```python
# user_management/models.py
class DemoAccount(models.Model):
    phone_number = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    custom_otp = models.CharField(max_length=6, blank=True)  # Optional fixed OTP
    purpose = models.TextField(blank=True)
```

### Adding Demo Accounts

```python
# Via Django shell
from user_management.models import DemoAccount

DemoAccount.objects.create(
    phone_number='+917373072285',
    name='QA Testing',
    is_active=True,
    purpose='Development testing'
)
```

### Demo Account Utilities

```python
# user_management/utils/demo_accounts.py
from user_management.utils.demo_accounts import is_demo_account, validate_demo_otp

# Check if phone is demo account
if is_demo_account(phone_number):
    # Bypass certain checks

# Validate demo OTP (accepts any OTP or custom_otp if set)
if validate_demo_otp(phone_number, otp_code):
    # Accept OTP
```

## PostHog Override Behavior

The feature flag system integrates with PostHog for A/B testing:

```python
# core/feature_flags.py
def _check_posthog_override(flag_key: str, user) -> bool | None:
    result = posthog.get_feature_flag(flag_key, str(user.id))

    # Only use PostHog if it explicitly returns True
    # False or None falls back to database
    if result is True:
        return True
    return None  # Fall back to database
```

**Behavior:**
- PostHog returns `True` → Use PostHog value (enable)
- PostHog returns `False` → Use database value
- PostHog returns `None` → Use database value

## Implementation Files

### Views (`user_management/views/auth_viewset.py`)

```python
@api_view(["POST"])
@permission_classes([AllowAny])
def verify_otp_view(request):
    """Unified OTP verification with server-side integrity enforcement."""

    # ... OTP validation ...

    # Check integrity if provided
    integrity_verification = None
    if integrity_supported and integrity_token:
        integrity_verification = verify_request_integrity(integrity_data)

    # Check if strict mode is enabled
    strict_mode_enabled = is_feature_enabled("app_integrity_strict_mode", user)

    if strict_mode_enabled:
        if not integrity_verification or not integrity_verification.get("integrity_verified"):
            logger.warning(f"Strict mode: Blocking login for {phone} - integrity not verified")
            return JsonResponse({
                "error": "App integrity verification required.",
                "code": "integrity_strict_mode"
            }, status=403)

    # ... continue with login ...
```

### Integrity Verification (`user_management/app_integrity.py`)

```python
def verify_request_integrity(data: dict) -> dict:
    """Verify app integrity from request data."""
    platform = data.get("integrity_platform", "android")

    if platform == "android":
        return verify_android_integrity(data)
    elif platform == "ios":
        return verify_ios_attestation(data)

    return {"integrity_verified": False, "risk_level": "high"}
```

## Configuration

### Environment Variables

```bash
# .env
GOOGLE_CLOUD_PROJECT_NUMBER=123456789
ANDROID_PACKAGE_NAME=com.poornatha_learning_app
```

### Settings

```python
# core/settings.py
GOOGLE_CLOUD_PROJECT_NUMBER = os.getenv("GOOGLE_CLOUD_PROJECT_NUMBER")
ANDROID_PACKAGE_NAME = os.getenv("ANDROID_PACKAGE_NAME", "com.poornatha_learning_app")
APP_INTEGRITY_ENABLED = bool(GOOGLE_CLOUD_PROJECT_NUMBER)
```

## Risk Levels

| Level | Meaning | Action |
|-------|---------|--------|
| **Low** | Valid integrity, Play Store app | Allow |
| **Medium** | Basic checks pass | Allow with logging |
| **High** | Invalid/missing integrity | Block if strict mode |

## Analytics Events

```python
# Strict mode block
capture_event("app_integrity_strict_mode_blocked", user_id, {
    "integrity_supported": integrity_supported,
    "has_token": bool(integrity_token),
    "integrity_verified": False
})

# Token refresh block
capture_event("app_integrity_strict_mode_refresh_blocked", user_id, {
    "integrity_supported": integrity_supported,
    "has_token": bool(integrity_token)
})

# Demo account login
capture_event("demo_account_login", user_id, {
    "demo_name": demo_info["name"],
    "demo_purpose": demo_info["purpose"]
})
```

## Testing

### curl Examples

**Without integrity (blocked if strict mode on):**
```bash
curl -X POST http://localhost:8000/api/user/token/refresh/ \
  -H "Content-Type: application/json" \
  -d '{"refresh": "your_refresh_token"}'

# Expected: 403 if strict mode on
```

**With integrity:**
```bash
curl -X POST http://localhost:8000/api/user/token/refresh/ \
  -H "Content-Type: application/json" \
  -d '{
    "refresh": "your_refresh_token",
    "integrity_token": "valid_token",
    "integrity_platform": "android",
    "integrity_supported": true
  }'
```

### Django Shell Testing

```python
from core.feature_flags import is_feature_enabled
from user_management.models import CustomUser

user = CustomUser.objects.get(phone_number='917373072285')
print(is_feature_enabled('app_integrity_strict_mode', user))
```

## Migration from Old Endpoints

The old separate endpoints have been removed:
- ~~`/user/verify-otp-with-integrity/`~~ → Use `/user/verify_otp/`
- ~~`/user/token/refresh-with-integrity/`~~ → Use `/user/token/refresh/`

All clients should update to use the unified endpoints.

## Troubleshooting

### "Feature flag returns False for authenticated users"

Check PostHog override:
```python
flag = FeatureFlag.objects.get(key='app_integrity_strict_mode')
flag.allow_posthog_override = False  # Disable PostHog override
flag.save()
```

### "Demo account still blocked"

Verify:
1. Demo account is active: `DemoAccount.objects.filter(phone_number=..., is_active=True)`
2. Feature flag scope is `non_demo`: Check in admin
3. Cache is cleared: `from django.core.cache import cache; cache.clear()`

### "No requests hitting server"

Check:
1. Server bound to `0.0.0.0:8000` (not just `127.0.0.1`)
2. Frontend URL matches server
3. No firewall blocking

## Security Best Practices

1. **Enable strict mode in production** after testing
2. **Use demo accounts** for QA and app store review
3. **Monitor analytics** for high-risk patterns
4. **Log all integrity events** for audit trail
5. **Never expose** `GOOGLE_CLOUD_PROJECT_NUMBER` publicly
