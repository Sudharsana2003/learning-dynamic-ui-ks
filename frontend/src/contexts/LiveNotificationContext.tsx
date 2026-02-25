import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getNotificationPreference } from '../utils/notificationPreferences';

/**
 * LiveNotificationContext
 *
 * Centralized "Now Playing" notification management for video playback.
 * Single source of truth - only one notification exists at a time.
 *
 * @see docs/frontend/LIVE_NOTIFICATION.md for full documentation
 */

// =============================================================================
// Types
// =============================================================================

/** Parameters for creating/updating a notification */
export interface NotificationParams {
  episodeId: number;
  episodeTitle: string;
  showTitle?: string;
  /** Episode-specific thumbnail URL */
  thumbnailUrl?: string;
  /** Series/show thumbnail URL (preferred - more stable than episode thumbnail) */
  showThumbnailUrl?: string;
}

/** Context value type */
interface LiveNotificationContextType {
  /** Currently active episode ID (null if no notification) */
  activeEpisodeId: number | null;

  /** Start a new notification (auto-dismisses existing one) */
  startNotification: (params: NotificationParams) => Promise<void>;
  /** Update progress for current notification */
  updateNotification: (currentTime: number, duration: number) => void;
  /** Stop and dismiss current notification */
  stopNotification: () => void;

  /** Update cached thumbnail URL */
  updateThumbnail: (thumbnailUrl: string) => void;
  /** Currently cached thumbnail URL */
  cachedThumbnailUrl: string | null;

  /** Episode ID that should auto-play (set when returning from notification) */
  autoPlayEpisodeId: number | null;
  /** Request auto-play for an episode */
  requestAutoPlay: (episodeId: number) => void;
  /** Clear auto-play request after handling */
  consumeAutoPlay: () => void;
}

// =============================================================================
// expo-live-activity Types (iOS only)
// =============================================================================

interface LiveActivityState {
  title: string;
  subtitle?: string;
  progressBar: {
    date?: number;
    progress?: number;
    elapsedTimer?: { startDate: number };
  };
  imageName?: string;
  dynamicIslandImageName?: string;
}

interface LiveActivityConfig {
  backgroundColor?: string;
  titleColor?: string;
  subtitleColor?: string;
  progressViewTint?: string;
  progressViewLabelColor?: string;
  deepLinkUrl?: string;
  timerType?: 'circular' | 'digital';
}

interface LiveActivityModule {
  startActivity: (state: LiveActivityState, config?: LiveActivityConfig) => string | undefined;
  updateActivity: (id: string, state: LiveActivityState) => void;
  stopActivity: (id: string, state: LiveActivityState) => void;
}

// =============================================================================
// Module Initialization
// =============================================================================

// Conditionally import expo-live-activity for iOS
let LiveActivity: LiveActivityModule | null = null;
if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    LiveActivity = require('expo-live-activity') as LiveActivityModule;
  } catch {
    // expo-live-activity not installed
  }
}

const LiveNotificationContext = createContext<LiveNotificationContextType | undefined>(undefined);

// =============================================================================
// Utilities
// =============================================================================

/** Format seconds as MM:SS */
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// =============================================================================
// Provider Component
// =============================================================================

export const LiveNotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // State
  const [activeEpisodeId, setActiveEpisodeId] = useState<number | null>(null);
  const [autoPlayEpisodeId, setAutoPlayEpisodeId] = useState<number | null>(null);
  const [cachedThumbnailUrl, setCachedThumbnailUrl] = useState<string | null>(null);

  // Refs (shared across all VideoScreen instances)
  const liveActivityIdRef = useRef<string | null>(null);
  const notificationIdRef = useRef<string | null>(null);
  const notificationParamsRef = useRef<NotificationParams | null>(null);
  const lastUpdateRef = useRef<number>(0);

  // ---------------------------------------------------------------------------
  // Thumbnail Management
  // ---------------------------------------------------------------------------

  const updateThumbnail = useCallback(
    (thumbnailUrl: string) => {
      if (thumbnailUrl && thumbnailUrl !== cachedThumbnailUrl) {
        setCachedThumbnailUrl(thumbnailUrl);
        if (notificationParamsRef.current) {
          notificationParamsRef.current = {
            ...notificationParamsRef.current,
            thumbnailUrl,
          };
        }
      }
    },
    [cachedThumbnailUrl]
  );

  // ---------------------------------------------------------------------------
  // Stop Notification
  // ---------------------------------------------------------------------------

  const stopNotification = useCallback(() => {
    // iOS: Stop Live Activity
    if (Platform.OS === 'ios' && LiveActivity && liveActivityIdRef.current) {
      try {
        LiveActivity.stopActivity(liveActivityIdRef.current, {
          title: 'Playback Ended',
          subtitle: '',
          progressBar: { progress: 1 },
        });
      } catch {
        // Activity may already be stopped
      }
      liveActivityIdRef.current = null;
    }

    // Android: Dismiss notification
    if (Platform.OS === 'android' && notificationIdRef.current) {
      Notifications.dismissNotificationAsync(notificationIdRef.current).catch(() => {});
      notificationIdRef.current = null;
    }

    setActiveEpisodeId(null);
    notificationParamsRef.current = null;
  }, []);

  // ---------------------------------------------------------------------------
  // Start Notification
  // ---------------------------------------------------------------------------

  const startNotification = useCallback(
    async (params: NotificationParams) => {
      // Check notification preference before showing notification
      const notificationsEnabled = await getNotificationPreference();
      if (!notificationsEnabled) {
        return;
      }

      const { episodeId, episodeTitle, showTitle, thumbnailUrl, showThumbnailUrl } = params;

      // Select best thumbnail: show > episode > cached
      const bestThumbnail = showThumbnailUrl || thumbnailUrl || cachedThumbnailUrl;
      if (bestThumbnail && bestThumbnail !== cachedThumbnailUrl) {
        setCachedThumbnailUrl(bestThumbnail);
      }

      const paramsWithThumbnail: NotificationParams = {
        ...params,
        thumbnailUrl: bestThumbnail || undefined,
      };

      // Same episode - just update params
      if (activeEpisodeId === episodeId) {
        notificationParamsRef.current = paramsWithThumbnail;
        return;
      }

      // Different episode - stop old notification first
      if (activeEpisodeId !== null) {
        stopNotification();
      }

      notificationParamsRef.current = paramsWithThumbnail;
      setActiveEpisodeId(episodeId);

      const bodyText = showTitle ? `${episodeTitle} - ${showTitle}` : episodeTitle || 'Video';

      // iOS: Start Live Activity
      if (Platform.OS === 'ios' && LiveActivity) {
        const state: LiveActivityState = {
          title: 'Now Playing',
          subtitle: bodyText,
          progressBar: { progress: 0 },
          imageName: 'now_playing_icon',
        };

        const config: LiveActivityConfig = {
          backgroundColor: '#0F0F0F',
          titleColor: '#FFFFFF',
          subtitleColor: '#AAAAAA',
          progressViewTint: '#FF6B00',
          progressViewLabelColor: '#FFFFFF',
          deepLinkUrl: `kadhaishorts://video/${episodeId}?rewindSeconds=5`,
          timerType: 'digital',
        };

        try {
          const activityId = LiveActivity.startActivity(state, config);
          if (activityId) {
            liveActivityIdRef.current = activityId;
          }
        } catch (error) {
          console.warn('[LiveNotification] Failed to start Live Activity:', error);
        }
      }
      // Android: Schedule notification
      else if (Platform.OS === 'android') {
        scheduleAndroidNotification(paramsWithThumbnail, 0, 1).then((id) => {
          if (id) {
            notificationIdRef.current = id;
          }
        });
      }

      lastUpdateRef.current = Date.now();
    },
    [activeEpisodeId, stopNotification, cachedThumbnailUrl]
  );

  // ---------------------------------------------------------------------------
  // Update Notification Progress
  // ---------------------------------------------------------------------------

  const updateNotification = useCallback(async (currentTime: number, duration: number) => {
    if (!notificationParamsRef.current || duration <= 0) return;

    const notificationsEnabled = await getNotificationPreference();
    if (!notificationsEnabled) {
      return;
    }

    // Throttle to update per second
    const now = Date.now();
    if (now - lastUpdateRef.current < 1000) return;
    lastUpdateRef.current = now;

    const { episodeId, episodeTitle, showTitle } = notificationParamsRef.current;
    const bodyText = showTitle ? `${episodeTitle} - ${showTitle}` : episodeTitle || 'Video';
    const progress = currentTime / duration;

    // iOS: Update Live Activity
    if (Platform.OS === 'ios' && LiveActivity) {
      const state: LiveActivityState = {
        title: 'Now Playing',
        subtitle: bodyText,
        progressBar: { progress },
        imageName: 'now_playing_icon',
      };

      const config: LiveActivityConfig = {
        backgroundColor: '#0F0F0F',
        titleColor: '#FFFFFF',
        subtitleColor: '#AAAAAA',
        progressViewTint: '#FF6B00',
        progressViewLabelColor: '#FFFFFF',
        deepLinkUrl: `kadhaishorts://video/${episodeId}?rewindSeconds=5`,
        timerType: 'digital',
      };

      const tryStartActivity = async () => {
        const enabled = await getNotificationPreference();
        if (!enabled) {
          return false;
        }

        try {
          const activityId = LiveActivity!.startActivity(state, config);
          if (activityId) {
            liveActivityIdRef.current = activityId;
            return true;
          }
          console.warn('[LiveNotification] startActivity returned undefined');
          return false;
        } catch (error) {
          console.warn('[LiveNotification] Failed to start Live Activity:', error);
          return false;
        }
      };

      if (liveActivityIdRef.current) {
        try {
          LiveActivity.updateActivity(liveActivityIdRef.current, state);
        } catch (error) {
          // Activity dismissed - restart after delay
          console.warn('[LiveNotification] Update failed, restarting:', error);
          liveActivityIdRef.current = null;
          setTimeout(async () => {
            if (!liveActivityIdRef.current && notificationParamsRef.current) {
              await tryStartActivity();
            }
          }, 500);
        }
      } else {
        await tryStartActivity();
      }
    }
    // Android: Replace notification with updated progress
    else if (Platform.OS === 'android') {
      if (notificationIdRef.current) {
        Notifications.dismissNotificationAsync(notificationIdRef.current).catch(() => {});
      }
      scheduleAndroidNotification(notificationParamsRef.current, currentTime, duration).then(
        (id) => {
          if (id) {
            notificationIdRef.current = id;
          }
        }
      );
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Auto-Play Management
  // ---------------------------------------------------------------------------

  const requestAutoPlay = useCallback((episodeId: number) => {
    setAutoPlayEpisodeId(episodeId);
  }, []);

  const consumeAutoPlay = useCallback(() => {
    setAutoPlayEpisodeId(null);
  }, []);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <LiveNotificationContext.Provider
      value={{
        activeEpisodeId,
        startNotification,
        updateNotification,
        stopNotification,
        updateThumbnail,
        cachedThumbnailUrl,
        autoPlayEpisodeId,
        requestAutoPlay,
        consumeAutoPlay,
      }}
    >
      {children}
    </LiveNotificationContext.Provider>
  );
};

// =============================================================================
// Android Notification Helper
// =============================================================================

async function scheduleAndroidNotification(
  params: NotificationParams,
  currentTime: number,
  duration: number
): Promise<string | null> {
  if (Platform.OS !== 'android') return null;

  const { episodeId, episodeTitle, showTitle, thumbnailUrl } = params;
  const bodyText = showTitle ? `${episodeTitle} - ${showTitle}` : episodeTitle || 'Video';

  try {
    const content = {
      title: 'Now Playing',
      body: bodyText,
      data: {
        episodeId,
        deeplink_path: `video/${episodeId}`,
        rewindSeconds: 5,
      },
      sticky: false,
      channelId: 'video-playback',
      icon: require('@/assets/KadhaishortsAppLogo.png'),
      color: '#FF0000',
      ...(thumbnailUrl && { largeIcon: thumbnailUrl }),
    } as Notifications.NotificationContentInput;

    return await Notifications.scheduleNotificationAsync({
      content,
      trigger: null,
    });
  } catch (error) {
    console.warn('[LiveNotification] Failed to schedule Android notification:', error);
    return null;
  }
}

// =============================================================================
// Hook
// =============================================================================

/**
 * Access the live notification context.
 * Must be used within LiveNotificationProvider.
 */
export const useLiveNotification = () => {
  const context = useContext(LiveNotificationContext);
  if (context === undefined) {
    throw new Error('useLiveNotification must be used within a LiveNotificationProvider');
  }
  return context;
};
