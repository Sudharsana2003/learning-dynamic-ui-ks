# Streaming Security — Action Items

**Date:** 2026-03-26 (revised with review feedback)
**Source:** [Streaming Security Audit](./STREAMING_SECURITY_AUDIT.md)

---

## Security Goals / Non-Goals

Before implementation, keep these boundaries explicit so nobody overclaims later.

**Goals:**
- Reduce replay and URL farming attacks
- Bind playback grants to verified app/device state
- Improve abuse investigation with proper observability
- Limit concurrent stream abuse (account sharing)

**Non-goals:**
- Prevent extraction by a fully compromised/rooted client (Frida, hooked app)
- Provide DRM-grade content secrecy
- Stop screen recording or HDMI capture

Attestation + nonce + short TTLs make farming, replay, and basic network MITM **much more expensive**. They do **not** make the client trustworthy after grant. That distinction matters.

---

## Priority Fix List

| # | Issue | Severity | Effort | Status |
|---|-------|----------|--------|--------|
| 1 | No server-generated nonce | CRITICAL | Low | TODO |
| 2 | Attestation not bound to playback | CRITICAL | Medium | TODO |
| 3 | Skip token refresh for active video until <5 min left | UX | Low | TODO |
| 4 | `ip_restricted: True` is a hardcoded lie | HIGH | Trivial | TODO |
| 5 | No IP logging on stream URL generation | HIGH | Trivial | TODO |
| 6 | Concurrent stream limits are dead code | HIGH | Medium | TODO |
| 7 | App Attest key in AsyncStorage (not Keychain) | MEDIUM | Low | TODO |
| 8 | ~~IP binding to signed URLs~~ | DROPPED | — | N/A |
| 9 | Bunny `limit` param unused (data saver) | MEDIUM | Low | TODO |
| 10 | Rate limit too generous (120/min) | MEDIUM | Trivial | TODO |
| 11 | No cross-device abuse detection | LOW | High | TODO |

---

## Proposed Flow: Challenge → Attestation → Grant

Instead of bolting attestation onto the existing stream endpoint, separate the trust boundary explicitly:

### Step 1: `POST /video/challenge`

```
Request:
  episode_id: int
  session_id: string
  device_id: string (installation ID)

Response:
  nonce: uuid4
  expires_at: ISO timestamp (now + 60s)
```

Server stores binding: `(nonce, user_id, episode_id, session_id, device_id, action=video_playback, status=issued)`

POST not GET — challenges are security artifacts, not cacheable resources.

### Step 2: Client gets platform attestation over the server nonce

iOS: `generateAssertionAsync(keyId, nonce)`
Android: `requestIntegrityCheckAsync(nonce)`

### Step 3: `POST /video/grant`

```
Request:
  episode_id: int
  nonce: string
  attestation_token: string
  platform: 'ios' | 'android'
  session_id: string
  device_id: string
  app_version: string

Response:
  stream_url: string (short-lived signed Bunny/Cloudflare URL)
  lease_id: string
  expires_at: ISO timestamp
  ...
```

Server validates in order:
1. JWT auth
2. Nonce: exists, not expired, status=issued, bound to this (user, episode, session, device)
3. Attestation: valid signature, app/package identity, device integrity verdict
4. Entitlement: user has access to this episode
5. Rate limit check
6. Concurrency: active lease count < limit
7. Log: IP, device, attestation verdict, nonce, URL expiry
8. Issue signed URL + playback lease
9. Move nonce to terminal state

This replaces the current single `POST /video/stream/` endpoint.

---

## Action Item Details

### 1. CRITICAL — Server-generated nonce for playback

**Problem:** Challenges are client-fabricated with a 32-bit hash (`appIntegrity.ts:376`). Attacker can pick any challenge. No server-side nonce store.

**Fix:**
- New endpoint: `POST /user_progress/video/challenge/`
- Returns `{ nonce: <uuid4>, expires_at: <now + 60s> }`
- Store nonce in Redis/cache with 60s TTL
- Nonce bound to `(user_id, episode_id, session_id, device_id)` — can't be swapped
- Stream grant request must include `nonce` — server validates binding, freshness, and status

**Nonce lifecycle (do not burn too early):**
- `issued` — created, waiting for grant request
- `consumed` — grant succeeded, nonce is spent (terminal)
- `failed` — attestation or entitlement failed (terminal — prevents replay of failed attempts)

Do NOT mark consumed before attestation verification completes. If you burn the nonce before verification and the request fails transiently, you create annoying client retry races. Move to terminal state only after the grant decision is final.

**Files:**
- `backend/user_progress/views.py` — new `PlaybackChallengeView`
- `backend/user_progress/urls.py` — new route
- `frontend/src/api/video.ts` — new `getPlaybackChallenge()` function
- `frontend/src/hooks/useVideoCache.ts` — call challenge before stream request

---

### 2. CRITICAL — Bind attestation to playback requests

**Problem:** `EpisodeVideoStreamView` at `views.py:265` has zero attestation checks. Attestation only guards auth (OTP + token refresh), not streaming.

**Fix:**
- New `POST /video/grant` endpoint (or modify existing stream endpoint)
- Require `attestation_token` + `platform` + `nonce` in request body
- Verify attestation server-side before generating signed URL
- Gate behind `APP_INTEGRITY_ENABLED` feature flag (same pattern as auth)

**Attestation should produce a policy decision, not just boolean pass/fail:**

| Verdict | Policy |
|---------|--------|
| Strong verdict + supported build | Normal playback grant |
| Weaker/basic verdict | Shorter TTL, tighter rate limit |
| Failed/unknown | Deny or heavily degrade |

Server-side verification should record and enforce:
- App/package/bundle ID
- Environment (production vs debug)
- App version/build number
- Verdict tier (MEETS_DEVICE_INTEGRITY, MEETS_BASIC_INTEGRITY, etc.)

**Files:**
- `backend/user_progress/views.py` — `EpisodeVideoStreamView` (or new `PlaybackGrantView`)
- `backend/user_progress/serializers.py` — `VideoAccessRequestSerializer`
- `backend/user_management/app_integrity.py` — extend `verify_request_integrity()` to return verdict tier
- `frontend/src/api/video.ts` — `getVideoStream()` → send attestation + nonce
- `frontend/src/hooks/useVideoCache.ts` — `getCachedOrFetchStream()` → challenge-then-grant flow

---

### 3. UX — Skip token refresh for currently playing video until <5 min remaining

**Problem:** `isStreamExpired()` in `useVideoCache.ts:80` uses a 5-min buffer for all cache lookups. This means a currently playing video whose segments are already buffered/playing could get its URL invalidated and trigger an unnecessary refresh — or worse, a `replaceAsync` that flushes the player buffer.

For the **active video**, the signed URL only matters if the player needs to fetch more segments. For short-form content that's already fully buffered, the token is irrelevant. Even for partially buffered videos, refreshing mid-playback via `replaceAsync` destroys the buffer and causes a visible stall.

**Fix (frontend only):**
- `isStreamExpired()` should accept an `isActiveVideo` flag
- For the active video: only consider expired when <5 min remaining (real expiry, not buffer)
- For prefetched/cached URLs (non-active): keep the current 5-min buffer so they're refreshed before the user scrolls to them
- On quality change: existing `shouldRefreshBeforeQualityChange(expires_at, 5)` already handles this correctly — no change needed

```typescript
const isStreamExpired = useCallback(
  (cacheEntry: StreamCacheEntry, isActiveVideo: boolean = false): boolean => {
    if (!cacheEntry.expires_at) return false;
    const expiresAt = new Date(cacheEntry.expires_at);
    const now = new Date();
    const remaining = expiresAt.getTime() - now.getTime();

    if (isActiveVideo) {
      // Active video: only expire when truly close to expiry
      return remaining <= 0;
    }

    // Prefetched/cached: expire with 5-min buffer so refresh happens before use
    const bufferTime = 5 * 60 * 1000;
    return remaining <= bufferTime;
  },
  []
);
```

**Files:**
- `frontend/src/hooks/useVideoCache.ts` — `isStreamExpired()`, `getCachedStream()`

**Previous TTL decision:** 30-min TTL kept as-is. Shorter TTLs don't prevent piracy (attacker only needs one valid URL). May go longer if needed for UX. Bunny path-based tokens protect all sub-resources (manifest + segments), so TTL reduction remains an option if revisited.

---

### 4. HIGH — Remove `ip_restricted: True` lie

**Problem:** `views.py:494` hardcodes `ip_restricted: True` in the response, but no IP restriction is actually applied.

**Fix:**
- Either remove the field entirely, or compute it from actual signing inputs
- No middle ground — false security-state fields cause bad downstream decisions

This is worse than cosmetic. Kill it immediately.

**Files:**
- `backend/user_progress/views.py` — response construction around line 494

---

### 5. HIGH — Log IP on stream URL generation

**Problem:** `request.META['REMOTE_ADDR']` is never extracted in the stream views. Can't investigate abuse after the fact.

**Fix:**
- Extract IP in `_handle_stream_request()`
- Include in the `video_access` logger output and PostHog `video_stream_requested` event
- Store in a lightweight audit table or Redis for post-incident analysis

Do this before IP binding (item 8) — you need evidence before you start hard-failing legitimate users.

**Files:**
- `backend/user_progress/views.py` — `_handle_stream_request()`, PostHog capture call

---

### 6. HIGH — Enforce concurrent stream limits via playback leases

**Problem:** `concurrent_stream_limit = 3` is configured in `cloudflare_settings.py:48` and `bunny_settings.py:84` but never checked. Dead code.

**Fix — use playback leases, not URL hash tracking:**

Tracking issued URLs penalizes refreshes and retries more than actual concurrency. Better model:

- Issue a **playback lease ID** with each grant
- Store active leases per user in Redis:
  ```
  Key: playback_leases:{user_id}
  Hash fields: {lease_id} → JSON{user_id, episode_id, device_id, session_id, issued_at, expires_at}
  ```
- Lease is created on grant, refreshed on re-grant/refresh, expires with the signed URL
- Before granting, count non-expired leases. If count >= limit, reject with 429
- Same episode + same device = lease renewal (not new lease)
- Different episode or different device = new lease against the limit

This limits concurrent **playback sessions**, not raw signed URL issuance.

**Files:**
- `backend/user_progress/views.py` — `_handle_stream_request()`
- New utility: `backend/user_progress/playback_lease.py`

---

### 7. MEDIUM — Move App Attest key to secure storage

**Problem:** iOS App Attest key ID stored in AsyncStorage (`appIntegrity.ts:151`), which is not encrypted or hardware-backed.

**Fix:**
- Replace `AsyncStorage.setItem(STORAGE_KEYS.IOS_KEY_ID, keyId)` with `SecureStore.setItemAsync()`
- Use `expo-secure-store` which maps to iOS Keychain and Android Keystore

Easy hardening, do early. Not because it fixes streaming abuse — it doesn't. Because security plumbing should not be internally inconsistent.

**Files:**
- `frontend/src/services/appIntegrity.ts` — `_initializeIOS()`, `_getIOSIntegrityToken()`, `reset()`

---

### 8. DROPPED — IP binding to signed URLs

**Decision: Not implementing.** `replaceAsync()` flushes the player buffer, which means an IP-change-triggered refresh would destroy prefetched/pre-warmed video data (the N+1 prefetch strategy is a core UX optimization). The cost to user experience outweighs the security gain, especially for short-form content on mobile where IP churn is frequent.

IP logging (item 5) still provides investigative value without the playback disruption.

---

### 9. MEDIUM — Use Bunny `limit` param for server-side bandwidth capping

**Problem:** Quality selection is entirely client-side — Cloudflare uses `clientBandwidthHint`, Bunny uses filename swapping (`playlist.m3u8` ↔ `play_720p.mp4`). A hooked client can ignore the quality picker and pull max bitrate regardless. More importantly, data saver users have no server-side enforcement — they rely on client-side quality selection which can be bypassed or buggy.

Bunny's `limit` parameter (kB/s bandwidth cap baked into the signed URL) is supported in `bunny_stream_utils.py:359` but **never passed** from the stream view.

**Fix:**
- Accept user's quality preference or data saver setting in the stream request
- Map quality to a bandwidth cap using existing `QUALITY_BANDWIDTH_MAP`:
  - 240p → 38 kB/s (300 kbps)
  - 360p → 88 kB/s (700 kbps)
  - 480p → 188 kB/s (1500 kbps)
  - 720p → 375 kB/s (3000 kbps)
  - 1080p → 750 kB/s (6000 kbps)
  - auto / no preference → no limit
- Pass `limit=<kBps>` to `BunnyStreamClient.create_signed_url()` when data saver is active or a specific quality is selected
- This enforces the cap at CDN level — client can't circumvent it

**Benefits beyond security:**
- Protects data saver users from buggy client-side quality logic
- Reduces CDN egress costs for bandwidth-constrained users
- Server-enforced bandwidth cap when data saver is active

**Files:**
- `backend/user_progress/views.py` — `_create_bunny_stream_url_with_video_id()` — pass `limit` kwarg
- `backend/user_progress/serializers.py` — accept `quality_preference` or `data_saver` in request
- `frontend/src/api/video.ts` — send quality/data-saver preference in stream request
- `frontend/src/hooks/useVideoCache.ts` — include preference in stream request

---

### 10. MEDIUM — Tighten rate limits

**Problem:** 120/min per user on stream URL generation. An attacker can farm ~3,600 signed URLs/hour.

**Fix:**
- Reduce to 30/min (one every 2 seconds — more than enough for legitimate use)
- Add per-episode rate limit: 5/min per (user, episode) pair
- Consider sliding window instead of fixed window

**Files:**
- `backend/core/settings.py` — `DEFAULT_THROTTLE_RATES`
- `backend/user_progress/views.py` — `VideoAccessThrottle`

---

### 11. LOW — Cross-device abuse detection

**Problem:** No tracking of URL usage across devices/IPs. A shared account can farm URLs to redistribute.

**Fix (long-term):**
- Fingerprint devices at stream request time (device model + OS version + app version)
- Store `(user_id, device_fingerprint, ip, timestamp)` per stream grant
- Alert when a single user has > N distinct devices/IPs in a time window
- Consider WebSocket heartbeat during playback for real-time concurrent detection

**Files:**
- New module: `backend/user_progress/abuse_detection.py`
- `backend/user_progress/views.py` — instrument stream grants
- Frontend: pass device info in stream request body

---

## Recommended Implementation Order

1. **Items 1 + 5** — Server nonce + IP logging (foundation for everything else)
2. **Item 2** — Playback attestation binding (core trust fix)
3. **Item 4** — Kill `ip_restricted` lie (trivial)
4. **Item 6** — Concurrent lease enforcement (blocks account sharing abuse)
5. **Item 9** — Bunny `limit` for data saver / quality enforcement (backend + frontend)
6. **Items 7, 10** — SecureStore migration + tighter rate limits (easy hardening)
7. **Item 11** — Cross-device anomaly detection (longer-term project)
