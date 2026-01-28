# Live Notification System

"Now Playing" notification for video playback with progress tracking.

## Overview

Displays a persistent notification while videos play, allowing users to:
- See current episode and progress
- Tap to return to the video (with 5-second rewind)

## Platform Behavior

### iOS - Live Activity

- Appears on **lock screen** and **Dynamic Island**
- Uses bundled image (`assets/liveActivity/now_playing_icon.png`)
- Deep link: `kadhaishorts://video/{episodeId}?rewindSeconds=5`
- Auto-restarts if user dismisses (while video is playing)
- **Limitation**: Images must be < 4KB and bundled with app

### Android - Sticky Notification

- Shows **progress bar** and **series thumbnail**
- Deep link via notification data (`deeplink_path`, `rewindSeconds`)
- Handled by `useEpisodePushDeeplink` hook

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    LiveNotificationContext                   │
│  - Single source of truth (one notification at a time)      │
│  - Manages iOS Live Activity / Android notification          │
│  - Handles thumbnail caching                                 │
│  - Provides auto-play support for notification return        │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              useVideoPlaybackNotification Hook               │
│  - Called by each VideoScreen                                │
│  - Reports play state to context                             │
│  - Context decides when to create/update/dismiss             │
└─────────────────────────────────────────────────────────────┘
```

## Key Files

| File | Purpose |
|------|---------|
| `src/contexts/LiveNotificationContext.tsx` | Central state management |
| `src/hooks/useVideoPlaybackNotification.ts` | Hook for VideoScreen |
| `assets/liveActivity/now_playing_icon.png` | iOS Live Activity image |

## Usage

### 1. Provider Setup (App.tsx)

```tsx
import { LiveNotificationProvider } from './src/contexts/LiveNotificationContext';

<LiveNotificationProvider>
  <App />
</LiveNotificationProvider>
```

### 2. VideoScreen Integration

```tsx
import { useVideoPlaybackNotification } from '../hooks/useVideoPlaybackNotification';

useVideoPlaybackNotification({
  episodeId,
  episodeTitle: 'Episode 1',
  showTitle: 'My Show',
  thumbnailUrl: episode.thumbnail,
  showThumbnailUrl: show.thumbnail, // Preferred
  isPlaying,
  isActive,
  currentTime,
  duration,
});
```

### 3. Auto-Play on Return (VideoFeedScreen)

```tsx
import { useLiveNotification } from '../contexts/LiveNotificationContext';

const { requestAutoPlay } = useLiveNotification();

// When arriving from notification (rewindSeconds indicates notification origin)
useEffect(() => {
  if (selectedEpisodeId && rewindSeconds !== undefined) {
    requestAutoPlay(selectedEpisodeId);
  }
}, [selectedEpisodeId, rewindSeconds]);
```

## Configuration

### iOS Live Activity Image

Place in `assets/liveActivity/now_playing_icon.png`:
- Size: 76x76 pixels
- Format: PNG with transparency
- **Must be < 4KB** (iOS requirement)

### Android Notification Channel

Ensure `video-playback` channel exists for sticky notifications.

## Deep Link Flow

```
User taps notification
        │
        ▼
Deep link: kadhaishorts://video/{episodeId}?rewindSeconds=5
        │
        ▼
EpisodeEntryScreen (resolves showId)
        │
        ▼
VideoFeedScreen (calls requestAutoPlay)
        │
        ▼
VideoScreen (consumes autoPlay, starts video, applies rewind)
```

## Troubleshooting

### Notification Not Appearing

1. Check `isPlaying` and `isActive` are both `true`
2. Verify `duration > 0`
3. Check console for error logs

### iOS Deep Link Not Working (Dev Client)

- Custom URL schemes may not work in Expo dev client
- Test with **production/TestFlight build**

### Notification Dismissed But Not Restarting

- iOS may rate-limit Live Activity creation
- 500ms delay is applied before restart attempts

### Android Thumbnail Not Showing

- Verify `thumbnailUrl` is a valid HTTPS URL
- Check network connectivity
