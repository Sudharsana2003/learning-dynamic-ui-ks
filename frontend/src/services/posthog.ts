/**
 * PostHog Analytics Client for React Native
 *
 * Provides centralized analytics tracking for the mobile app.
 * Tracks user behavior, screen views, and custom events.
 */

import PostHog from 'posthog-react-native';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import {
  getDeviceInfo,
  getNetworkInfo,
  getDeviceNetworkContext,
  getNetworkQualityCategory,
  isLowEndDevice,
  type DeviceInfo,
  type NetworkInfo,
} from '@/utils/deviceInfo';

// PostHog configuration
const POSTHOG_API_KEY = 'phc_vHCIpDblReR6000BnvPNS2EeEDsSXSYNWF7WWuR2cPA';
const POSTHOG_HOST = 'https://us.i.posthog.com';

// Initialize PostHog client
let posthogClient: PostHog | null = null;

// Cache device info (static, doesn't change)
let cachedDeviceInfo: DeviceInfo | null = null;

// Super properties: included with every tracked event at no extra cost.
// Use registerSuperProperties() to set/update them.
let superProperties: Record<string, any> = {};

/**
 * Initialize PostHog analytics client
 * Call this once at app startup
 */
export const initializePostHog = async (): Promise<void> => {
  try {
    posthogClient = new PostHog(POSTHOG_API_KEY, {
      host: POSTHOG_HOST,
    });

    // Cache device info for performance (now async)
    cachedDeviceInfo = await getDeviceInfo();

    console.log('[PostHog] Client initialized successfully');
    console.log('[PostHog] Device:', cachedDeviceInfo.device_make, cachedDeviceInfo.device_model);
    console.log('[PostHog] OS:', cachedDeviceInfo.os_name, cachedDeviceInfo.os_version);
    console.log(
      '[PostHog] Screen:',
      `${cachedDeviceInfo.screen_width}x${cachedDeviceInfo.screen_height} @ ${cachedDeviceInfo.screen_ppi}ppi (${cachedDeviceInfo.screen_density_bucket})`
    );
    console.log('[PostHog] Font scale:', cachedDeviceInfo.screen_font_scale);
    console.log(
      '[PostHog] Notifications:',
      cachedDeviceInfo.notifications_enabled ? 'Enabled' : 'Disabled'
    );
    console.log(
      '[PostHog] Locale:',
      cachedDeviceInfo.user_locale,
      '|',
      cachedDeviceInfo.user_timezone
    );
    console.log('[PostHog] Low-end device:', isLowEndDevice());
  } catch (error) {
    console.error('[PostHog] Failed to initialize:', error);
  }
};

/**
 * Get the PostHog client instance
 */
export const getPostHog = (): PostHog | null => {
  if (!posthogClient) {
    console.warn('[PostHog] Client not initialized. Call initializePostHog() first.');
  }
  return posthogClient;
};

/**
 * Identify a user with their properties
 * Automatically includes device information
 *
 * @param userId - Unique user identifier
 * @param properties - User properties (email, name, etc.)
 */
export const identifyUser = async (
  userId: string | number,
  properties?: Record<string, any>
): Promise<void> => {
  const client = getPostHog();
  if (!client) return;

  try {
    // Get device info from cache or fetch fresh
    const deviceInfo = cachedDeviceInfo || (await getDeviceInfo());

    // Get current network info
    const networkInfo = await getNetworkInfo();

    client.identify(String(userId), {
      ...properties,
      // Device Hardware
      $device_make: deviceInfo.device_make,
      $device_model: deviceInfo.device_model,
      $device_year: deviceInfo.device_year,
      $is_low_end_device: isLowEndDevice(),

      // Operating System
      $os_name: deviceInfo.os_name,
      $os_version: deviceInfo.os_version,

      // Screen
      $screen_width: deviceInfo.screen_width,
      $screen_height: deviceInfo.screen_height,
      $screen_scale: deviceInfo.screen_scale,
      $screen_ppi: deviceInfo.screen_ppi,
      $screen_density_bucket: deviceInfo.screen_density_bucket,
      $screen_font_scale: deviceInfo.screen_font_scale,

      // App
      $app_version: deviceInfo.app_version,
      $app_build_number: deviceInfo.app_build_number,
      $platform: deviceInfo.platform,

      // User Preferences
      $notifications_enabled: deviceInfo.notifications_enabled,
      $user_locale: deviceInfo.user_locale,
      $user_timezone: deviceInfo.user_timezone,

      // Network (current state at identification time)
      initial_connection_type: networkInfo.connection_type,
      initial_network_quality: getNetworkQualityCategory(networkInfo),
    });

    console.log('[PostHog] User identified:', userId);
  } catch (error) {
    console.error('[PostHog] Failed to identify user:', error);
  }
};

/**
 * Register super properties that are included with every tracked event.
 * Call this whenever a user preference changes (e.g., zoom_to_fill).
 * These are free — PostHog charges per event, not per property.
 */
export const registerSuperProperties = (props: Record<string, any>): void => {
  superProperties = { ...superProperties, ...props };
};

/**
 * Track a custom event with automatic device and network context
 *
 * @param eventName - Name of the event (use [object]_[verb] format)
 * @param properties - Event properties
 * @param includeNetworkInfo - Whether to include real-time network info (default: true)
 */
export const trackEvent = async (
  eventName: string,
  properties?: Record<string, any>,
  includeNetworkInfo: boolean = true
): Promise<void> => {
  const client = getPostHog();
  if (!client) return;

  try {
    // Get device info from cache
    const deviceInfo = cachedDeviceInfo || (await getDeviceInfo());

    // Conditionally fetch network info (async operation)
    let networkInfo: NetworkInfo | null = null;
    if (includeNetworkInfo) {
      networkInfo = await getNetworkInfo();
    }

    const eventProperties: Record<string, any> = {
      ...superProperties,
      ...properties,

      // Device Context (cached, fast) - Use $ prefix for PostHog person properties
      $device_make: deviceInfo.device_make,
      $device_model: deviceInfo.device_model,
      $device_year: deviceInfo.device_year,
      $os_name: deviceInfo.os_name,
      $os_version: deviceInfo.os_version,
      $platform: deviceInfo.platform,
      $app_version: deviceInfo.app_version,
      $screen_width: deviceInfo.screen_width,
      $screen_height: deviceInfo.screen_height,
      $screen_ppi: deviceInfo.screen_ppi,
      $screen_density_bucket: deviceInfo.screen_density_bucket,
      $screen_font_scale: deviceInfo.screen_font_scale,
      $is_low_end_device: isLowEndDevice(),
      $notifications_enabled: deviceInfo.notifications_enabled,
      $user_locale: deviceInfo.user_locale,
      $user_timezone: deviceInfo.user_timezone,
    };

    // Add network info if requested
    if (networkInfo) {
      eventProperties.$network_connection_type = networkInfo.connection_type;
      eventProperties.$network_is_connected = networkInfo.is_connected;
      eventProperties.$network_quality = getNetworkQualityCategory(networkInfo);

      // Add cellular details if on mobile network
      if (networkInfo.cellular_generation) {
        eventProperties.$network_cellular_generation = networkInfo.cellular_generation;
      }

      // Add speed metrics if available
      if (networkInfo.downlink_speed !== null) {
        eventProperties.$network_downlink_speed_mbps =
          Math.round(networkInfo.downlink_speed * 10) / 10;
      }

      if (networkInfo.effective_type) {
        eventProperties.$network_effective_type = networkInfo.effective_type;
      }

      if (networkInfo.is_connection_expensive !== null) {
        eventProperties.$network_is_expensive = networkInfo.is_connection_expensive;
      }
    }

    client.capture(eventName, eventProperties);

    console.log('[PostHog] Event tracked:', eventName, properties);
  } catch (error) {
    console.error('[PostHog] Failed to track event:', error);
  }
};

/**
 * Track screen view
 *
 * @param screenName - Name of the screen
 * @param properties - Additional properties
 */
export const trackScreenView = async (
  screenName: string,
  properties?: Record<string, any>
): Promise<void> => {
  await trackEvent('$screen', {
    ...properties,
    $screen_name: screenName,
  });
};

/**
 * Fast event tracking without network info (for performance-critical events)
 * Use this for video loading, screen transitions, and other time-sensitive events
 *
 * @param eventName - Name of the event
 * @param properties - Event properties
 */
export const trackEventFast = async (
  eventName: string,
  properties?: Record<string, any>
): Promise<void> => {
  return trackEvent(eventName, properties, false); // Skip network info
};

/**
 * Fast screen view tracking without network info
 * Use this for video screens and other performance-critical screen transitions
 *
 * @param screenName - Name of the screen
 * @param properties - Additional properties
 */
export const trackScreenViewFast = async (
  screenName: string,
  properties?: Record<string, any>
): Promise<void> => {
  return trackEventFast('$screen', {
    ...properties,
    $screen_name: screenName,
  });
};

/**
 * Track network quality change during critical operations (e.g., video streaming)
 * Use this to understand how network changes affect user experience
 *
 * @param context - What the user was doing (e.g., 'video_playback', 'coin_purchase')
 * @param previousQuality - Previous network quality category
 * @param newQuality - New network quality category
 */
export const trackNetworkQualityChange = async (
  context: string,
  previousQuality: string,
  newQuality: string
): Promise<void> => {
  const networkInfo = await getNetworkInfo();

  await trackEvent(
    'network_quality_changed',
    {
      context,
      previous_quality: previousQuality,
      new_quality: newQuality,
      connection_type: networkInfo.connection_type,
      cellular_generation: networkInfo.cellular_generation,
      downlink_speed_mbps: networkInfo.downlink_speed
        ? Math.round(networkInfo.downlink_speed * 10) / 10
        : null,
      is_connected: networkInfo.is_connected,
    },
    false
  ); // Don't fetch network info again, we just did
};

/**
 * Check if a feature flag is enabled
 *
 * @param flagKey - Feature flag key
 * @returns Boolean indicating if flag is enabled
 */
export const isFeatureEnabled = async (flagKey: string): Promise<boolean> => {
  const client = getPostHog();
  if (!client) return false;

  try {
    const isEnabled = await client.isFeatureEnabled(flagKey);
    return isEnabled || false;
  } catch (error) {
    console.error('[PostHog] Failed to check feature flag:', error);
    return false;
  }
};

/**
 * Get feature flag value
 *
 * @param flagKey - Feature flag key
 * @returns Flag value (string, boolean, or undefined)
 */
export const getFeatureFlag = async (flagKey: string): Promise<string | boolean | undefined> => {
  const client = getPostHog();
  if (!client) return undefined;

  try {
    return await client.getFeatureFlag(flagKey);
  } catch (error) {
    console.error('[PostHog] Failed to get feature flag:', error);
    return undefined;
  }
};

/**
 * Reset user identity (on logout)
 * Clears all stored user data and generates new anonymous ID
 */
export const resetUser = (): void => {
  const client = getPostHog();
  if (!client) return;

  try {
    client.reset();
    console.log('[PostHog] User reset (logged out)');
  } catch (error) {
    console.error('[PostHog] Failed to reset user:', error);
  }
};

/**
 * Flush pending events (useful before app close)
 * Forces immediate sending of queued events
 */
export const flushEvents = async (): Promise<void> => {
  const client = getPostHog();
  if (!client) return;

  try {
    await client.flush();
    console.log('[PostHog] Events flushed');
  } catch (error) {
    console.error('[PostHog] Failed to flush events:', error);
  }
};

/**
 * Track app integrity events
 */
export const trackAppIntegrityEvent = async (
  event:
    | 'initialization_success'
    | 'initialization_failed'
    | 'token_generated'
    | 'token_generation_failed'
    | 'service_reset'
    | 'auth_integrity_skipped'
    | 'auth_integrity_init_failed'
    | 'auth_integrity_success',
  properties?: {
    platform?: string;
    context?: string;
    duration_ms?: number;
    error?: string;
  }
): Promise<void> => {
  const eventProperties: Record<string, any> = {};
  if (properties?.platform) eventProperties.platform = properties.platform;
  if (properties?.context) eventProperties.context = properties.context;
  if (properties?.duration_ms !== undefined) eventProperties.duration_ms = properties.duration_ms;
  if (properties?.error) eventProperties.error = properties.error;

  await trackEvent(`app_integrity_${event}`, eventProperties);
};

/**
 * Track security violations or suspicious activity
 */
export const trackSecurityEvent = async (
  event: 'integrity_check_failed' | 'tampered_app_detected' | 'suspicious_behavior',
  properties?: {
    severity?: 'low' | 'medium' | 'high' | 'critical';
    details?: string;
    user_oid?: string;
    resource?: string;
  }
): Promise<void> => {
  const eventProperties: Record<string, any> = {
    severity: properties?.severity || 'medium',
  };
  if (properties?.details) eventProperties.details = properties.details;
  if (properties?.user_oid) eventProperties.user_oid = properties.user_oid;
  if (properties?.resource) eventProperties.resource = properties.resource;

  await trackEvent(`security_${event}`, eventProperties);
};

// Export client for advanced usage
export { PostHog };

// Export device/network utilities for direct use
export {
  getDeviceInfo,
  getNetworkInfo,
  getDeviceNetworkContext,
  getNetworkQualityCategory,
  isLowEndDevice,
} from '@/utils/deviceInfo';

export default {
  initialize: initializePostHog,
  identify: identifyUser,
  track: trackEvent,
  trackScreen: trackScreenView,
  trackNetworkChange: trackNetworkQualityChange,
  registerSuperProperties,
  isFeatureEnabled,
  getFeatureFlag,
  reset: resetUser,
  flush: flushEvents,
};
