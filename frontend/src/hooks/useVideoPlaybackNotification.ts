import { useEffect } from 'react';
import { useLiveNotification } from '../contexts/LiveNotificationContext';

/**
 * useVideoPlaybackNotification
 *
 * Hook to manage "Now Playing" notification with progress bar.
 * Uses LiveNotificationContext for centralized lifecycle management.
 *
 * @see docs/frontend/LIVE_NOTIFICATION.md for full documentation
 */

interface UseVideoPlaybackNotificationOptions {
  /** Episode ID */
  episodeId: number;
  /** Episode title/name */
  episodeTitle: string;
  /** Show/series title */
  showTitle?: string;
  /** Episode thumbnail URL */
  thumbnailUrl?: string;
  /** Series thumbnail URL (preferred - more stable) */
  showThumbnailUrl?: string;
  /** Is video currently playing */
  isPlaying: boolean;
  /** Is this the active/visible video in the feed */
  isActive: boolean;
  /** Current playback position in seconds */
  currentTime: number;
  /** Total video duration in seconds */
  duration: number;
}

export function useVideoPlaybackNotification({
  episodeId,
  episodeTitle,
  showTitle,
  thumbnailUrl,
  showThumbnailUrl,
  isPlaying,
  isActive,
  currentTime,
  duration,
}: UseVideoPlaybackNotificationOptions) {
  const { activeEpisodeId, startNotification, updateNotification, updateThumbnail } =
    useLiveNotification();

  // Update cached thumbnail when show thumbnail changes
  useEffect(() => {
    if (isActive && showThumbnailUrl) {
      updateThumbnail(showThumbnailUrl);
    }
  }, [isActive, showThumbnailUrl, updateThumbnail]);

  // Manage notification lifecycle
  useEffect(() => {
    // Only show notification when video is active and playing
    if (!isActive || !isPlaying || duration <= 0) {
      return;
    }

    if (activeEpisodeId === episodeId) {
      // Same episode - update progress
      updateNotification(currentTime, duration);
    } else {
      // New episode - start notification (context auto-dismisses old one)
      startNotification({
        episodeId,
        episodeTitle,
        showTitle,
        thumbnailUrl,
        showThumbnailUrl,
      });
    }
  }, [
    isActive,
    isPlaying,
    episodeId,
    episodeTitle,
    showTitle,
    thumbnailUrl,
    showThumbnailUrl,
    currentTime,
    duration,
    activeEpisodeId,
    startNotification,
    updateNotification,
  ]);

  // No cleanup needed - context manages lifecycle centrally
}
