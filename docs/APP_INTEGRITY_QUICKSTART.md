# App Integrity - Quick Start Guide

## Overview

App Integrity verification provides enhanced security during authentication and token refresh by validating that requests come from legitimate app installations.

**Key Change (Jan 2026):** The system now uses **unified endpoints** with **server-side enforcement**. The server decides whether to require integrity verification based on feature flags.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend                                │
│  Always sends integrity token when available                 │
│  Uses unified endpoints: /verify_otp/, /token/refresh/       │
└─────────────────────────────┬───────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                      Backend                                 │
│  Feature Flag: app_integrity_strict_mode                     │
│  ├─ Enabled + Global: Requires integrity for ALL users       │
│  ├─ Enabled + non_demo: Requires integrity for non-demo      │
│  └─ Disabled: Integrity optional (logged only)               │
└─────────────────────────────────────────────────────────────┘
```

## Unified Endpoints

| Endpoint | Purpose |
|----------|---------|
| `POST /api/user/verify_otp/` | OTP verification (with optional integrity) |
| `POST /api/user/token/refresh/` | Token refresh (with optional integrity) |

**Note:** The old `-with-integrity` endpoints have been removed. All endpoints now accept integrity data and the server enforces based on feature flags.

## Feature Flag: `app_integrity_strict_mode`

| Setting | Behavior |
|---------|----------|
| **Enabled + Global scope** | ALL users must pass integrity verification |
| **Enabled + non_demo scope** | Only non-demo users require integrity |
| **Disabled** | Integrity optional, logged for monitoring |

### Managing via CMS

1. Go to Admin Dashboard → Feature Flags
2. Find `app_integrity_strict_mode`
3. Set `enabled` and choose `scope`:
   - `global` - Apply to everyone
   - `non_demo` - Skip demo accounts (for testing)
   - `demo_only` - Only apply to demo accounts

## Demo Accounts

Demo accounts can bypass strict mode for testing (when scope is `non_demo`):

```python
# Add via Django admin or shell
from user_management.models import DemoAccount

DemoAccount.objects.create(
    phone_number='+917373072285',
    name='QA Testing',
    is_active=True,
    purpose='Development testing'
)
```

## Request Format

### OTP Verification
```json
{
  "phoneNumber": "919876543210",
  "otp_code": "123456",
  "verificationId": "abc123",
  "device_info": { ... },
  "integrity_token": "eyJhbGc...",
  "integrity_platform": "android",
  "integrity_supported": true
}
```

### Token Refresh
```json
{
  "refresh": "eyJhbGc...",
  "integrity_token": "eyJhbGc...",
  "integrity_platform": "android",
  "integrity_supported": true
}
```

## Response Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 400 | Invalid request |
| 401 | Invalid token |
| 403 | Integrity verification required (strict mode) |

### Strict Mode Block Response
```json
{
  "error": "App integrity verification required.",
  "code": "integrity_strict_mode"
}
```

## Testing

### Expo Go (Development)
- App Integrity not available (expected)
- Use demo account + `non_demo` scope to bypass
- Or disable strict mode for testing

### Production Build
- Integrity tokens generated automatically
- Verify in PostHog: `app_integrity_*` events

### Manual Testing with curl
```bash
# Without integrity (blocked if strict mode enabled)
curl -X POST http://localhost:8000/api/user/token/refresh/ \
  -H "Content-Type: application/json" \
  -d '{"refresh": "your_token"}'

# Expected: 403 if strict mode on, 200 if off
```

## Frontend Implementation

The frontend always:
1. Attempts to get integrity token
2. Sends it with request if available
3. Server decides enforcement

```typescript
// tokenRefresh.ts - Always uses unified endpoint
const endpoint = '/user/token/refresh/';
const requestBody = {
  refresh: token,
  integrity_token: integrityResult?.token,
  integrity_platform: integrityResult?.platform,
  integrity_supported: true
};
```

## Configuration

### Backend (.env)
```bash
GOOGLE_CLOUD_PROJECT_NUMBER=123456789
```

### Frontend (.env)
```bash
EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER=123456789
```

## Analytics Events

| Event | Description |
|-------|-------------|
| `app_integrity_strict_mode_blocked` | Request blocked by strict mode |
| `app_integrity_strict_mode_refresh_blocked` | Token refresh blocked |
| `app_integrity_verification_failed` | Integrity check failed |
| `demo_account_login` | Demo account used |

## Quick Reference

### Enable Strict Mode (Production)
```sql
UPDATE core_featureflag
SET enabled = true, scope = 'global'
WHERE key = 'app_integrity_strict_mode';
```

### Enable for Non-Demo Only (Testing)
```sql
UPDATE core_featureflag
SET enabled = true, scope = 'non_demo'
WHERE key = 'app_integrity_strict_mode';
```

### Disable (Development)
```sql
UPDATE core_featureflag
SET enabled = false
WHERE key = 'app_integrity_strict_mode';
```

## Documentation

- **Backend Guide**: `backend/ANDROID_APP_INTEGRITY_GUIDE.md`
- **Frontend Guide**: `docs/APP_INTEGRITY_FRONTEND_IMPLEMENTATION.md`
