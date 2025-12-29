# TUS Resumable Upload Implementation Plan

> **Date**: December 26, 2025  
> **Status**: ✅ IMPLEMENTED  
> **Priority**: High - Fixes upload blocking issues

---

## Problem Statement

### Current Issues

1. **Worker Blocking**: Each upload request blocks a Gunicorn worker for the duration of the Cloudflare API call
2. **No Resume**: If upload fails at 90%, users must restart from 0%
3. **Large File Failures**: Files >200MB can timeout or fail
4. **No Chunking**: Entire file sent in single HTTP request
5. **No Retry Logic**: Transient network errors cause complete failure

### Impact

- CMS becomes unresponsive when uploading videos
- Mobile app users can't access API during uploads
- Content managers frustrated with failed uploads

---

## Solution: TUS Protocol

TUS (Tus Upload Server) is a resumable upload protocol that:
- Uploads files in chunks (50MB each)
- Automatically resumes on failure
- Built-in retry logic
- Handles any file size

---

## Architecture

### Current Flow (Problematic)

```
┌─────────────┐     ┌──────────────┐     ┌────────────────┐
│   CMS       │────▶│   Django     │────▶│   Cloudflare   │
│  (Browser)  │     │  (Blocked!)  │     │   Stream API   │
└─────────────┘     └──────────────┘     └────────────────┘
                           │
                           ▼
                    Worker blocked
                    during API call
                    (~200-500ms)
```

### New Flow (TUS)

```
┌─────────────┐     ┌──────────────┐     ┌────────────────┐
│   CMS       │────▶│   Django     │────▶│   Cloudflare   │
│  (Browser)  │     │  (Fast ~50ms)│     │   Stream API   │
└─────────────┘     └──────────────┘     └────────────────┘
       │                   │                      │
       │            Returns upload URL      Creates video ID
       │            + video ID              + one-time URL
       │                   │                      │
       ▼                   ▼                      │
┌─────────────┐                                   │
│   TUS.js    │───────────────────────────────────┘
│  (Chunks)   │    Direct upload to Cloudflare
└─────────────┘    (bypasses Django completely)
       │
       ├── Chunk 1 (50MB) ──▶ Cloudflare
       ├── Chunk 2 (50MB) ──▶ Cloudflare
       ├── Chunk 3 (50MB) ──▶ Cloudflare
       └── ... (resume if failed)
```

---

## Implementation Tasks

### Phase 1: Backend Changes (Low Effort)

#### Task 1.1: Keep Existing Direct Upload Endpoint
**File**: `backend/admin_dashboard/api_views.py`  
**Change**: None needed - existing `upload_cloudflare_video()` already returns one-time upload URL

The current endpoint already:
- Creates a Direct Creator Upload URL
- Returns `upload_url` (one-time TUS-compatible URL)
- Returns `video_id` (known before upload starts)
- Saves video ID to episode

**No backend changes required!**

---

### Phase 2: Frontend Changes (Medium Effort)

#### Task 2.1: Add tus-js-client Library
**File**: `backend/admin_dashboard/templates/admin_dashboard/base.html` or inline  
**Change**: Add CDN script

```html
<script src="https://cdn.jsdelivr.net/npm/tus-js-client@4.1.0/dist/tus.min.js"></script>
```

#### Task 2.2: Update Upload Function
**File**: `backend/admin_dashboard/templates/admin_dashboard/episode_video_management.html`  
**Change**: Replace XHR upload with TUS client

**Current Code (Lines 950-1025):**
```javascript
function uploadToCloudflare(file) {
    // ... XHR-based upload
    const xhr = new XMLHttpRequest();
    // ...
    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
}
```

**New Code:**
```javascript
function uploadToCloudflare(file) {
    if (!file) return;
    
    const progressDiv = document.getElementById('cloudflare-upload-progress');
    const progressBar = document.getElementById('cloudflare-progress-bar');
    const progressText = document.getElementById('cloudflare-progress-text');
    
    progressDiv.style.display = 'block';
    progressText.textContent = 'Preparing upload...';
    
    // Step 1: Get upload URL from backend (same endpoint, returns TUS-compatible URL)
    fetch(`/dashboard/api/episodes/${EPISODE_ID}/upload-cloudflare/`, {
        method: 'POST',
        headers: { 'X-CSRFToken': CSRF_TOKEN }
    })
    .then(response => response.json())
    .then(data => {
        if (!data.success) {
            throw new Error(data.error || 'Failed to get upload URL');
        }
        
        progressText.textContent = 'Starting upload...';
        
        // Step 2: Upload using TUS protocol
        const upload = new tus.Upload(file, {
            endpoint: data.upload_url,  // One-time URL from Direct Creator Upload
            chunkSize: 50 * 1024 * 1024,  // 50 MB chunks (Cloudflare recommended)
            retryDelays: [0, 3000, 5000, 10000, 20000],  // Retry on failure
            metadata: {
                filename: file.name,
                filetype: file.type
            },
            onError: function(error) {
                console.error('TUS upload failed:', error);
                showNotification('Upload failed: ' + error.message, 'error');
                progressDiv.style.display = 'none';
            },
            onProgress: function(bytesUploaded, bytesTotal) {
                const percentage = ((bytesUploaded / bytesTotal) * 100).toFixed(1);
                progressBar.style.width = percentage + '%';
                progressBar.textContent = Math.round(percentage) + '%';
                progressText.textContent = `Uploading... ${percentage}% (${formatBytes(bytesUploaded)} / ${formatBytes(bytesTotal)})`;
            },
            onSuccess: function() {
                progressText.textContent = 'Upload complete! Processing video...';
                progressBar.style.width = '100%';
                progressBar.textContent = '100%';
                showNotification('Upload successful! Video is being processed.', 'success');
                
                // Start polling for status (video ID already saved by backend)
                pollCloudflareStatus();
            }
        });
        
        // Start upload
        upload.start();
    })
    .catch(error => {
        console.error('Upload error:', error);
        showNotification('Error: ' + error.message, 'error');
        progressDiv.style.display = 'none';
    });
}

// Helper function for displaying file sizes
function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
```

#### Task 2.3: Update Language-Specific Upload Function
**File**: `backend/admin_dashboard/templates/admin_dashboard/episode_video_management.html`  
**Change**: Similar TUS update for `uploadCloudflareLanguageTrack()` function

---

### Phase 3: Testing

#### Test Cases

| Test | Description | Expected Result |
|------|-------------|-----------------|
| Small file (<50MB) | Upload completes in single chunk | ✅ Success |
| Medium file (200MB) | Upload in 4 chunks | ✅ Success |
| Large file (1GB+) | Upload in 20+ chunks | ✅ Success |
| Network interruption | Disconnect during upload | Resume from last chunk |
| Multiple uploads | Upload 3 videos simultaneously | All complete, no blocking |
| CMS/App concurrent | Upload while app users browse | App remains responsive |

---

## Files to Modify

| File | Change Type | Effort |
|------|-------------|--------|
| `episode_video_management.html` | Update JS upload function | Medium |
| `base.html` or inline | Add tus-js-client CDN | Low |

---

## Rollback Plan

If issues occur:
1. Remove tus-js-client script
2. Revert `uploadToCloudflare()` function to XHR version
3. No backend changes to revert

---

## Timeline

| Phase | Duration | Dependencies |
|-------|----------|--------------|
| Phase 1: Backend | 0 hours | None (already done) |
| Phase 2: Frontend | 2 hours | None |
| Phase 3: Testing | 1 hour | Phase 2 |

**Total Estimated Time**: 3 hours

---

## Success Metrics

| Metric | Before | After |
|--------|--------|-------|
| Max concurrent uploads | 1-2 | 10+ |
| Upload failure rate | High for >200MB | Near zero |
| Resume capability | None | Full |
| Worker blocking | Yes | No |

---

## Security Considerations

### ✅ No Token Exposure
- Using Direct Creator Upload URL (one-time, pre-authenticated)
- No API token sent to frontend
- Video ID generated server-side before upload

### ✅ Existing Security Maintained
- `@login_required` decorator
- `@requires_content_manager` permission
- CSRF protection on initial request

---

## Approval

- [ ] Backend Lead Review
- [ ] Frontend Lead Review
- [ ] Security Review
- [ ] Ready for Implementation

---

## Next Steps

1. Review this plan
2. Approve changes
3. Implement Phase 2 (frontend only)
4. Test with various file sizes
5. Deploy to staging
6. Monitor upload success rates
7. Deploy to production
