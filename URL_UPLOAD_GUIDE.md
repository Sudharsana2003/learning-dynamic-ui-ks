# URL Upload Feature Guide

## Overview

The URL upload feature allows uploading videos to Cloudflare Stream by providing a public URL instead of uploading a file directly. This is ideal for:

- **Large files** stored in cloud services (Google Drive, Dropbox, etc.)
- **Avoiding browser limitations** on file size and upload timeouts
- **Direct transfers** between cloud services (Cloudflare downloads directly)
- **No local storage needed** - bypasses the need to download files locally first

## How It Works

1. **User provides URL**: Enter a publicly accessible URL to a video file
2. **Backend validates**: Django validates the URL and sends it to Cloudflare
3. **Cloudflare downloads**: Cloudflare Stream fetches the video from the URL
4. **Processing begins**: Once downloaded, video processing starts automatically
5. **Status updates**: Poll for status changes (queued → downloading → processing → ready)

## Architecture

### Three-Layer Implementation

```
Frontend (episode_detail.html)
    ↓ POST with video_url
Django View (admin_dashboard/views.py)
    ↓ Calls CloudflareStreamClient
Cloudflare API (contents/cloudflare_utils.py)
    ↓ POST to /stream/copy endpoint
Cloudflare Stream
```

### File Locations

1. **Frontend UI**: `backend/admin_dashboard/templates/admin_dashboard/episode_detail.html`
   - Input field for URL entry
   - JavaScript function `uploadFromUrl()` for form handling
   - Progress tracking and status updates

2. **Django View**: `backend/admin_dashboard/views.py`
   - `upload_from_url(request, episode_id)` endpoint
   - Accepts POST with `video_url` parameter
   - Updates episode with returned video ID

3. **Cloudflare Integration**: `backend/contents/cloudflare_utils.py`
   - `CloudflareStreamClient.upload_from_url()` method
   - Makes POST to `/client/v4/accounts/{account_id}/stream/copy`
   - Returns CloudflareResponse with video_id

4. **URL Routing**: `backend/admin_dashboard/urls.py`
   - Route: `/dashboard/episodes/<episode_id>/upload-from-url/`

## Usage

### Via Admin Dashboard

1. Navigate to episode detail page
2. Locate "Upload from URL" section
3. Enter public video URL (e.g., Google Drive share link)
4. Click "Import from URL"
5. Wait for Cloudflare to download and process

### Via Test Script

```bash
cd backend
python test_url_upload.py --url "https://example.com/video.mp4" --episode-id 123
```

### Google Drive URLs

Google Drive URLs must be converted to direct download format:

**Share Link** (won't work):
```
https://drive.google.com/file/d/FILE_ID/view?usp=sharing
```

**Direct Download URL** (will work):
```
https://drive.google.com/uc?id=FILE_ID&export=download
```

**Steps to get Google Drive direct URL**:
1. Upload video to Google Drive
2. Right-click → Share → Change to "Anyone with the link"
3. Copy the link
4. Extract the `FILE_ID` from the link
5. Use format: `https://drive.google.com/uc?id=FILE_ID&export=download`

### Dropbox URLs

Dropbox URLs need `dl=1` parameter:

```
https://www.dropbox.com/s/FILE_ID/video.mp4?dl=1
```

## API Reference

### Endpoint

```
POST /dashboard/episodes/<episode_id>/upload-from-url/
```

### Request Body

```json
{
    "video_url": "https://example.com/video.mp4"
}
```

### Success Response (200)

```json
{
    "success": true,
    "video_id": "abc123def456",
    "status": "queued",
    "message": "Video upload from URL initiated. Cloudflare is downloading the video.",
    "recommended_for": "Large files from cloud storage (any size)"
}
```

### Error Response (400/500)

```json
{
    "success": false,
    "error": "Video URL is required"
}
```

## Cloudflare API Details

### Endpoint Used

```
POST https://api.cloudflare.com/client/v4/accounts/{account_id}/stream/copy
```

### Request Payload

```json
{
    "url": "https://example.com/video.mp4",
    "meta": {
        "episode_id": "123",
        "episode_number": "5",
        "show_id": "456",
        "show_title": "Example Show",
        "source": "url_upload",
        "source_url": "https://example.com/video.mp4"
    },
    "requireSignedURLs": true
}
```

### Response

```json
{
    "success": true,
    "result": {
        "uid": "abc123def456",
        "status": {
            "state": "queued"
        }
    }
}
```

## Status Flow

1. **queued**: Upload request received, waiting to start download
2. **downloading**: Cloudflare is downloading from the URL
3. **processing**: Video downloaded, now being processed (transcoding, etc.)
4. **ready**: Video ready for streaming
5. **error**: Failed at some stage (check Cloudflare dashboard for details)

## Limitations & Considerations

### URL Requirements
- ✅ Must be publicly accessible (no authentication)
- ✅ Must be a direct link to the video file
- ✅ Must have proper CORS headers
- ❌ Cannot be behind a login wall
- ❌ Cannot be rate-limited or require special headers

### File Size
- ✅ **No size limit** (handled by Cloudflare)
- ✅ Works with multi-GB files
- ✅ Better than direct upload for files >200MB
- ✅ Better than TUS for files on other cloud services

### Performance
- **Download speed**: Depends on source server bandwidth
- **Processing time**: Same as regular uploads (depends on video length/quality)
- **Asynchronous**: Returns immediately, processing happens in background

### Error Handling
- Invalid URL format: Validated in frontend and backend
- Inaccessible URL: Cloudflare returns error after timeout
- Download failure: Check Cloudflare dashboard for specific error
- Processing failure: Standard video processing errors apply

## Comparison: Upload Methods

| Method | Best For | Size Limit | Browser Required |
|--------|----------|------------|------------------|
| **Direct Upload** | Small files (<200MB) | ~200-300MB | Yes |
| **TUS Resumable** | Large local files | Unlimited | No (backend script) |
| **URL Import** | Cloud storage files | Unlimited | Yes (for form) |

## Troubleshooting

### "Upload failed" error
- Verify URL is publicly accessible
- Check URL doesn't require authentication
- Ensure URL is a direct link to video file
- Test URL in browser (should download, not redirect)

### Video stuck in "queued" status
- URL might be inaccessible to Cloudflare servers
- Source server might have rate limits
- Check Cloudflare dashboard for detailed logs

### Google Drive "Access Denied"
- Ensure file sharing is set to "Anyone with the link"
- Use direct download URL format (`uc?id=...`)
- Large files may require extra parameters

### Processing takes too long
- Normal for large files (hours for multi-GB videos)
- Check Cloudflare dashboard for actual progress
- Verify source URL has good bandwidth

## Security Considerations

### Authentication
- No API token exposed to frontend
- All Cloudflare API calls happen backend-only
- CSRF protection via Django tokens

### URL Validation
- URL format validated in frontend
- Additional validation in Django backend
- Cloudflare validates accessibility

### Video Security
- All uploaded videos have `requireSignedURLs: true`
- Videos cannot be streamed without signed tokens
- Tokens expire after 30 minutes by default

## Future Enhancements

Potential improvements:
- [ ] Pre-validate URL accessibility before sending to Cloudflare
- [ ] Support for password-protected URLs (proxy through backend)
- [ ] Batch URL imports (multiple videos at once)
- [ ] Progress tracking for Cloudflare download phase
- [ ] Automatic conversion of Google Drive/Dropbox share links
- [ ] URL history and reuse for common sources
- [ ] Webhook notifications when download completes

## Code Examples

### Frontend JavaScript

```javascript
function uploadFromUrl() {
    const videoUrl = document.getElementById('video-url-input').value.trim();
    
    fetch(`/dashboard/episodes/${episodeId}/upload-from-url/`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': getCsrfToken()
        },
        body: JSON.stringify({ video_url: videoUrl })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            console.log('Upload initiated:', data.video_id);
            startStatusPolling();
        }
    });
}
```

### Django View

```python
@csrf_exempt
@require_http_methods(["POST"])
def upload_from_url(request, episode_id):
    episode = get_object_or_404(Episode, id=episode_id)
    request_data = json.loads(request.body)
    video_url = request_data.get('video_url', '').strip()
    
    client = CloudflareStreamClient()
    response = client.upload_from_url(video_url=video_url)
    
    if response.success:
        episode.cloudflare_video_id = response.data['video_id']
        episode.processing_status = 'queued'
        episode.save()
        return JsonResponse({'success': True, 'video_id': response.data['video_id']})
```

### Cloudflare Client

```python
def upload_from_url(self, video_url: str, **kwargs) -> CloudflareResponse:
    payload = {
        "url": video_url,
        "meta": kwargs.get("metadata", {}),
        "requireSignedURLs": kwargs.get("require_signed_urls", True)
    }
    
    url = f"https://api.cloudflare.com/client/v4/accounts/{self.account_id}/stream/copy"
    response = requests.post(url, json=payload, headers=headers)
    
    return CloudflareResponse(
        success=True,
        data={'video_id': result['uid'], 'status': result['status']['state']}
    )
```

## Testing

### Unit Tests (TODO)

```python
# tests/test_url_upload.py
def test_upload_from_url_success():
    """Test successful URL upload"""
    client = CloudflareStreamClient()
    response = client.upload_from_url("https://example.com/video.mp4")
    assert response.success
    assert 'video_id' in response.data

def test_upload_from_url_invalid():
    """Test invalid URL handling"""
    client = CloudflareStreamClient()
    response = client.upload_from_url("not-a-valid-url")
    assert not response.success
```

### Integration Testing

1. Use test_url_upload.py script
2. Monitor Cloudflare dashboard
3. Check Django logs for errors
4. Verify episode status updates
5. Test signed URL generation after processing

## Monitoring & Logging

### Django Logs

```python
# Logged in views.py
logger.info(f"Uploading from URL for episode {episode_id}: {video_url}")
logger.info(f"URL upload initiated for episode {episode_id}, video_id: {video_id}")
logger.error(f"Error uploading from URL for episode {episode_id}: {error}")
```

### Cloudflare Dashboard

Check for:
- Video appears in Stream library
- Status transitions (queued → downloading → processing → ready)
- Any error messages in video details
- Download/processing duration

### Frontend Console

```javascript
console.log('URL upload initiated successfully:', data.video_id);
console.error('URL upload failed:', data.error);
```

## Related Documentation

- `TUS_RESUMABLE_UPLOAD_GUIDE.md` - TUS protocol for large local files
- `backend/contents/cloudflare_utils.py` - CloudflareStreamClient implementation
- `backend/admin_dashboard/README.md` - Admin dashboard overview
- Cloudflare Stream API: https://developers.cloudflare.com/stream/
