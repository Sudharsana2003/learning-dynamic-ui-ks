/**
 * App Integrity Service
 *
 * Provides platform-specific app integrity verification:
 * - iOS: App Attest API
 * - Android: Play Integrity API
 *
 * Used to verify app authenticity during sensitive operations like authentication.
 */

// Graceful fallback for Expo Go or unsupported platforms
let AppIntegrity: any;
try {
  AppIntegrity = require('@expo/app-integrity');
} catch (e) {
  console.log('⚠️ App Integrity module not available (running in Expo Go or unsupported platform)');
  // Provide mock implementation for graceful fallback
  AppIntegrity = {
    isSupported: false,
    generateKeyAsync: () => Promise.reject(new Error('App Integrity not available in Expo Go')),
    attestKeyAsync: () => Promise.reject(new Error('App Integrity not available in Expo Go')),
    generateAssertionAsync: () =>
      Promise.reject(new Error('App Integrity not available in Expo Go')),
    prepareIntegrityTokenProviderAsync: () =>
      Promise.reject(new Error('App Integrity not available in Expo Go')),
    requestIntegrityCheckAsync: () =>
      Promise.reject(new Error('App Integrity not available in Expo Go')),
  };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export interface IntegrityResult {
  isSupported: boolean;
  token?: string;
  error?: string;
  platform: 'ios' | 'android' | 'unsupported';
}

// Configuration constants
const STORAGE_KEYS = {
  IOS_KEY_ID: 'app_integrity_ios_key_id',
  ANDROID_PROVIDER_READY: 'app_integrity_android_provider_ready',
} as const;

// Your Google Cloud Project Number (get this from Google Cloud Console)
// For production, set this in your .env file as EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER
const GOOGLE_CLOUD_PROJECT_NUMBER = process.env.EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER || '';

/**
 * App Integrity Service (Singleton)
 * Initializes and manages platform-specific integrity verification
 */
export class AppIntegrityService {
  private static instance: AppIntegrityService;
  private isInitialized = false;
  private initializationPromise: Promise<boolean> | null = null;

  private constructor() {}

  static getInstance(): AppIntegrityService {
    if (!AppIntegrityService.instance) {
      AppIntegrityService.instance = new AppIntegrityService();
    }
    return AppIntegrityService.instance;
  }

  /**
   * Initialize App Integrity service
   */
  async initialize(): Promise<boolean> {
    if (this.isInitialized) {
      return true;
    }

    if (this.initializationPromise) {
      return this.initializationPromise;
    }

    this.initializationPromise = this._performInitialization();
    return this.initializationPromise;
  }

  private async _performInitialization(): Promise<boolean> {
    console.log('🔐 [AppIntegrity] Starting initialization for platform:', Platform.OS);

    // Skip initialization in development mode
    if (__DEV__) {
      console.log('⚠️ [AppIntegrity] Skipping initialization in development mode');
      this.isInitialized = false;
      return false;
    }

    try {
      if (Platform.OS === 'ios') {
        console.log('🔐 [AppIntegrity] Initializing iOS App Attest...');
        await this._initializeIOS();
      } else if (Platform.OS === 'android') {
        console.log('🔐 [AppIntegrity] Initializing Android Play Integrity...');
        await this._initializeAndroid();
      }

      this.isInitialized = true;
      console.log('✅ [AppIntegrity] Initialization successful for', Platform.OS);

      // Import tracking function dynamically to avoid circular dependency
      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('initialization_success', { platform: Platform.OS });
      } catch (e) {
        console.log('[AppIntegrity] PostHog tracking unavailable');
      }

      return true;
    } catch (error) {
      console.error('❌ [AppIntegrity] Initialization failed:', error);
      console.log('📱 [AppIntegrity] Reason:', (error as Error).message);
      console.log(
        '⚠️ [AppIntegrity] This is NORMAL in Expo Go - app will use fallback authentication'
      );

      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('initialization_failed', {
          platform: Platform.OS,
          error: String(error),
        });
      } catch (e) {
        console.log('[AppIntegrity] PostHog tracking unavailable');
      }

      return false;
    }
  }

  /**
   * Initialize iOS App Attest
   */
  private async _initializeIOS(): Promise<void> {
    if (!AppIntegrity.isSupported) {
      throw new Error('App Attest is not supported on this device');
    }

    // Check if we already have a key ID stored
    const existingKeyId = await AsyncStorage.getItem(STORAGE_KEYS.IOS_KEY_ID);

    if (!existingKeyId) {
      // Generate new key if none exists
      const keyId = await AppIntegrity.generateKeyAsync();
      await AsyncStorage.setItem(STORAGE_KEYS.IOS_KEY_ID, keyId);
      console.log('[AppIntegrity] Generated new iOS App Attest key:', keyId);
    } else {
      console.log('[AppIntegrity] Using existing iOS App Attest key:', existingKeyId);
    }
  }

  /**
   * Initialize Android Play Integrity
   */
  private async _initializeAndroid(): Promise<void> {
    console.log(
      '🔐 [AppIntegrity] Android initialization - Project Number:',
      GOOGLE_CLOUD_PROJECT_NUMBER ? 'configured' : 'MISSING'
    );

    if (!GOOGLE_CLOUD_PROJECT_NUMBER) {
      console.error(
        '❌ [AppIntegrity] EXPO_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER environment variable is not set!'
      );
      console.error('❌ [AppIntegrity] Add this to your .env file or Expo dashboard');
      throw new Error('Google Cloud Project Number not configured - check environment variables');
    }

    try {
      // Always prepare the provider to ensure it's ready
      console.log('🔐 [AppIntegrity] Preparing Android Play Integrity provider...');
      await AppIntegrity.prepareIntegrityTokenProviderAsync(GOOGLE_CLOUD_PROJECT_NUMBER);
      await AsyncStorage.setItem(STORAGE_KEYS.ANDROID_PROVIDER_READY, 'true');
      console.log('✅ [AppIntegrity] Android Play Integrity provider prepared successfully');
    } catch (error) {
      console.error('❌ [AppIntegrity] Failed to prepare Android provider:', error);
      throw error;
    }
  }

  /**
   * Get integrity token for a specific request
   */
  async getIntegrityToken(challenge: string, context?: string): Promise<IntegrityResult> {
    const startTime = Date.now();

    console.log(
      '🔐 [AppIntegrity] getIntegrityToken called - Challenge:',
      challenge.substring(0, 20) + '...',
      'Context:',
      context
    );

    // Skip App Integrity in development mode
    if (__DEV__) {
      console.log('⚠️ [AppIntegrity] Skipping token generation in development mode');
      return {
        isSupported: false,
        platform: Platform.OS as 'ios' | 'android',
        error: 'Disabled in development mode',
      };
    }

    try {
      // Ensure service is initialized
      console.log(
        '🔐 [AppIntegrity] Checking initialization status - isInitialized:',
        this.isInitialized
      );
      const isReady = await this.initialize();
      if (!isReady) {
        console.error('❌ [AppIntegrity] Service not ready after initialization attempt');
        return {
          isSupported: false,
          platform: Platform.OS as 'ios' | 'android',
          error: 'Service initialization failed',
        };
      }
      console.log('✅ [AppIntegrity] Service is initialized and ready');

      let token: string;

      if (Platform.OS === 'ios') {
        token = await this._getIOSIntegrityToken(challenge);
      } else if (Platform.OS === 'android') {
        token = await this._getAndroidIntegrityToken(challenge);
      } else {
        return {
          isSupported: false,
          platform: 'unsupported',
          error: 'Platform not supported',
        };
      }

      const duration = Date.now() - startTime;

      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('token_generated', {
          platform: Platform.OS,
          context,
          duration_ms: duration,
        });
      } catch (e) {
        console.log('[AppIntegrity] PostHog tracking unavailable');
      }

      console.log('✅ [AppIntegrity] Token generated successfully');
      console.log('🔐 [AppIntegrity] Token preview:', token.substring(0, 50) + '...');
      console.log('🔐 [AppIntegrity] Token length:', token.length, 'bytes');

      return {
        isSupported: true,
        platform: Platform.OS as 'ios' | 'android',
        token,
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      console.error('[AppIntegrity] Failed to get integrity token:', error);

      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('token_generation_failed', {
          platform: Platform.OS,
          context,
          error: String(error),
          duration_ms: duration,
        });
      } catch (e) {
        console.log('[AppIntegrity] PostHog tracking unavailable');
      }

      return {
        isSupported: true, // The service supports it, but this request failed
        platform: Platform.OS as 'ios' | 'android',
        error: String(error),
      };
    }
  }

  /**
   * Get iOS App Attest assertion
   */
  private async _getIOSIntegrityToken(challenge: string): Promise<string> {
    const keyId = await AsyncStorage.getItem(STORAGE_KEYS.IOS_KEY_ID);
    if (!keyId) {
      throw new Error('No iOS key ID found. Service may not be properly initialized.');
    }

    try {
      // First try to generate an assertion (for existing attested keys)
      return await AppIntegrity.generateAssertionAsync(keyId, challenge);
    } catch (error) {
      // If assertion fails, the key might need attestation first
      console.log('[AppIntegrity] Assertion failed, attempting key attestation:', error);

      try {
        const attestationObject = await AppIntegrity.attestKeyAsync(keyId, challenge);
        return attestationObject;
      } catch (attestError) {
        // If attestation also fails, generate a new key
        console.log('[AppIntegrity] Attestation failed, generating new key:', attestError);
        const newKeyId = await AppIntegrity.generateKeyAsync();
        await AsyncStorage.setItem(STORAGE_KEYS.IOS_KEY_ID, newKeyId);

        // Attest the new key
        return await AppIntegrity.attestKeyAsync(newKeyId, challenge);
      }
    }
  }

  /**
   * Get Android Play Integrity token
   */
  private async _getAndroidIntegrityToken(requestData: string): Promise<string> {
    try {
      return await AppIntegrity.requestIntegrityCheckAsync(requestData);
    } catch (error: any) {
      // Handle provider expiration error
      if (error.code === 'ERR_APP_INTEGRITY_PROVIDER_INVALID') {
        console.log('[AppIntegrity] Provider expired, reinitializing...');
        await AsyncStorage.removeItem(STORAGE_KEYS.ANDROID_PROVIDER_READY);
        await this._initializeAndroid();
        return await AppIntegrity.requestIntegrityCheckAsync(requestData);
      }
      throw error;
    }
  }

  /**
   * Check if App Integrity is supported on current platform/device
   */
  isSupported(): boolean {
    if (Platform.OS === 'ios') {
      return AppIntegrity.isSupported;
    } else if (Platform.OS === 'android') {
      return true; // Play Integrity is available on most Android devices
    }
    return false;
  }

  /**
   * Reset stored keys/tokens (useful for testing or on app reinstall)
   */
  async reset(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.IOS_KEY_ID,
        STORAGE_KEYS.ANDROID_PROVIDER_READY,
      ]);
      this.isInitialized = false;
      this.initializationPromise = null;

      try {
        const { trackAppIntegrityEvent } = await import('@/services/posthog');
        await trackAppIntegrityEvent('service_reset', { platform: Platform.OS });
      } catch (e) {
        console.log('[AppIntegrity] PostHog tracking unavailable');
      }

      console.log('[AppIntegrity] Service reset');
    } catch (error) {
      console.error('[AppIntegrity] Failed to reset service:', error);
    }
  }

  /**
   * Create a challenge hash for specific actions
   */
  static createActionChallenge(action: string, userId?: string, timestamp?: number): string {
    const ts = timestamp || Date.now();
    const base = `${action}:${userId || 'anonymous'}:${ts}`;

    // Simple hash function - in production you might want a more robust one
    let hash = 0;
    for (let i = 0; i < base.length; i++) {
      const char = base.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32-bit integer
    }

    return `${Math.abs(hash).toString(16)}:${ts}`;
  }
}

// Convenience singleton export
export const appIntegrityService = AppIntegrityService.getInstance();

/**
 * Get integrity token for authentication
 */
export async function getAuthIntegrityToken(userId: string): Promise<IntegrityResult> {
  const challenge = AppIntegrityService.createActionChallenge('auth', userId);
  return appIntegrityService.getIntegrityToken(challenge, 'authentication');
}

export default AppIntegrityService;
