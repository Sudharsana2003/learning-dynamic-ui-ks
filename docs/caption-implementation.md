# Caption/Subtitle Implementation

## Architecture

```
CMS uploads VTT file (single action)
      |
      +---> Cloudflare Stream Captions API (multipart PUT per video_id)
      +---> Bunny CDN Captions API (base64 POST per video_id)
      +---> Azure Blob Storage (backup only, never served to users)

Frontend at playback:
      +---> Playback API returns available subtitle tracks
      +---> Stream API returns video_id for caption URL construction
      +---> App fetches VTT directly from CDN (zero server cost)
      +---> Parses VTT, matches cues to playback time, renders via custom overlay
```

## Model: EpisodeSubtitle

**File**: `backend/contents/models.py` | **Migration**: `0045_add_episode_subtitle`

Two scopes:
- **Episode-level** (`audio_language=NULL`): Shared across all audio tracks (e.g. English). Uploaded once, pushed to every audio language video.
- **Audio-specific** (`audio_language` set): Unique per audio track (e.g. Tamil, Tanglish for Tamil audio).

| Field | Purpose |
|---|---|
| `episode` | FK to Episode |
| `audio_language` | FK to Language, NULL for episode-level |
| `subtitle_language_code` | BCP 47 tag: `en`, `ta`, `ta-en` |
| `subtitle_label` | Display name: English, Tamil, Tanglish |
| `vtt_backup` | FileField → Azure Blob (backup only) |
| `cloudflare_uploaded` | Bool — audio-specific sync status |
| `bunny_uploaded` | Bool — audio-specific sync status |
| `provider_sync_status` | JSON — episode-level per-track sync: `{"ta": {"cloudflare": true, "bunny": true}}` |
| `is_active` | Bool |

## Subtitle Options Per Audio Language

| Audio Language | Subtitle Tracks |
|---|---|
| Tamil (ta) | English (en), Tamil (ta), Tanglish (ta-en) |
| Hindi (hi) | English (en), Hindi (hi), Hinglish (hi-en) |
| Telugu (te) | English (en), Telugu (te), Tenglish (te-en) |
| Kannada (kn) | English (en), Kannada (kn), Kanglish (kn-en) |
| Malayalam (ml) | English (en), Malayalam (ml), Manglish (ml-en) |
| Bengali (bn) | English (en), Bengali (bn), Banglish (bn-en) |
| English (en) | English (en) |

English is always episode-level (uploaded once, pushed to all). Others are audio-specific.

## Provider Caption APIs

### Cloudflare (`cloudflare_utils.py`)
- `upload_caption(video_id, language, vtt_content)` — Direct HTTP PUT with multipart form data (bypasses SDK encoding issue)
- `delete_caption(video_id, language)` — SDK `stream.captions.language.delete()`
- `list_captions(video_id)` — SDK `stream.captions.get()`

### Bunny (`bunny_stream_utils.py`)
- `upload_caption(video_id, language, vtt_content)` — POST with base64-encoded VTT + label
- `delete_caption(video_id, language)` — DELETE

## CMS API Endpoints

**Episode-level** (shared subtitles, e.g. English):
```
POST   /dashboard/api/episodes/{id}/subtitles/upload/
DELETE /dashboard/api/episodes/{id}/subtitles/{lang}/delete/
GET    /dashboard/api/episodes/{id}/subtitles/
POST   /dashboard/api/episodes/{id}/subtitles/{lang}/resync/
```

**Audio-specific** (e.g. Tamil, Tanglish):
```
POST   /dashboard/api/audio-tracks/{track_id}/subtitles/upload/
DELETE /dashboard/api/audio-tracks/{track_id}/subtitles/{lang}/delete/
POST   /dashboard/api/audio-tracks/{track_id}/subtitles/{lang}/resync/
```

Upload accepts `.vtt` and `.srt` (auto-converts SRT → VTT). Single upload pushes to Cloudflare + Bunny + Azure backup.

## CMS Template

Unified subtitle table inside each language tab in `episode_video_management.html`:

```
Subtitles
| Language         | Status              | Actions              |
| English [Shared] | CF ✓  Bunny ✓  ☁   | [Replace][Sync][×]   |
| Tamil            | CF ✓  Bunny ✗       | [Replace][Sync][×]   |
| Tanglish         | Not uploaded         | [Upload]             |
```

- Subtitle slots auto-populated based on audio language
- Loading spinners on all actions
- Re-sync retries failed providers from Azure backup

## Playback API

**`GET /user_progress/video/playback/{episode_id}/`** returns:
```json
{
  "subtitles": [
    {"language_code": "en", "label": "English", "audio_language": null, "is_episode_level": true},
    {"language_code": "ta", "label": "Tamil", "audio_language": "ta", "is_episode_level": false}
  ]
}
```

**`POST /user_progress/video/stream/`** returns `video_id` in `stream_data` for caption URL construction.

## Frontend Integration

### Caption URL Construction (`useSubtitles.ts`)

Frontend derives caption URL from the stream URL — no backend calls needed:

- **Bunny**: Captions are public. Extract UUID from stream URL → `https://{host}/{video_id}/captions/{lang}.vtt`
- **Cloudflare**: Use signed token from stream URL → `https://videodelivery.net/{signed_token}/captions/{lang}`

### useSubtitles Hook

1. Filters available tracks by current audio language (episode-level tracks always included)
2. Resolves language: selected → fallback to `en` → null (no subtitles, no errors)
3. Fetches VTT from CDN, parses into cues `{startTime, endTime, text}`
4. Matches `sliderCurrentTime` (rAF accuracy) to active cue
5. Ref-based dedup prevents re-render loops

### Caption Preferences (`UserPreferencesContext.tsx`)

Persisted in AsyncStorage (key: `captionPrefs`). Survives across episodes and app restarts.

```typescript
{
  enabled: boolean,
  language: string,        // 'en', 'ta', 'ta-en'
  showBackground: boolean, // black translucent overlay
  position: 'bottom' | 'lower_middle' | 'middle',
  fontSize: 'small' | 'normal' | 'large'
}
```

### UI Components

- **OverlayControls**: Subtitles toggle button (filled/outline icon, orange when active)
- **SettingsModal**: "Subtitles: On/Off" row → opens CaptionSettingsModal
- **CaptionSettingsModal**: Background toggle, language/position/font size pill selectors, confirm button
- **Subtitle Overlay**: Renders `activeCueText` with position, background, font size from settings

## Key Files

| Component | File |
|---|---|
| Model | `backend/contents/models.py` → `EpisodeSubtitle` |
| Migration | `backend/contents/migrations/0045_add_episode_subtitle.py` |
| Admin | `backend/contents/admin.py` → `EpisodeSubtitleAdmin` |
| Cloudflare | `backend/contents/cloudflare_utils.py` → caption methods |
| Bunny | `backend/contents/bunny_stream_utils.py` → caption methods |
| CMS API | `backend/admin_dashboard/api_views.py` → subtitle views |
| CMS URLs | `backend/admin_dashboard/urls.py` → subtitle routes |
| CMS View | `backend/admin_dashboard/views.py` → subtitle context data |
| CMS Template | `backend/admin_dashboard/templates/.../episode_video_management.html` |
| Playback API | `backend/user_progress/views.py` → `_get_subtitles()` |
| Serializer | `backend/user_progress/serializers.py` → subtitles field |
| Translations | `backend/translations/{en,ta,hi,te,ml,kn,bn}.json` |
| Hook | `frontend/src/hooks/useSubtitles.ts` |
| Preferences | `frontend/src/contexts/UserPreferencesContext.tsx` |
| Settings Modal | `frontend/src/components/video/CaptionSettingsModal.tsx` |
| Overlay | `frontend/src/components/video/OverlayControls.tsx` |
| Settings Row | `frontend/src/components/video/SettingsModal.tsx` |
| VideoScreen | `frontend/src/screens/VideoScreen.tsx` |
| Caption Config | `frontend/src/manualData/VideoPlayer.ts` → `CAPTION_LANGUAGES` |
