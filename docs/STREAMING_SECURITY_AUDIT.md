# Streaming Security Audit

**Date:** 2026-03-26
**Scope:** Video streaming MITM protection, attestation binding, signed URL security, abuse controls

---

## 1. ATTESTATION BINDING — CRITICAL GAPS

### Is every playback grant tied to a fresh server nonce/challenge?

**NO.** This is the single biggest gap.

Attestation is implemented and used for **authentication only** (OTP verification at `auth_viewset.py:720` and token refresh at `auth_viewset.py:1298`). The streaming endpoint `EpisodeVideoStreamView` at `backend/user_progress/views.py:265` has **zero attestation checks**. The entire streaming flow relies solely on JWT auth (`IsAuthenticated`).

**The attestation infrastructure exists but is completely disconnected from playback grants.**

### Is the nonce single-use and short-lived?

**NO nonce exists in the streaming flow.** In the auth flow, the "challenge" is constructed client-side via `AppIntegrityService.createActionChallenge()` at `frontend/src/services/appIntegrity.ts:376`:

```typescript
static createActionChallenge(action: string, userId?: string, timestamp?: number): string {
    const ts = timestamp || Date.now();
    const base = `${action}:${userId || 'anonymous'}:${ts}`;
    let hash = 0;
    for (let i = 0; i < base.length; i++) {
      const char = base.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return `${Math.abs(hash).toString(16)}:${ts}`;
}
```

**Three problems:**
1. Challenge is **client-generated**, not server-generated — attacker can pick any challenge
2. Uses a **32-bit non-cryptographic hash** — trivially brute-forceable
3. **Not single-use** — no server-side tracking of consumed nonces

### Is the attestation bound to the exact action (user, video, session, device)?

**Partially for auth, not at all for streaming.** The auth challenge includes `auth:{phone}:{verificationId}` (server-side at `auth_viewset.py:763`), which is better — but there's no equivalent for playback. No device ID, no session ID, no video ID in any attestation binding.

**Verdict: FAIL.** Attestation is checked but **not bound to playback requests**.

---

## 2. SIGNED BUNNY URL ISSUANCE

### Are signed URLs minted only by your backend?

**YES.** `BunnyStreamClient.create_signed_url()` at `backend/contents/bunny_stream_utils.py:285` runs server-side only. The `security_key` never leaves the backend. Cloudflare tokens are also server-generated via `create_signed_token()` using RSA private keys.

### Are they very short-lived?

**Not short enough.** Current configuration:
- Default: **1800s (30 min)**
- With video duration: `min(video_duration + 600, 3600)` — a 5-min short gets a **15-min** URL, a 50-min video gets **60 min**
- Max cap: **3600s (1 hour)**

For short-form content, 30 minutes is excessive. A 2-3 minute short gets a 30-minute token.

### Are they scoped as tightly as Bunny allows?

**NO.** In `_create_bunny_stream_url_with_video_id()` at `views.py:719`:

```python
client.create_signed_url(
    video_id=video_id,
    expires_in=expires_in,
    downloadable=False,
)
```

Bunny supports these scoping features that are **NOT being used**:
- `remote_ip` — **not passed** (despite `ip_restricted: True` in the response at line 494 — that's a hardcoded lie)
- `token_countries` — not used
- `token_countries_blocked` — not used

**Manifest vs segment signing scope — VERIFIED:**

Bunny Stream path-based tokens with `token_path=/{video_id}/` protect **all sub-resources** under that path: master playlist, quality variant playlists, all `.ts` segment chunks, and thumbnails. From Bunny docs: *"you'll need to use the path style tokens when protecting a HLS stream to ensure we protect the TS files too."* The codebase correctly uses path-based tokens (not query-parameter tokens, which don't reliably protect segments since HLS players may strip query params from segment requests). This means **TTL reduction is fully effective** — when the token expires, all segment fetches fail too.

**Verdict: PARTIAL PASS.** Backend-only minting is correct. Segment protection is solid. TTLs are too long for short-form content. IP binding is available but unused.

---

## 3. REPLAY RESISTANCE

### Can the same attestation result be reused?

**Yes, trivially.** Attestation isn't checked on stream endpoints. Even for auth, the challenge is client-generated with no server-side nonce store, so the same attestation token could be replayed within its validity window.

### Can a captured signed URL be replayed from another device/session?

**YES.** Signed URLs have:
- No IP binding (despite `remote_ip` being supported by Bunny)
- No device/session binding
- No user-agent binding
- 30-minute validity

A captured URL works from any device, any IP, any client for the full TTL.

**Verdict: FAIL.** No replay resistance beyond time-based expiry.

---

## 4. CLIENT TRUST ASSUMPTIONS

1. **Stream URL caching (`useVideoCache.ts`)**: Signed URL stored in module-level `Map` (in-memory), accessible to any code in the app process. The 5-minute refresh buffer is client-enforced — a hooked client can ignore it.

2. **`ip_restricted: True` response field** (`views.py:494`): Hardcoded lie. No actual IP restriction applied. If any client-side logic trusts this flag, it's wrong.

3. **Quality selection is client-side**: Client appends `?clientBandwidthHint=<Mbps>` or swaps filenames. A client can request maximum quality regardless of entitlement tier.

4. **`downloadable=False` enforcement**: Enforced in the signed token, but HLS segments are fetched over HTTPS. A hooked client can save segments despite the flag.

5. **PostHog view tracking**: `video_stream_requested` fires at URL generation (`views.py:517`), not at actual playback. Bots farming URLs get counted as views.

**Verdict: MODERATE RISK.** Main trust assumption: "anyone with a valid JWT can farm stream URLs without device/app verification."

---

## 5. OFFLINE / CACHING PATH

### Plaintext segments stored anywhere?

**No deliberate offline storage.** No `FileSystem.downloadAsync`, no `cacheDirectory` usage for video content, no offline playback feature. Stream URLs stored only in an in-memory `Map`.

**However:** Native HLS players (AVPlayer on iOS, ExoPlayer on Android) cache segments in internal buffers and potentially OS HTTP cache. This is standard behavior outside direct control.

### Keys wrapped in OS-backed storage?

**N/A for content** (no DRM, no content decryption keys). The iOS App Attest key ID is stored in **AsyncStorage** (`appIntegrity.ts:151`) — NOT OS-backed secure storage (Keychain). Should use `expo-secure-store`.

### Full reusable media file on disk?

Not intentionally. HLS streaming means segments are fetched individually. Without DRM, any segment transiting HTTP can be captured.

**Verdict: LOW RISK (no offline feature), but App Attest key stored insecurely.**

---

## 6. ABUSE CONTROLS

### Concurrent stream limits

**CONFIGURED BUT NOT ENFORCED.** Both `cloudflare_settings.py:48` and `bunny_settings.py:84` define `concurrent_stream_limit = 3`. There is **zero enforcement code** in `_create_provider_stream_url()` or anywhere in streaming views. No database tracking of active streams. No Redis counter. The config values are dead code.

### Abnormal token issuance

**Rate limit exists but is generous.** `VideoAccessThrottle` at `views.py:259` allows **120 requests/min per user** (2 stream URLs/second). An attacker can farm ~3,600 signed URLs/hour from a single account.

No anomaly detection on: burst patterns, geographic impossibility, device fingerprint changes.

### Same token used across multiple IPs/devices

**Not tracked.** No IP logging at URL generation. No mechanism to detect URL consumption from a different IP than the requester.

### Rate limits on playback grant endpoints

120/min on stream generation, 120/min on playback metadata. Episode unlock at 10/min. No per-video or per-session rate limiting.

**Verdict: FAIL.** Concurrent limits are dead code. Rate limits too permissive. No cross-device/IP abuse detection.

---

## 7. OBSERVABILITY

| Question | Logged? | Where |
|----------|---------|-------|
| Who requested playback? | YES | `views.py:398` (deny), PostHog (success) |
| Which attestation verdict? | **NO** (not applicable to streaming) | Only for auth at `auth_viewset.py:771` |
| Which nonce? | **NO** (none exists) | — |
| Which URL expiry? | YES | `safe_duration` in PostHog event (`views.py:527`) |
| Which device/session? | PARTIAL | `user_agent` captured, no device ID, no session ID |
| Which video? | YES | Episode ID in PostHog + logger |
| Which IP? | **NO** | `request.META['REMOTE_ADDR']` never extracted |
| Request timing? | YES | Execution time logged (`views.py:308`) |

**Verdict: PARTIAL.** Can trace *who* and *what* but not *from where* or *with what device*. No attestation audit trail for streaming.

---

## Important Framing

Attestation + nonce + short TTLs make farming, replay, and basic network MITM **much more expensive and mostly impractical**. They do **not** make the client trustworthy after a grant is issued. Once a legitimate app on a legitimate device receives a signed URL, the content can still be captured by a compromised client (Frida hooks, screen recording, HDMI capture).

The real enemy after these fixes shifts from "network MITM" to "valid but malicious clients" — and that's a fundamentally different (and harder) problem that requires DRM-grade solutions.
