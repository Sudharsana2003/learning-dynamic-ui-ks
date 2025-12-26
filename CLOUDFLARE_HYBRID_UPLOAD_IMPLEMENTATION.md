# Cloudflare Hybrid Upload Implementation

## Overview

This document describes the implementation of a hybrid video upload system for Cloudflare Stream in the Kadhai Shorts CMS. The system resolves concurrent upload blocking issues and supports both small and large file uploads using appropriate protocols.

---

## Problem Statement

### Original Issue
When uploading videos from CMS to Cloudflare Stream, only one upload could proceed at a time. Other users were blocked from accessing the CMS or app during uploads.

### Root Cause Analysis
1. **Worker Blocking**: Django/Gunicorn workers were being tied up during synchronous upload operations
2. **No Resumable Support**: Basic uploads had no resume capability for large files
3. **Server-Side Bottleneck**: All video data was being proxied through the Django backend

### Solution
Implement a **client-side hybrid upload system** that:
- Uploads directly from browser to Cloudflare (bypasses Django for file data)
- Uses **Basic Upload** for files ≤200MB (simpler, faster)
- Uses **TUS Resumable Upload** for files >200MB (chunked, resumable)

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                           CMS Browser                                 │
├───────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  1. Select File                                                       │
│       ↓                                                               │
│  2. Check File Size                                                   │
│       ↓                                                               │
│  ┌─────────────────────────────────────────────────────────────┐     │
│  │              File Size ≤ 200MB?                              │     │
│  └─────────────────────────────────────────────────────────────┘     │
│       │                                    │                          │
│      YES                                  NO                          │
│       ↓                                    ↓                          │
│  ┌──────────────┐                  ┌───────────────┐                 │
│  │ Basic Upload │                  │  TUS Upload   │                 │
│  │   (XHR POST) │                  │  (Chunked)    │                 │
│  └──────────────┘                  └───────────────┘                 │
│       │                                    │                          │
│       └────────────────┬───────────────────┘                         │
│                        ↓                                              │
│  3. Request Upload URL from Backend                                   │
│       ↓                                                               │
│  4. Backend creates Cloudflare endpoint                               │
│       ↓                                                               │
│  5. Browser uploads directly to Cloudflare                            │
│       ↓                                                               │
│  6. Poll for processing status                                        │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

---

## Implementation Details

### 1. Backend Changes

#### File: `backend/contents/cloudflare_utils.py`

**New Method: `create_tus_upload()`**

Creates a TUS-compatible resumable upload endpoint for large video files.

```python
def create_tus_upload(self, file_size: int, **kwargs) -> CloudflareResponse:
    """
    Creates a TUS-compatible resumable upload endpoint for large video files.
    
    Parameters:
    - file_size: int - Size of the file in bytes (required for TUS)
    - max_duration_seconds: int - Maximum video duration (default from config)
    - require_signed_urls: bool - Whether viewing requires signed URLs (default: True)
    
    Returns:
        CloudflareResponse containing 'uid' (video ID) and 'tusEndpoint' (TUS upload URL)
    """
```

**Key Implementation Details:**
- Uses Cloudflare TUS endpoint: `https://api.cloudflare.com/client/v4/accounts/{account_id}/stream?direct_user=true`
- Required headers: `Tus-Resumable: 1.0.0`, `Upload-Length`, `Upload-Metadata`
- Returns TUS endpoint URL in `Location` response header
- **Critical Fix**: Strips `?tusv2=true` query parameter from video ID to prevent JWT token issues

```python
# Extract video ID from TUS endpoint URL
# Format: https://api.cloudflare.com/.../stream/{video_id}?tusv2=true
# Must strip query parameters to get clean video ID
video_id_with_params = tus_endpoint.rstrip('/').split('/')[-1]
video_id = video_id_with_params.split('?')[0]  # Remove query params
```

#### File: `backend/admin_dashboard/api_views.py`

**Modified Endpoints:**

1. `upload_cloudflare_video()` - Main episode uploads
2. `upload_cloudflare_language_video()` - Language track uploads

Both endpoints now accept:
```json
{
    "file_size": 737578001,
    "use_basic": true
}
```

**Logic:**
- `use_basic=True` → Calls `create_direct_upload()` for basic upload URL
- `use_basic=False` → Calls `create_tus_upload()` for TUS endpoint

### 2. Frontend Changes

#### File: `backend/admin_dashboard/templates/admin_dashboard/episode_video_management.html`

**New Dependencies:**
```html
<!-- TUS Resumable Upload Client for Cloudflare Stream -->
<script src="https://cdn.jsdelivr.net/npm/tus-js-client@4.1.0/dist/tus.min.js"></script>
```

**Constants:**
```javascript
const CLOUDFLARE_BASIC_UPLOAD_LIMIT = 200 * 1024 * 1024; // 200 MB
```

**New Functions:**

| Function | Purpose |
|----------|---------|
| `uploadToCloudflare(file)` | Dispatcher - chooses upload method based on file size |
| `uploadToCloudflareBasic(file, ...)` | XHR FormData upload for files ≤200MB |
| `uploadToCloudfareTUS(file, ...)` | TUS chunked upload for files >200MB |
| `uploadTrackToCloudflare(trackId, languageName)` | Dispatcher for language tracks |
| `uploadTrackToCloudflareBasic(file, ...)` | Basic upload for language tracks |
| `uploadTrackToCloudfareTUS(file, ...)` | TUS upload for language tracks |
| `formatBytes(bytes)` | Helper to display file sizes (e.g., "703.4 MB") |

**TUS Configuration:**
```javascript
const upload = new tus.Upload(file, {
    endpoint: data.upload_url,
    chunkSize: 50 * 1024 * 1024,  // 50 MB chunks
    retryDelays: [0, 3000, 5000, 10000, 20000],
    metadata: {
        filename: file.name,
        filetype: file.type || 'video/mp4'
    },
    onProgress: function(bytesUploaded, bytesTotal) { ... },
    onSuccess: function() { ... },
    onError: function(error) { ... }
});
```

---

## TUS Protocol Requirements

Cloudflare's TUS v2 implementation has specific requirements:

| Requirement | Value | Notes |
|-------------|-------|-------|
| Minimum chunk size | 5 MB (5,242,880 bytes) | Smaller chunks rejected |
| Maximum chunk size | 200 MB | Larger chunks rejected |
| Chunk alignment | 256 KiB (262,144 bytes) | All chunks must be multiple of 256 KiB |
| Final chunk | Exempt from alignment | Only when there are multiple chunks |
| Recommended chunk size | 50 MB | Balance between reliability and speed |

### Important Limitation

**Files >200MB that are not 256 KiB aligned may fail TUS upload.**

Example: A 737,578,001 byte file
- 737,578,001 ÷ 262,144 = 2813.9... (not a whole number)
- This file size is NOT 256 KiB aligned
- If upload succeeds, it's because Cloudflare allows the final chunk to be unaligned

**Workaround for problematic files:** Use URL Import feature instead of direct upload.

---

## Bug Fixes During Implementation

### 1. KeyError: 'upload_url'

**Problem:** TUS response uses `uploadURL` (camelCase), not `upload_url`

**Fix:** Changed response key access:
```python
upload_url = response.data['uploadURL']  # Not 'upload_url'
```

### 2. Video ID Contains Query Parameters

**Problem:** TUS endpoint URL contains `?tusv2=true`, which was being stored as part of video ID

**Symptoms:**
- Video ID stored as: `e4da852684c5e913ec8f779801e69854?tusv2=true`
- JWT token had invalid subject
- Preview playback returned 404

**Fix:** Strip query parameters when extracting video ID:
```python
video_id_with_params = tus_endpoint.rstrip('/').split('/')[-1]
video_id = video_id_with_params.split('?')[0]
```

### 3. File Picker Not Opening

**Problem:** Language track upload button click didn't open file dialog

**Fix:** Added missing `fileInput.click()` call:
```javascript
fileInput.onchange = function() { ... };
fileInput.click();  // This was missing
```

---

## Commit History

| Commit | Description |
|--------|-------------|
| `d26feea` | Initial TUS implementation |
| `82c0254` | Implement TUS resumable upload protocol |
| `dfefb84` | Fix upload URL key (uploadURL vs upload_url) |
| `9afc2a5` | Reduce chunk size to 5 MB (testing) |
| `c56c697` | Increase chunk size to 50 MB (final) |
| `74cb7cb` | Implement hybrid upload method based on file size |
| `e11f22b` | Fix file picker dialog trigger |
| `2d625d1` | Fix video ID extraction (remove query params) |

---

## Testing

### Test Cases

1. **Small File Upload (≤200MB)**
   - Uses basic XHR upload
   - No chunk alignment issues
   - Faster for small files

2. **Large File Upload (>200MB)**
   - Uses TUS resumable upload
   - Chunked at 50MB intervals
   - Resume capability on network failure

3. **Multi-Language Upload**
   - Each language track uploads independently
   - Concurrent uploads supported
   - Progress tracked per language

4. **Preview Playback**
   - JWT token generated with clean video ID
   - Cloudflare Stream embed works correctly

### Verification Steps

1. Upload a small file (<200MB) - should use basic upload
2. Upload a large file (>200MB) - should use TUS upload
3. Check server logs for correct video ID (no `?tusv2=true`)
4. Verify preview playback works after processing
5. Test concurrent uploads from multiple tabs

---

## Files Modified

```
backend/contents/cloudflare_utils.py               +83 lines (create_tus_upload method)
backend/admin_dashboard/api_views.py               +85 lines (hybrid upload logic)
backend/admin_dashboard/templates/.../episode_video_management.html  +428 lines (frontend upload functions)
azure-backend-dev-deploy.yml                       +2 lines (branch trigger)
TUS_UPLOAD_IMPLEMENTATION_PLAN.md                  +291 lines (planning document)
```

---

## References

- [Cloudflare Stream Direct Creator Uploads](https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/)
- [Cloudflare TUS Protocol Support](https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/#resumable-uploads-with-tus-for-large-videos)
- [TUS Protocol Specification](https://tus.io/protocols/resumable-upload.html)
- [tus-js-client Documentation](https://github.com/tus/tus-js-client)

---

## Future Improvements

1. **Automatic Retry on 256 KiB Alignment Failure**
   - Detect alignment error and fall back to URL Import
   
2. **Upload Queue**
   - Allow queuing multiple files for sequential upload
   
3. **Resume from Page Reload**
   - Store upload state in localStorage for true resume capability

4. **Progress Persistence**
   - Show upload history and allow retry of failed uploads
