import { useEffect, useRef, useCallback } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';

/**
 * Hook: useEpisodePushDeeplink
 *
 * Reliable episode deep-link handling across:
 *  - Cold start (app killed)
 *  - Warm start (task switcher / background resume)
 *  - Foreground tap
 *  - Slow auth / slow nav readiness (retry with backoff)
 *
 * Responsibilities:
 *  - Capture notification payload (cold start + tap + resume)
 *  - Extract episode id from deeplink_path | universal_link | link | episode_id fallback
 *  - Buffer the episode id until navigation is safe (auth + navReady)
 *  - Retry with bounded backoff
 *  - Optionally suppress re-navigation to the same episode (allowSameEpisodeRelaunch=false)
 *
 * Assumptions:
 *  - Navigation stack contains a screen named "EpisodeEntryScreen" expecting { episodeId }
 *  - Backend enriches payload with either deeplink_path or universal_link, but we still fallback to episode_id
 */

export interface UseEpisodePushDeeplinkOptions {
  navigationRef: any; // A ref from useNavigationContainerRef()
  isAuthenticated: boolean;
  navReady: boolean; // Set true in NavigationContainer.onReady()
  enableLogging?: boolean; // Logs (dev only by default)
  allowSameEpisodeRelaunch?: boolean; // Permit navigating again to same episode
  maxRetries?: number; // Backoff attempts after initial failures
  initialDelayMs?: number; // First retry delay
  backoffFactor?: number; // Multiplier per retry (1 = linear)
}

export interface UseEpisodePushDeeplinkState {
  pendingEpisodeId: number | null;
  lastNavigatedEpisodeId: number | null;
  forceConsume: () => void;
}

interface PendingDeeplink {
  episodeId: number;
  rewindSeconds?: number;
}

export function useEpisodePushDeeplink({
  navigationRef,
  isAuthenticated,
  navReady,
  enableLogging = true,
  allowSameEpisodeRelaunch = true,
  maxRetries = 3,
  initialDelayMs = 400,
  backoffFactor = 1.0,
}: UseEpisodePushDeeplinkOptions): UseEpisodePushDeeplinkState {
  // Internal refs (not triggering re-renders)
  const pendingDeeplinkRef = useRef<PendingDeeplink | null>(null);
  const lastNavigatedEpisodeRef = useRef<number | null>(null);
  const retryCountRef = useRef(0);
  const timersRef = useRef<NodeJS.Timeout[]>([]);
  const mountedRef = useRef(true);

  // Legacy accessor for backwards compatibility
  const pendingEpisodeIdRef = {
    get current() {
      return pendingDeeplinkRef.current?.episodeId ?? null;
    },
    set current(value: number | null) {
      if (value === null) {
        pendingDeeplinkRef.current = null;
      } else {
        pendingDeeplinkRef.current = { episodeId: value };
      }
    },
  };

  const log = (...args: any[]) => {
    if (enableLogging && __DEV__) {
      // eslint-disable-next-line no-console
      console.log('[PushDeeplink]', ...args);
    }
  };

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };

  const extractDeeplinkInfo = (
    path?: string | null,
    data?: any
  ): { episodeId: number; rewindSeconds?: number } | null => {
    if (!path) return null;

    let episodeId: number | null = null;
    let rewindSeconds: number | undefined;

    // Extract rewindSeconds from query string if present
    if (path.includes('?')) {
      const queryString = path.split('?')[1];
      const params = new URLSearchParams(queryString);
      const rewindParam = params.get('rewindSeconds');
      if (rewindParam) {
        const rewindNum = parseInt(rewindParam, 10);
        if (Number.isFinite(rewindNum) && rewindNum > 0) {
          rewindSeconds = rewindNum;
        }
      }
      // Remove query string for episode ID extraction
      path = path.split('?')[0];
    }

    // Also check data object for rewindSeconds (Android notification)
    if (!rewindSeconds && data?.rewindSeconds) {
      const rewindNum = parseInt(String(data.rewindSeconds), 10);
      if (Number.isFinite(rewindNum) && rewindNum > 0) {
        rewindSeconds = rewindNum;
      }
    }

    if (path.startsWith('video/')) {
      const num = parseInt(path.split('/')[1], 10);
      episodeId = Number.isFinite(num) ? num : null;
    } else if (path.includes('/video/')) {
      // Accept full URL containing /video/<id>
      const segs = path.split('/').filter(Boolean);
      const idx = segs.indexOf('video');
      if (idx >= 0 && segs[idx + 1]) {
        const num = parseInt(segs[idx + 1], 10);
        episodeId = Number.isFinite(num) ? num : null;
      }
    }

    if (episodeId === null) return null;
    return { episodeId, rewindSeconds };
  };

  /**
   * Attempt to navigate to the pending episode if conditions are satisfied.
   * Schedules retries with backoff if not ready yet.
   */
  const attemptConsume = useCallback(
    (context: string) => {
      const pending = pendingDeeplinkRef.current;
      if (!mountedRef.current || pending == null) return;

      const { episodeId: ep, rewindSeconds } = pending;

      log('Attempt consume', {
        context,
        ep,
        rewindSeconds,
        retries: retryCountRef.current,
        isAuthenticated,
        navReady,
      });

      if (isAuthenticated && navReady) {
        try {
          navigationRef.current?.navigate('EpisodeEntryScreen', {
            episodeId: ep,
            rewindSeconds, // Pass rewind parameter to seek back on arrival
          });
          lastNavigatedEpisodeRef.current = ep;
          pendingDeeplinkRef.current = null;
          retryCountRef.current = 0;
          clearTimers();
          log(`Navigated (${context}) -> EpisodeEntryScreen`, ep, { rewindSeconds });
          return;
        } catch (e) {
          log(`Navigation failed (${context})`, e);
          // Continue to schedule retries below
        }
      }

      // Schedule another retry if we have not exceeded maxRetries
      if (retryCountRef.current < maxRetries) {
        retryCountRef.current += 1;
        const delay = initialDelayMs * backoffFactor ** (retryCountRef.current - 1);
        log(`Scheduling retry #${retryCountRef.current} in ${delay}ms`);
        const t = setTimeout(() => attemptConsume('retry'), delay);
        timersRef.current.push(t);
      } else {
        log('Max retries reached; abandoning pending deeplink', ep);
      }
    },
    [isAuthenticated, navReady, navigationRef, maxRetries, initialDelayMs, backoffFactor]
  );

  /**
   * Stash an episode from notification data and trigger an immediate consume attempt.
   */
  const stashEpisode = useCallback(
    (data: any) => {
      if (!data) return;

      // Handle daily check-in reminder notification tap
      if (data.type === 'daily_checkin_reminder') {
        log('Check-in reminder tapped — navigating to home');
        if (isAuthenticated && navReady) {
          navigationRef.current?.navigate('HomeTab' as never);
        }
        return;
      }

      const path = data.deeplink_path || data.universal_link || data.link;
      let deeplinkInfo = extractDeeplinkInfo(path, data);

      // Fallback if backend enrichment missing
      if (!deeplinkInfo && data.episode_id) {
        const maybe = parseInt(String(data.episode_id), 10);
        if (Number.isFinite(maybe)) {
          deeplinkInfo = {
            episodeId: maybe,
            rewindSeconds: data.rewindSeconds
              ? parseInt(String(data.rewindSeconds), 10)
              : undefined,
          };
        }
      }
      if (!deeplinkInfo) return;

      const { episodeId: epId, rewindSeconds } = deeplinkInfo;

      if (
        !allowSameEpisodeRelaunch &&
        lastNavigatedEpisodeRef.current === epId &&
        pendingDeeplinkRef.current === null
      ) {
        log('Ignoring same episode push (already on it)', epId);
        return;
      }

      pendingDeeplinkRef.current = { episodeId: epId, rewindSeconds };
      retryCountRef.current = 0;
      log('Stashed episode', epId, { rewindSeconds });
      attemptConsume('immediate');
    },
    [allowSameEpisodeRelaunch, attemptConsume]
  );

  // Cold start capture
  useEffect(() => {
    (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last) {
          stashEpisode(last.notification.request.content.data || {});
        }
      } catch (e) {
        log('Cold start parse failed', e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notification tap listener
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      try {
        stashEpisode(resp.notification.request.content.data || {});
      } catch (e) {
        log('Tap handling failed', e);
      }
    });
    return () => sub.remove();
  }, [stashEpisode]);

  // AppState resume listener (when coming back from background)
  useEffect(() => {
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && pendingEpisodeIdRef.current != null) {
        attemptConsume('resume');
      }
    });
    return () => {
      appStateSub.remove();
    };
  }, [attemptConsume]);

  // React to changes in auth / nav readiness
  useEffect(() => {
    if (pendingEpisodeIdRef.current != null) {
      attemptConsume('state-change');
    }
  }, [isAuthenticated, navReady, attemptConsume]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, []);

  return {
    pendingEpisodeId: pendingEpisodeIdRef.current,
    lastNavigatedEpisodeId: lastNavigatedEpisodeRef.current,
    forceConsume: () => attemptConsume('manual'),
  };
}
