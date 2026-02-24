/**
 * Analytics Hooks for KathaiShorts
 *
 * Custom React hooks for easy analytics integration throughout the app.
 * These hooks handle common analytics scenarios and provide a clean interface
 * for tracking user interactions.
 *
 * @version 1.0.0
 * @created 2025-09-27
 */

import { useEffect, useRef, useCallback } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import AnalyticsService from '../services/AnalyticsService';

/**
 * Hook for tracking app lifecycle events (open, background, foreground)
 */
export const useAppLifecycleAnalytics = () => {
  const appState = useRef(AppState.currentState);
  const sessionStartTime = useRef<number | null>(null);

  useEffect(() => {
    // Log app open when hook initializes
    AnalyticsService.logAppOpen();
    sessionStartTime.current = Date.now();

    const handleAnalyticsAppStateChange = (nextAppState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        // App has come to the foreground
        AnalyticsService.logEvent('app_foreground', {
          previous_state: appState.current,
          foreground_timestamp: new Date().toISOString(),
        });

        // Reset session start time
        sessionStartTime.current = Date.now();
      } else if (appState.current === 'active' && nextAppState.match(/inactive|background/)) {
        // App has gone to the background
        const sessionDuration = sessionStartTime.current
          ? Date.now() - sessionStartTime.current
          : 0;

        AnalyticsService.logAppBackground(sessionDuration);
      }

      appState.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAnalyticsAppStateChange);

    // Cleanup function
    return () => {
      subscription?.remove();

      // Log app terminate if session was active
      if (sessionStartTime.current) {
        const totalSessionDuration = Date.now() - sessionStartTime.current;
        AnalyticsService.logAppTerminate();
      }
    };
  }, []);

  return {
    getCurrentSessionDuration: () => {
      return sessionStartTime.current ? Date.now() - sessionStartTime.current : 0;
    },
  };
};

/**
 * Hook for tracking screen navigation
 */
export const useScreenAnalytics = (screenName: string, params?: Record<string, any>) => {
  const screenStartTime = useRef<number>(Date.now());

  useEffect(() => {
    // Log screen view
    AnalyticsService.logScreenView(screenName, params);
    screenStartTime.current = Date.now();

    // Cleanup function - log screen exit
    return () => {
      const timeOnScreen = Date.now() - screenStartTime.current;
      AnalyticsService.logEvent('screen_exit', {
        screen_name: screenName,
        time_on_screen: timeOnScreen,
        exit_timestamp: new Date().toISOString(),
      });
    };
  }, [screenName, params]);
};

/**
 * Hook for tracking user authentication events
 */
export const useAuthAnalytics = () => {
  const logRegistration = useCallback((method: string, userId: string) => {
    AnalyticsService.logUserRegistration(method, userId);
  }, []);

  const logLogin = useCallback((method: string, userId: string) => {
    AnalyticsService.logUserLogin(method, userId);
  }, []);

  const logLogout = useCallback(() => {
    AnalyticsService.logUserLogout();
  }, []);

  const logLoginAttempt = useCallback((method: string, success: boolean, errorReason?: string) => {
    AnalyticsService.logEvent('login_attempt', {
      login_method: method,
      success: success,
      error_reason: errorReason,
      attempt_timestamp: new Date().toISOString(),
    });
  }, []);

  return {
    logRegistration,
    logLogin,
    logLogout,
    logLoginAttempt,
  };
};

/**
 * Hook for tracking content interactions
 */
export const useContentAnalytics = () => {
  const logShowView = useCallback((showId: string, showTitle: string, genre?: string) => {
    AnalyticsService.logShowView(showId, showTitle, genre);
  }, []);

  const logEpisodeView = useCallback(
    (episodeId: string, showId: string, episodeTitle: string, source: string = 'direct') => {
      AnalyticsService.logEpisodeView(episodeId, showId, episodeTitle, source);
    },
    []
  );

  const logSearch = useCallback((query: string, resultsCount?: number) => {
    AnalyticsService.logSearch(query, resultsCount);
  }, []);

  const logContentInteraction = useCallback(
    (
      interactionType: string,
      contentId: string,
      contentType: 'show' | 'episode',
      metadata?: Record<string, any>
    ) => {
      AnalyticsService.logEvent('content_interaction', {
        interaction_type: interactionType,
        content_id: contentId,
        content_type: contentType,
        interaction_timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  return {
    logShowView,
    logEpisodeView,
    logSearch,
    logContentInteraction,
  };
};

/**
 * Hook for tracking video player events
 */
export const useVideoAnalytics = (episodeId: string) => {
  const watchStartTime = useRef<number | null>(null);
  const lastPosition = useRef<number>(0);
  const hasLoggedStart = useRef<boolean>(false);
  const hasLoggedComplete = useRef<boolean>(false);

  const logStart = useCallback(
    (quality?: string, audioTrack?: string) => {
      if (!hasLoggedStart.current) {
        AnalyticsService.logEpisodeStart(episodeId, quality, audioTrack);
        watchStartTime.current = Date.now();
        hasLoggedStart.current = true;
      }
    },
    [episodeId]
  );

  const logPause = useCallback(
    (position: number) => {
      const watchDuration = watchStartTime.current ? Date.now() - watchStartTime.current : 0;
      AnalyticsService.logEpisodePause(episodeId, position, watchDuration);
      lastPosition.current = position;
    },
    [episodeId]
  );

  const logResume = useCallback(
    (position: number) => {
      AnalyticsService.logEpisodeResume(episodeId, position);
      // Reset watch start time for accurate duration tracking
      watchStartTime.current = Date.now() - position * 1000;
    },
    [episodeId]
  );

  const logSeek = useCallback(
    (fromPosition: number, toPosition: number) => {
      AnalyticsService.logEpisodeSeek(episodeId, fromPosition, toPosition);
      lastPosition.current = toPosition;
    },
    [episodeId]
  );

  const logComplete = useCallback(
    (totalDuration: number) => {
      if (!hasLoggedComplete.current) {
        const watchDuration = watchStartTime.current ? Date.now() - watchStartTime.current : 0;
        AnalyticsService.logEpisodeComplete(episodeId, totalDuration, watchDuration);
        hasLoggedComplete.current = true;
      }
    },
    [episodeId]
  );

  const logQualityChange = useCallback(
    (oldQuality: string, newQuality: string, position: number) => {
      AnalyticsService.logQualityChange(episodeId, oldQuality, newQuality, position);
    },
    [episodeId]
  );

  const logAudioTrackChange = useCallback(
    (oldTrack: string, newTrack: string, position: number) => {
      AnalyticsService.logAudioTrackChange(episodeId, oldTrack, newTrack, position);
    },
    [episodeId]
  );

  const logProgress = useCallback(
    (position: number, duration: number) => {
      const completionPercentage = (position / duration) * 100;

      // Log completion if >90% watched and not already logged
      if (completionPercentage >= 90 && !hasLoggedComplete.current) {
        logComplete(duration);
      }

      // Log milestone events (25%, 50%, 75%)
      const milestones = [25, 50, 75];
      milestones.forEach((milestone) => {
        if (
          completionPercentage >= milestone &&
          lastPosition.current < (duration * milestone) / 100
        ) {
          AnalyticsService.logEvent(`episode_${milestone}_percent`, {
            episode_id: episodeId,
            position_seconds: position,
            duration_seconds: duration,
            milestone_timestamp: new Date().toISOString(),
          });
        }
      });

      lastPosition.current = position;
    },
    [episodeId, logComplete]
  );

  // Reset tracking state when episode changes
  useEffect(() => {
    hasLoggedStart.current = false;
    hasLoggedComplete.current = false;
    watchStartTime.current = null;
    lastPosition.current = 0;
  }, [episodeId]);

  return {
    logStart,
    logPause,
    logResume,
    logSeek,
    logComplete,
    logQualityChange,
    logAudioTrackChange,
    logProgress,
  };
};

/**
 * Hook for tracking commerce events
 */
export const useCommerceAnalytics = () => {
  const logPurchaseStart = useCallback((packageId: string, coinAmount: number, price: string) => {
    AnalyticsService.logCoinPurchaseStart(packageId, coinAmount, price);
  }, []);

  const logPurchaseComplete = useCallback(
    (packageId: string, coinAmount: number, price: string, paymentMethod: string) => {
      AnalyticsService.logCoinPurchaseComplete(packageId, coinAmount, price, paymentMethod);
    },
    []
  );

  const logPurchaseFailed = useCallback((packageId: string, errorReason: string) => {
    AnalyticsService.logCoinPurchaseFailed(packageId, errorReason);
  }, []);

  const logEpisodeUnlock = useCallback(
    (episodeId: string, coinsSpent: number, unlockMethod: string) => {
      AnalyticsService.logEpisodeUnlock(episodeId, coinsSpent, unlockMethod);
    },
    []
  );

  const logPurchaseFlow = useCallback((step: string, metadata?: Record<string, any>) => {
    AnalyticsService.logEvent('purchase_flow_step', {
      flow_step: step,
      step_timestamp: new Date().toISOString(),
      ...metadata,
    });
  }, []);

  return {
    logPurchaseStart,
    logPurchaseComplete,
    logPurchaseFailed,
    logEpisodeUnlock,
    logPurchaseFlow,
  };
};

/**
 * Hook for tracking errors and performance
 */
export const useErrorAnalytics = () => {
  const logError = useCallback(
    (errorType: string, errorMessage: string, context?: Record<string, any>) => {
      AnalyticsService.logEvent('app_error', {
        error_type: errorType,
        error_message: errorMessage,
        error_context: context,
        error_timestamp: new Date().toISOString(),
      });
    },
    []
  );

  const logPerformance = useCallback(
    (operation: string, duration: number, metadata?: Record<string, any>) => {
      AnalyticsService.logEvent('performance_metric', {
        operation: operation,
        duration_ms: duration,
        performance_timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  const logApiCall = useCallback(
    (endpoint: string, method: string, statusCode: number, duration: number) => {
      AnalyticsService.logEvent('api_call', {
        endpoint: endpoint,
        method: method,
        status_code: statusCode,
        duration_ms: duration,
        api_timestamp: new Date().toISOString(),
      });
    },
    []
  );

  return {
    logError,
    logPerformance,
    logApiCall,
  };
};

/**
 * Hook for tracking user engagement metrics
 * Tracks various user interaction patterns and engagement signals
 */
export const useEngagementAnalytics = () => {
  const logUserInteraction = useCallback(
    (
      interactionType: 'tap' | 'swipe' | 'scroll' | 'long_press' | 'gesture',
      elementId: string,
      elementType: 'button' | 'card' | 'list' | 'modal' | 'input' | 'slider',
      metadata?: Record<string, any>
    ) => {
      AnalyticsService.logEvent('user_interaction', {
        interaction_type: interactionType,
        element_id: elementId,
        element_type: elementType,
        timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  const logSessionAction = useCallback(
    (
      actionType: 'session_start' | 'session_end' | 'background' | 'foreground' | 'feature_usage',
      metadata?: Record<string, any>
    ) => {
      AnalyticsService.logEvent('session_action', {
        action_type: actionType,
        timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  const logNavigationAction = useCallback(
    (
      navigationType: 'screen_enter' | 'screen_exit' | 'back_button' | 'deep_link' | 'tab_switch',
      screenName: string,
      metadata?: Record<string, any>
    ) => {
      AnalyticsService.logEvent('navigation_action', {
        navigation_type: navigationType,
        screen_name: screenName,
        timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  const logEngagementMetric = useCallback(
    (
      metricType:
        | 'time_spent'
        | 'scroll_depth'
        | 'click_rate'
        | 'retention_signal'
        | 'feature_adoption',
      value: number,
      context: string,
      metadata?: Record<string, any>
    ) => {
      AnalyticsService.logEvent('engagement_metric', {
        metric_type: metricType,
        value: value,
        context: context,
        timestamp: new Date().toISOString(),
        ...metadata,
      });
    },
    []
  );

  return {
    logUserInteraction,
    logSessionAction,
    logNavigationAction,
    logEngagementMetric,
  };
};

/**
 * Initialize analytics service - call this in App.tsx
 */
export const useAnalyticsInitialization = (userId?: string) => {
  useEffect(() => {
    AnalyticsService.initialize(userId);

    return () => {
      AnalyticsService.destroy();
    };
  }, [userId]);
};

export default {
  useAppLifecycleAnalytics,
  useScreenAnalytics,
  useAuthAnalytics,
  useContentAnalytics,
  useVideoAnalytics,
  useCommerceAnalytics,
  useErrorAnalytics,
  useEngagementAnalytics,
  useAnalyticsInitialization,
};
