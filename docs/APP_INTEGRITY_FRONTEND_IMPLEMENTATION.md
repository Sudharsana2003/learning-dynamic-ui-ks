# App Integrity Frontend Implementation Guide

## Overview

This document describes the frontend implementation of App Integrity verification for the Kadhai Shorts mobile application.

**Key Architecture (Jan 2026):** The frontend always uses **unified endpoints** and sends integrity data when available. The **server decides enforcement** based on the `app_integrity_strict_mode` feature flag.

## Platform Support

- **iOS**: App Attest API - Verifies app authenticity and prevents tampering
- **Android**: Play Integrity API - Validates app installation source and device integrity
- **Expo Go**: Not supported (graceful fallback)

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Frontend: Always sends integrity when available             │
│                                                              │
│  ┌─────────────────┐      ┌─────────────────┐               │
│  │ OTP Verification│      │ Token Refresh   │               │
│  │ /verify_otp/    │      │ /token/refresh/ │               │
│  └────────┬────────┘      └────────┬────────┘               │
│           │                         │                        │
│           └──────────┬──────────────┘                        │
│                      ▼                                       │
│           ┌─────────────────────┐                            │
│           │ AppIntegrityService │                            │
│           │ (Get token if       │                            │
│           │  supported)         │                            │
│           └─────────────────────┘                            │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│  Backend: Decides enforcement based on feature flag          │
│                                                              │
│  app_integrity_strict_mode:                                  │
│  ├─ Enabled: Requires valid integrity                        │
│  └─ Disabled: Logs only, allows all                         │
└─────────────────────────────────────────────────────────────┘
```

## File Structure

```
frontend/src/
├── services/
│   ├── appIntegrity.ts          # Core App Integrity service (singleton)
│   └── posthog.ts               # Analytics with integrity tracking
├── utils/
│   ├── authIntegrity.ts         # Auth-specific integrity helpers
│   ├── tokenRefresh.ts          # Token refresh (unified endpoint)
│   └── AuthManager.ts           # Token management with forceRefresh
├── api/
│   └── auth.ts                  # Auth API (unified endpoints)
├── hooks/
│   └── useTokenManager.ts       # Token debug UI hook
└── screens/
    └── OtpVerificationScreen.tsx
```

## Unified Endpoints

**Important:** The frontend no longer switches between endpoints. It always uses:

| Action | Endpoint |
|--------|----------|
| OTP Verification | `POST /api/user/verify_otp/` |
| Token Refresh | `POST /api/user/token/refresh/` |

The old `-with-integrity` endpoints have been removed.

## Implementation Details

### 1. Token Refresh (`tokenRefresh.ts`)

```typescript
export const refreshAccessToken = async (refreshToken: string): Promise<string | null> => {
  let requestBody: any = { refresh: refreshToken };
  const endpoint = '/user/token/refresh/';  // Always unified endpoint

  // Try to get integrity token if supported
  try {
    if (appIntegrityService.isSupported()) {
      const integrityResult = await appIntegrityService.getIntegrityToken(
        `refresh:${refreshToken.substring(0, 10)}:${Date.now()}`,
        'token_refresh'
      );

      if (integrityResult.isSupported && integrityResult.token) {
        requestBody = {
          ...requestBody,
          integrity_token: integrityResult.token,
          integrity_platform: integrityResult.platform,
          integrity_supported: true,
        };
      }
    }
  } catch (error) {
    // Continue without integrity - server decides enforcement
  }

  const response = await tokenRefreshClient.post(endpoint, requestBody);
  // ... handle response
};
```

### 2. OTP Verification (`auth.ts`)

```typescript
export const verifyOtpWithIntegrity = async (
  verificationId: string,
  phoneNumber: string,
  otp_code: string,
  device_id?: string
) => {
  // Prepare auth data with integrity
  const authData = await prepareAuthWithIntegrity({
    otp_code,
    verificationId,
    phoneNumber,
    device_id,
  });

  // Always use unified endpoint
  return apiClient.post('/user/verify_otp/', {
    ...authData,
    device_info: { ...deviceInfo, ...networkInfo },
  });
};
```

### 3. AuthManager Force Refresh

```typescript
// AuthManager.ts
async forceRefreshToken(): Promise<string | null> {
  const refreshToken = await SecureStore.getItemAsync('refreshToken');
  if (!refreshToken) return null;

  console.log('[AuthManager] Force refreshing token...');
  return this.refreshTokenSafely(refreshToken);  // Calls backend
}
```

### 4. useTokenManager Hook

```typescript
// useTokenManager.ts
const forceRefresh = useCallback(async () => {
  const newToken = await authManager.forceRefreshToken();

  if (newToken) {
    console.log('[useTokenManager] Token refreshed successfully');
  } else {
    console.error('[useTokenManager] Token refresh FAILED');
  }
}, []);
```

## Request Formats

### OTP Verification Request
```json
{
  "otp_code": "123456",
  "verificationId": "abc123",
  "phoneNumber": "919876543210",
  "integrity_token": "eyJhbGc...",
  "integrity_platform": "android",
  "integrity_supported": true,
  "device_info": { ... }
}
```

### Token Refresh Request
```json
{
  "refresh": "eyJhbGc...",
  "integrity_token": "eyJhbGc...",
  "integrity_platform": "android",
  "integrity_supported": true
}
```

## Error Handling

### Strict Mode Block (403)

When the server has `app_integrity_strict_mode` enabled and no valid integrity token is provided:

```json
{
  "error": "App integrity verification required.",
  "code": "integrity_strict_mode"
}
```

The frontend should:
1. Display appropriate error to user
2. Not retry without integrity token
3. Log the event for debugging

### Network Errors

```typescript
// tokenRefresh.ts handles network vs auth errors
if (isNetworkError) {
  const error = new Error('Network error during token refresh');
  error.isNetworkError = true;
  throw error;  // Don't logout user
}
```

## Configuration

### Environment Variables

```bash
# frontend/.env
EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER=123456789
```

### Package Dependencies

```json
{
  "dependencies": {
    "@expo/app-integrity": "^0.1.9"
  }
}
```

## Testing

### Expo Go (Development)

App Integrity **will not work** in Expo Go:
- `appIntegrityService.isSupported()` returns `false`
- Requests sent without integrity tokens
- If strict mode is enabled on backend, requests will be blocked

**Solutions for testing:**
1. Use a demo account (add to `DemoAccount` table)
2. Set feature flag scope to `non_demo`
3. Disable strict mode temporarily

### Production Build

```bash
# iOS
eas build --profile development --platform ios

# Android
eas build --profile development --platform android
```

### Debug Token Refresh

Use the token debug overlay in the app:
1. Force Refresh button calls `authManager.forceRefreshToken()`
2. Watch Metro logs for actual API calls
3. Check backend logs for 200/403 responses

## Analytics Events

| Event | When |
|-------|------|
| `app_integrity_initialization_success` | Service initialized |
| `app_integrity_initialization_failed` | Init failed |
| `app_integrity_token_generated` | Token created |
| `app_integrity_token_generation_failed` | Token request failed |
| `app_integrity_auth_integrity_success` | Auth with integrity |
| `security_integrity_check_failed` | Verification failed |

## Troubleshooting

### "App Integrity not available in Expo Go"

**Expected behavior.** Use demo account or disable strict mode for development.

### "Token refreshed successfully" but no API call

Check if token is actually expired. `getValidToken()` returns cached token if still valid. Use `forceRefreshToken()` to bypass.

### 403 "integrity_strict_mode" error

Backend has strict mode enabled. Either:
1. Provide valid integrity token (production build)
2. Use demo account (if scope is `non_demo`)
3. Disable strict mode

### "EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER not set"

Add to `frontend/.env`:
```bash
EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER=your_project_number
```

## Security Model

### What App Integrity Provides
- Verifies app from official store
- Detects tampering/modifications
- Validates device integrity

### What It Doesn't Provide
- Protection against all attacks
- Work in debug builds
- Guaranteed security

### Best Practice
- Server-side enforcement via feature flag
- Log all integrity events
- Use demo accounts for testing
- Graceful degradation when unavailable
