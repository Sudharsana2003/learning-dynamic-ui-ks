/**
 * Device and Network Information Utility
 * 
 * Collects comprehensive device metadata and real-time network quality metrics
 * for analytics and debugging purposes.
 */

import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform, Dimensions, PixelRatio } from 'react-native';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { getLocales } from 'expo-localization';

/**
 * Device information interface
 */
export interface DeviceInfo {
  // Device Hardware
  device_make: string;           // Apple, Samsung, Google, etc.
  device_model: string;          // iPhone 14 Pro, Galaxy S23, etc.
  device_model_id: string;       // Internal model identifier
  device_year: number | null;    // Year device was released
  
  // Operating System
  os_name: string;               // iOS, Android
  os_version: string;            // 17.1, 14, etc.
  os_build_id: string | null;    // Build identifier
  
  // Screen Properties
  screen_width: number;          // Physical width in pixels
  screen_height: number;         // Physical height in pixels
  screen_scale: number;          // Pixel density scale (1x, 2x, 3x)
  screen_font_scale: number;     // User's font size multiplier (accessibility)
  screen_ppi: number;            // Pixels per inch (calculated)
  screen_density_bucket: string; // ldpi, mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi
  
  // App Context
  app_version: string;           // App version from package.json
  app_build_number: string;      // Build number
  platform: 'ios' | 'android';   // Normalized platform name
  
  // Device Capabilities
  is_device: boolean;            // True device vs simulator/emulator
  supports_biometrics: boolean;  // Face ID, Touch ID, etc.
  total_memory: number | null;   // Total device memory in bytes
  
  // User Preferences & Permissions
  notifications_enabled: boolean | null;  // Push notification permission status
  user_locale: string;                    // User's language/region (e.g., en-US)
  user_timezone: string;                  // User's timezone
}

/**
 * Network quality information interface
 */
export interface NetworkInfo {
  // Connection Status
  is_connected: boolean;         // Whether device has network
  connection_type: string;       // wifi, cellular, ethernet, none, unknown
  
  // Cellular Details (if applicable)
  cellular_generation: string | null;  // 2g, 3g, 4g, 5g
  
  // Connection Quality
  is_internet_reachable: boolean | null;  // Can reach internet servers
  effective_type: string | null;  // slow-2g, 2g, 3g, 4g (estimated)
  
  // Advanced Metrics (iOS/Android specific)
  downlink_speed: number | null;  // Mbps (if available)
  uplink_speed: number | null;    // Mbps (if available)
  
  // VPN/Proxy Detection
  is_connection_expensive: boolean;  // Cellular data costs money
}

/**
 * Combined device and network context
 */
export interface DeviceNetworkContext extends DeviceInfo, NetworkInfo {
  context_timestamp: string;  // ISO8601 timestamp when info was collected
}

/**
 * Get comprehensive device information
 * This is static information that doesn't change during app usage
 */
export const getDeviceInfo = async (): Promise<DeviceInfo> => {
  const { width, height } = Dimensions.get('window');
  const { fontScale } = Dimensions.get('window');
  const scale = PixelRatio.get();
  
  // Calculate PPI (pixels per inch)
  const diagonalPixels = Math.sqrt(width * width + height * height);
  const diagonalInches = Platform.OS === 'ios' 
    ? diagonalPixels / 163  // iOS standard
    : diagonalPixels / 160; // Android standard
  const ppi = Math.round(diagonalPixels / diagonalInches);
  
  // Determine density bucket
  const getDensityBucket = (): string => {
    if (ppi < 140) return 'ldpi';
    if (ppi < 200) return 'mdpi';
    if (ppi < 280) return 'hdpi';
    if (ppi < 400) return 'xhdpi';
    if (ppi < 560) return 'xxhdpi';
    return 'xxxhdpi';
  };
  
  // Get notification permission status
  const getNotificationStatus = async (): Promise<boolean | null> => {
    try {
      const settings = await Notifications.getPermissionsAsync();
      return settings.granted;
    } catch (error) {
      console.warn('Failed to check notification permission:', error);
      return null;
    }
  };
  
  // Get locale and timezone
  const locales = getLocales();
  const primaryLocale = locales[0];
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const notificationStatus = await getNotificationStatus();

  return {
    // Device Hardware
    device_make: Device.manufacturer || 'unknown',
    device_model: Device.modelName || 'unknown',
    // Fallback: Use modelName if modelId is unknown
    device_model_id: Device.modelId !== 'unknown' && Device.modelId !== null 
      ? Device.modelId 
      : Device.modelName || 'unknown',
    device_year: Device.deviceYearClass || null,
    
    // Operating System
    os_name: Device.osName || Platform.OS,
    os_version: Device.osVersion || 'unknown',
    os_build_id: Device.osBuildId || null,
    
    // Screen Properties
    screen_width: Math.round(width),
    screen_height: Math.round(height),
    screen_scale: scale,
    screen_font_scale: fontScale,
    screen_ppi: ppi,
    screen_density_bucket: getDensityBucket(),
    
    // App Context
    app_version: Constants.expoConfig?.version || 'unknown',
    app_build_number: Constants.expoConfig?.ios?.buildNumber || 
                      Constants.expoConfig?.android?.versionCode?.toString() || 
                      'unknown',
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    
    // Device Capabilities
    is_device: Device.isDevice,
    supports_biometrics: Device.supportedCpuArchitectures?.length ? true : false,
    total_memory: Device.totalMemory || null,
    
    // User Preferences & Permissions
    notifications_enabled: notificationStatus,
    user_locale: primaryLocale?.languageTag || 'unknown',
    user_timezone: timezone,
  };
};

/**
 * Get current network information
 * This is dynamic information that changes as network conditions change
 */
export const getNetworkInfo = async (): Promise<NetworkInfo> => {
  try {
    const netInfoState: NetInfoState = await NetInfo.fetch();
    
    return {
      // Connection Status
      is_connected: netInfoState.isConnected ?? false,
      connection_type: netInfoState.type || 'unknown',
      
      // Cellular Details
      cellular_generation: netInfoState.type === 'cellular' 
        ? (netInfoState.details as any)?.cellularGeneration || null
        : null,
      
      // Connection Quality
      is_internet_reachable: netInfoState.isInternetReachable ?? null,
      effective_type: (netInfoState.details as any)?.effectiveConnectionType || null,
      
      // Advanced Metrics
      downlink_speed: (netInfoState.details as any)?.downlink || null,
      uplink_speed: (netInfoState.details as any)?.uplink || null,
      
      // Cost Detection
      is_connection_expensive: netInfoState.type === 'cellular',
    };
  } catch (error) {
    console.error('[DeviceInfo] Failed to fetch network info:', error);
    
    // Return minimal fallback
    return {
      is_connected: false,
      connection_type: 'unknown',
      cellular_generation: null,
      is_internet_reachable: null,
      effective_type: null,
      downlink_speed: null,
      uplink_speed: null,
      is_connection_expensive: false,
    };
  }
};

/**
 * Get complete device and network context
 * Combines static device info with current network state
 */
export const getDeviceNetworkContext = async (): Promise<DeviceNetworkContext> => {
  const deviceInfo = await getDeviceInfo();
  const networkInfo = await getNetworkInfo();
  
  return {
    ...deviceInfo,
    ...networkInfo,
    context_timestamp: new Date().toISOString(),
  };
};

/**
 * Format device info for logging/display
 */
export const formatDeviceInfo = (info: DeviceInfo): string => {
  return `${info.device_make} ${info.device_model} | ${info.os_name} ${info.os_version} | ${info.screen_width}x${info.screen_height} @${info.screen_scale}x`;
};

/**
 * Format network info for logging/display
 */
export const formatNetworkInfo = (info: NetworkInfo): string => {
  const connectionType = info.cellular_generation 
    ? `${info.connection_type} (${info.cellular_generation})`
    : info.connection_type;
    
  const speed = info.downlink_speed 
    ? ` | ${info.downlink_speed.toFixed(1)} Mbps`
    : '';
    
  return `${connectionType}${speed} | ${info.is_connected ? 'Connected' : 'Disconnected'}`;
};

/**
 * Subscribe to network changes
 * Useful for tracking when network quality degrades during video playback
 */
export const subscribeToNetworkChanges = (
  callback: (networkInfo: NetworkInfo) => void
): (() => void) => {
  const unsubscribe = NetInfo.addEventListener(async (state) => {
    const networkInfo = await getNetworkInfo();
    callback(networkInfo);
  });
  
  return unsubscribe;
};

/**
 * Check if device is low-end (for performance optimization)
 */
export const isLowEndDevice = (): boolean => {
  const deviceYear = Device.deviceYearClass;
  const totalMemory = Device.totalMemory;
  
  // Consider device low-end if:
  // 1. Released before 2018, OR
  // 2. Has less than 2GB RAM
  return (
    (deviceYear !== null && deviceYear < 2018) ||
    (totalMemory !== null && totalMemory < 2 * 1024 * 1024 * 1024) // 2GB in bytes
  );
};

/**
 * Get network quality category for analytics
 */
export const getNetworkQualityCategory = (networkInfo: NetworkInfo): string => {
  if (!networkInfo.is_connected) {
    return 'offline';
  }
  
  if (networkInfo.connection_type === 'wifi' || networkInfo.connection_type === 'ethernet') {
    return 'excellent';
  }
  
  if (networkInfo.cellular_generation === '5g') {
    return 'excellent';
  }
  
  if (networkInfo.cellular_generation === '4g') {
    return networkInfo.effective_type === 'slow-2g' || networkInfo.effective_type === '2g' 
      ? 'poor' 
      : 'good';
  }
  
  if (networkInfo.cellular_generation === '3g') {
    return 'fair';
  }
  
  if (networkInfo.cellular_generation === '2g') {
    return 'poor';
  }
  
  return 'unknown';
};

/**
 * OTT Intelligence Helpers
 * Platform-specific insights for video streaming optimization
 */

/**
 * Determine optimal video quality tier based on device capabilities
 * Returns recommended max quality: '360p', '480p', '720p', '1080p', '4k'
 */
export const getRecommendedVideoQuality = async (): Promise<string> => {
  const deviceInfo = await getDeviceInfo();
  const networkInfo = await getNetworkInfo();
  
  // Check if low-end device
  if (isLowEndDevice()) {
    return '480p';
  }
  
  // Check network quality
  const networkQuality = getNetworkQualityCategory(networkInfo);
  
  // Poor network - limit quality
  if (networkQuality === 'poor' || networkQuality === 'offline') {
    return '360p';
  }
  
  // Fair network - moderate quality
  if (networkQuality === 'fair') {
    return '480p';
  }
  
  // Check screen resolution
  const { screen_width, screen_height, screen_ppi } = deviceInfo;
  const maxDimension = Math.max(screen_width, screen_height);
  
  // 4K capable device with excellent network
  if (maxDimension >= 2160 && screen_ppi > 400 && networkQuality === 'excellent') {
    return '4k';
  }
  
  // 1080p capable device
  if (maxDimension >= 1920) {
    return networkQuality === 'excellent' ? '1080p' : '720p';
  }
  
  // 720p capable device
  if (maxDimension >= 1280) {
    return '720p';
  }
  
  // Default to 480p
  return '480p';
};

/**
 * Check if device likely has accessibility features enabled
 * Useful for optimizing UI and providing accessible content
 */
export const hasAccessibilityFeaturesEnabled = async (): Promise<boolean> => {
  const deviceInfo = await getDeviceInfo();
  
  // Font scale > 1.3 typically indicates accessibility settings
  return deviceInfo.screen_font_scale > 1.3;
};

/**
 * Estimate data usage tier for the user
 * Helps understand if user is likely on limited data plan
 */
export const getDataUsageProfile = async (): Promise<'unlimited' | 'moderate' | 'limited'> => {
  const networkInfo = await getNetworkInfo();
  
  // WiFi users likely have unlimited
  if (networkInfo.connection_type === 'wifi' || networkInfo.connection_type === 'ethernet') {
    return 'unlimited';
  }
  
  // 5G users often have moderate to unlimited
  if (networkInfo.cellular_generation === '5g') {
    return 'moderate';
  }
  
  // Lower-tier cellular suggests limited data
  if (networkInfo.cellular_generation === '2g' || networkInfo.cellular_generation === '3g') {
    return 'limited';
  }
  
  // 4G - assume moderate
  return 'moderate';
};

/**
 * Calculate device performance score (0-100)
 * Composite score for UI/UX optimization decisions
 */
export const getDevicePerformanceScore = async (): Promise<number> => {
  const deviceInfo = await getDeviceInfo();
  let score = 50; // Base score
  
  // Device year (0-30 points)
  if (deviceInfo.device_year) {
    const age = new Date().getFullYear() - deviceInfo.device_year;
    if (age <= 1) score += 30;
    else if (age <= 2) score += 25;
    else if (age <= 3) score += 20;
    else if (age <= 4) score += 15;
    else if (age <= 5) score += 10;
    else score += 5;
  }
  
  // Memory (0-20 points)
  if (deviceInfo.total_memory) {
    const memoryGB = deviceInfo.total_memory / (1024 * 1024 * 1024);
    if (memoryGB >= 8) score += 20;
    else if (memoryGB >= 6) score += 15;
    else if (memoryGB >= 4) score += 10;
    else if (memoryGB >= 2) score += 5;
  }
  
  // Screen quality (0-10 points)
  if (deviceInfo.screen_ppi > 500) score += 10;
  else if (deviceInfo.screen_ppi > 400) score += 8;
  else if (deviceInfo.screen_ppi > 300) score += 6;
  else if (deviceInfo.screen_ppi > 200) score += 4;
  
  // High resolution display (0-10 points)
  const maxDimension = Math.max(deviceInfo.screen_width, deviceInfo.screen_height);
  if (maxDimension >= 2160) score += 10;
  else if (maxDimension >= 1920) score += 8;
  else if (maxDimension >= 1280) score += 6;
  else if (maxDimension >= 720) score += 4;
  
  return Math.min(100, Math.max(0, score));
};

/**
 * Check if user is likely in a region with expensive data
 * Based on locale/timezone heuristics
 */
export const isDataExpensiveRegion = async (): Promise<boolean> => {
  const deviceInfo = await getDeviceInfo();
  
  // Regions known for expensive/limited mobile data
  const expensiveDataRegions = [
    'en-IN', 'hi-IN', 'ta-IN', 'te-IN', // India
    'en-PH', 'tl-PH', // Philippines
    'en-NG', // Nigeria
    'en-ZA', // South Africa
    'en-PK', // Pakistan
    'en-BD', // Bangladesh
    'id-ID', // Indonesia
    'vi-VN', // Vietnam
    'th-TH', // Thailand
  ];
  
  return expensiveDataRegions.some(region => 
    deviceInfo.user_locale.startsWith(region.split('-')[0])
  );
};

export default {
  getDeviceInfo,
  getNetworkInfo,
  getDeviceNetworkContext,
  formatDeviceInfo,
  formatNetworkInfo,
  subscribeToNetworkChanges,
  isLowEndDevice,
  getNetworkQualityCategory,
  // OTT Intelligence
  getRecommendedVideoQuality,
  hasAccessibilityFeaturesEnabled,
  getDataUsageProfile,
  getDevicePerformanceScore,
  isDataExpensiveRegion,
};
