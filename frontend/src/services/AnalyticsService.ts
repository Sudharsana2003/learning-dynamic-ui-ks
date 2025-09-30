/**
 * Analytics Service for KathaiShorts
 *
 * Centralized service for tracking user interactions, app events, and user behavior.
 * Handles event logging, session management, offline queuing, and data transmission
 * to the backend analytics system.
 *
 * @version 1.0.0
 * @created 2025-09-27
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Dimensions } from 'react-native';
import Constants from 'expo-constants';
import NetInfo from '@react-native-community/netinfo';
import { API_BASE_URL } from '../config/apiConfig';

// Types for analytics events
export interface AnalyticsEventData {
  event_type: string;
  user_id?: string | null;
  session_id: string;
  timestamp: string;
  episode_id?: string | null;
  show_id?: string | null;
  device_type: string;
  metadata?: Record<string, any>;
}

export interface AnalyticsConfig {
  apiEndpoint: string;
  batchSize: number;
  flushInterval: number;
  maxRetries: number;
  enableDebugLogging: boolean;
  enabled: boolean;
}

class AnalyticsService {
  private static instance: AnalyticsService;
  private sessionId: string | null = null;
  private userId: string | null = null;
  private eventQueue: AnalyticsEventData[] = [];
  private config: AnalyticsConfig;
  private flushTimer: NodeJS.Timeout | null = null;
  private isOnline: boolean = true;

  private constructor() {
    // Default configuration
    this.config = {
      apiEndpoint: `${API_BASE_URL}/analytics/api/events/`,
      batchSize: 10,
      flushInterval: 30000, // 30 seconds
      maxRetries: 3,
      enableDebugLogging: __DEV__,
      enabled: false // Can be set to false to completely disable analytics
    };

    if (!__DEV__) {
      this.initializeNetworkListener();
      this.startPeriodicFlush();
    }
  }

  /**
   * Get singleton instance of AnalyticsService
   */
  public static getInstance(): AnalyticsService {
    if (!AnalyticsService.instance) {
      AnalyticsService.instance = new AnalyticsService();
    }
    return AnalyticsService.instance;
  }

  /**
   * Initialize analytics service with user context and session
   */
  public async initialize(userId?: string): Promise<void> {
    try {
      // Set user ID if provided
      this.userId = userId || null;

      // Generate or retrieve session ID
      this.sessionId = await this.getOrCreateSessionId();

      // Restore queued events from storage
      await this.restoreQueuedEvents();

      if (this.config.enableDebugLogging) {
        console.log("[Analytics] Service initialized", {
          sessionId: this.sessionId,
          userId: this.userId,
          queueSize: this.eventQueue.length,
        });
      }

      // Log service initialization
      this.logEvent("analytics_service_init", {
        app_version: Constants.expoConfig?.version,
        platform: Platform.OS,
        platform_version: Platform.Version,
        screen_dimensions: this.getScreenDimensions(),
      });
    } catch (error) {
      // Only log in debug mode to reduce console noise
      if (this.config.enableDebugLogging) {
        console.warn('[Analytics] Initialization failed:', error);
      }
    }
  }

  /**
   * Set user ID for event attribution
   */
  public setUserId(userId: string | null): void {
    this.userId = userId;

    if (userId) {
      this.logEvent("user_identified", {
        user_id: userId,
        identification_timestamp: new Date().toISOString(),
      });
    }
  }

  /**
   * Enable or disable analytics
   */
  public setEnabled(enabled: boolean): void {
    this.config.enabled = enabled;
    if (this.config.enableDebugLogging) {
      console.log(`[Analytics] Analytics ${enabled ? 'enabled' : 'disabled'}`);
    }
  }

  /**
   * Log an analytics event
   */
  public logEvent(eventType: string, metadata: Record<string, any> = {}): void {
    try {
      // Early return if analytics is disabled
      if (!this.config.enabled) {
        return;
      }

      if (!this.sessionId) {
        console.warn(
          "[Analytics] Session not initialized, skipping event:",
          eventType
        );
        return;
      }

      const eventData: AnalyticsEventData = {
        event_type: eventType,
        user_id: this.userId,
        session_id: this.sessionId,
        timestamp: new Date().toISOString(),
        device_type: Platform.OS,
        metadata: {
          ...metadata,
          app_version: Constants.expoConfig?.version,
          platform_version: Platform.Version,
          is_dev: __DEV__,
        },
      };

      // Add episode/show context if provided
      if (metadata.episode_id) {
        eventData.episode_id = metadata.episode_id;
      }
      if (metadata.show_id) {
        eventData.show_id = metadata.show_id;
      }

      // Add to queue
      this.eventQueue.push(eventData);

      if (this.config.enableDebugLogging) {
        console.log("[Analytics] Event logged:", eventType, metadata);
      }

      // Auto-flush if queue is full or if we're online
      if (this.eventQueue.length >= this.config.batchSize || this.isOnline) {
        this.flushEvents();
      }
    } catch (error) {
      // Only log in debug mode to reduce console noise
      if (this.config.enableDebugLogging) {
        console.warn('[Analytics] Failed to log event:', eventType, error);
      }
    }
  }

  /**
   * App Lifecycle Events
   */
  public logAppOpen(): void {
    this.logEvent("app_open", {
      launch_timestamp: new Date().toISOString(),
      device_info: this.getDeviceInfo(),
    });
  }

  public logAppBackground(sessionDuration?: number): void {
    this.logEvent("app_background", {
      session_duration: sessionDuration,
      background_timestamp: new Date().toISOString(),
    });
  }

  public logAppTerminate(): void {
    this.logEvent("app_terminate", {
      terminate_timestamp: new Date().toISOString(),
    });
    // Force flush on app terminate
    this.flushEventsSync();
  }

  /**
   * User Authentication Events
   */
  public logUserRegistration(method: string, userId: string): void {
    this.setUserId(userId);
    this.logEvent("user_registration", {
      registration_method: method,
      user_id: userId,
      registration_timestamp: new Date().toISOString(),
    });
  }

  public logUserLogin(method: string, userId: string): void {
    this.setUserId(userId);
    this.logEvent("user_login", {
      login_method: method,
      user_id: userId,
      login_timestamp: new Date().toISOString(),
    });
  }

  public logUserLogout(): void {
    this.logEvent("user_logout", {
      logout_timestamp: new Date().toISOString(),
    });
    this.setUserId(null);
  }

  /**
   * Content Discovery Events
   */
  public logShowView(showId: string, showTitle: string, genre?: string): void {
    this.logEvent("show_viewed", {
      show_id: showId,
      show_title: showTitle,
      show_genre: genre,
      view_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodeView(
    episodeId: string,
    showId: string,
    episodeTitle: string,
    source: string = "direct"
  ): void {
    this.logEvent("episode_view", {
      episode_id: episodeId,
      show_id: showId,
      episode_title: episodeTitle,
      source: source,
      view_timestamp: new Date().toISOString(),
    });
  }

  public logSearch(query: string, resultsCount: number = 0): void {
    this.logEvent("search_performed", {
      search_query: query,
      results_count: resultsCount,
      search_timestamp: new Date().toISOString(),
    });
  }

  /**
   * Video Player Events
   */
  public logEpisodeStart(
    episodeId: string,
    quality?: string,
    audioTrack?: string
  ): void {
    this.logEvent("episode_start", {
      episode_id: episodeId,
      quality: quality,
      audio_track: audioTrack,
      start_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodePause(
    episodeId: string,
    position: number,
    watchDuration: number
  ): void {
    this.logEvent("episode_pause", {
      episode_id: episodeId,
      position_seconds: position,
      watch_duration: watchDuration,
      pause_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodeResume(episodeId: string, position: number): void {
    this.logEvent("episode_resume", {
      episode_id: episodeId,
      position_seconds: position,
      resume_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodeComplete(
    episodeId: string,
    totalDuration: number,
    watchDuration: number
  ): void {
    const completionPercentage = (watchDuration / totalDuration) * 100;
    this.logEvent("episode_complete", {
      episode_id: episodeId,
      total_duration: totalDuration,
      watch_duration: watchDuration,
      completion_percentage: completionPercentage,
      complete_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodeSeek(
    episodeId: string,
    fromPosition: number,
    toPosition: number
  ): void {
    this.logEvent("episode_seek", {
      episode_id: episodeId,
      from_position: fromPosition,
      to_position: toPosition,
      seek_direction: toPosition > fromPosition ? "forward" : "backward",
      seek_distance: Math.abs(toPosition - fromPosition),
      seek_timestamp: new Date().toISOString(),
    });
  }

  public logQualityChange(
    episodeId: string,
    oldQuality: string,
    newQuality: string,
    position: number
  ): void {
    this.logEvent("episode_quality_change", {
      episode_id: episodeId,
      old_quality: oldQuality,
      new_quality: newQuality,
      position_seconds: position,
      change_timestamp: new Date().toISOString(),
    });
  }

  public logAudioTrackChange(
    episodeId: string,
    oldTrack: string,
    newTrack: string,
    position: number
  ): void {
    this.logEvent("episode_audio_change", {
      episode_id: episodeId,
      old_track: oldTrack,
      new_track: newTrack,
      position_seconds: position,
      change_timestamp: new Date().toISOString(),
    });
  }

  /**
   * Commerce Events
   */
  public logCoinPurchaseStart(
    packageId: string,
    coinAmount: number,
    price: number
  ): void {
    this.logEvent("coin_purchase_start", {
      package_id: packageId,
      coin_amount: coinAmount,
      price_usd: price,
      purchase_start_timestamp: new Date().toISOString(),
    });
  }

  public logCoinPurchaseComplete(
    packageId: string,
    coinAmount: number,
    price: number,
    paymentMethod: string
  ): void {
    this.logEvent("coin_purchase", {
      package_id: packageId,
      coin_amount: coinAmount,
      price_usd: price,
      payment_method: paymentMethod,
      purchase_complete_timestamp: new Date().toISOString(),
    });
  }

  public logCoinPurchaseFailed(packageId: string, errorReason: string): void {
    this.logEvent("coin_purchase_failed", {
      package_id: packageId,
      error_reason: errorReason,
      failure_timestamp: new Date().toISOString(),
    });
  }

  public logEpisodeUnlock(
    episodeId: string,
    coinsSpent: number,
    unlockMethod: string
  ): void {
    this.logEvent("episode_unlock", {
      episode_id: episodeId,
      coins_spent: coinsSpent,
      unlock_method: unlockMethod,
      unlock_timestamp: new Date().toISOString(),
    });
  }

  /**
   * Navigation Events
   */
  public logScreenView(screenName: string, params?: Record<string, any>): void {
    this.logEvent("screen_view", {
      screen_name: screenName,
      screen_params: params,
      view_timestamp: new Date().toISOString(),
    });
  }

  /**
   * Private helper methods
   */
  private async getOrCreateSessionId(): Promise<string> {
    try {
      let sessionId = await AsyncStorage.getItem("analytics_session_id");

      if (!sessionId) {
        sessionId = this.generateSessionId();
        await AsyncStorage.setItem("analytics_session_id", sessionId);
      }

      return sessionId;
    } catch (error) {
      console.warn("[Analytics] Failed to get session ID:", error);
      return this.generateSessionId();
    }
  }

  private generateSessionId(): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 15);
    return `session_${timestamp}_${random}`;
  }

  private getDeviceInfo(): Record<string, any> {
    const { width, height } = Dimensions.get("window");

    return {
      platform: Platform.OS,
      platform_version: Platform.Version,
      screen_width: width,
      screen_height: height,
      app_version: Constants.expoConfig?.version,
      expo_version: Constants.expoVersion,
      device_name: Constants.deviceName || "Unknown",
    };
  }

  private getScreenDimensions(): string {
    const { width, height } = Dimensions.get("window");
    return `${width}x${height}`;
  }

  private initializeNetworkListener(): void {
    if (!__DEV__) {
      // Lazy import NetInfo to improve startup performance and only in production
      const NetInfo = require("@react-native-community/netinfo").default;

      // Initialize network state listener
      NetInfo.addEventListener((state: NetInfoState) => {
        this.isOnline = state.isConnected ?? false;

        // When we come back online, process queued events
        if (this.isOnline && this.eventQueue.length > 0) {
          this.flushEvents();
        }
      });

      // Get initial network state
      NetInfo.fetch().then((state: NetInfoState) => {
        this.isOnline = state.isConnected ?? false;
      });
    }
  }

  private startPeriodicFlush(): void {
    this.flushTimer = setInterval(() => {
      if (this.eventQueue.length > 0 && this.isOnline) {
        this.flushEvents();
      }
    }, this.config.flushInterval);
  }

  private async flushEvents(): Promise<void> {
    if (this.eventQueue.length === 0 || !this.isOnline) {
      return;
    }

    const eventsToSend = this.eventQueue.splice(0, this.config.batchSize);

    try {
      const response = await fetch(this.config.apiEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          events: eventsToSend,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      if (this.config.enableDebugLogging) {
        console.log(
          `[Analytics] Successfully sent ${eventsToSend.length} events`
        );
      }

      // Save remaining events to storage
      await this.saveQueuedEvents();
    } catch (error) {
      // Only log in debug mode to reduce console noise
      if (this.config.enableDebugLogging) {
        console.warn('[Analytics] Failed to send events:', error);
      }
      
      // Add events back to the beginning of the queue for retry
      this.eventQueue.unshift(...eventsToSend);

      // Save failed events to storage for later retry
      await this.saveQueuedEvents();
    }
  }

  private flushEventsSync(): void {
    // Synchronous flush for app termination
    // Note: This is limited in React Native, but we'll save to storage at least
    this.saveQueuedEvents();
  }

  private async saveQueuedEvents(): Promise<void> {
    try {
      if (this.eventQueue.length > 0) {
        await AsyncStorage.setItem(
          "analytics_queued_events",
          JSON.stringify(this.eventQueue)
        );
      } else {
        await AsyncStorage.removeItem("analytics_queued_events");
      }
    } catch (error) {
      console.warn("[Analytics] Failed to save queued events:", error);
    }
  }

  private async restoreQueuedEvents(): Promise<void> {
    try {
      const queuedEventsJson = await AsyncStorage.getItem(
        "analytics_queued_events"
      );

      if (queuedEventsJson) {
        const queuedEvents: AnalyticsEventData[] = JSON.parse(queuedEventsJson);
        this.eventQueue.push(...queuedEvents);

        if (this.config.enableDebugLogging) {
          console.log(
            `[Analytics] Restored ${queuedEvents.length} queued events`
          );
        }
      }
    } catch (error) {
      console.warn("[Analytics] Failed to restore queued events:", error);
    }
  }

  /**
   * Cleanup resources
   */
  public destroy(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }

    // Final flush
    this.flushEventsSync();
  }
}

// Export singleton instance
export default AnalyticsService.getInstance();
