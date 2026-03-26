/**
 * App Initialization Hook
 *
 * Centralized application initialization logic handling:
 * - Authentication validation
 * - Cache management and cleanup
 * - Network connectivity checks
 * - Third-party service initialization (Sentry, Clarity, RevenueCat)
 * - Font loading
 * - Performance monitoring
 *
 * Replaces scattered initialization logic with a single source of truth.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../i18n';
import { getDeviceLanguage } from '../i18n';
import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_600SemiBold_Italic,
  Roboto_400Regular,
  Roboto_700Bold,
} from '@expo-google-fonts/roboto';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { safeSentry, safeClarity, safePurchases } from '../utils/nativeModuleGuards';
import { setClarityAuthStatus, initializeClarity } from '../utils/clarityUtils';
import { authManager } from '../utils/AuthManager';
import { performCacheCleanup, getCacheStats } from '../utils/cacheManager';
import { useNetworkCheck } from './useNetworkCheck';
import FeatureFlagService from '../services/FeatureFlagService';

/**
 * Initialization phases for granular progress tracking
 */
export enum InitializationPhase {
  SPLASH = 'splash',
  FONTS = 'fonts',
  NETWORK = 'network',
  CACHE = 'cache',
  AUTH = 'auth',
  SERVICES = 'services',
  READY = 'ready',
}

/**
 * Initialization error types for specific error handling
 */
export enum InitializationErrorType {
  NETWORK_ERROR = 'network_error',
  AUTH_ERROR = 'auth_error',
  CACHE_ERROR = 'cache_error',
  FONT_ERROR = 'font_error',
  SERVICE_ERROR = 'service_error',
  UNKNOWN_ERROR = 'unknown_error',
}

export interface InitializationError {
  type: InitializationErrorType;
  message: string;
  userMessage: string;
  retryable: boolean;
  error?: any;
}

export interface InitializationState {
  // Status flags
  isInitialized: boolean;
  isAuthenticated: boolean;
  showSplash: boolean;

  // Progress tracking
  currentPhase: InitializationPhase;
  progress: number; // 0-100

  // Error handling
  error: InitializationError | null;

  // Cache info
  cacheSize: number;
  cacheCleared: boolean;

  // Network status
  networkConnected: boolean;

  // Font loading
  fontsLoaded: boolean;

  // Third-party services
  servicesInitialized: {
    sentry: boolean;
    clarity: boolean;
    revenueCat: boolean;
  };
}

interface UseAppInitializationOptions {
  minSplashDuration?: number; // Minimum splash time in ms (default: 2000)
  maxSplashDuration?: number; // Maximum splash time in ms (default: 8000)
  enableCacheCleanup?: boolean;
  cacheMaxAge?: number; // days
  enablePerformanceMonitoring?: boolean;
  autoRetryOnError?: boolean;
  maxRetries?: number;
}

const DEFAULT_OPTIONS: UseAppInitializationOptions = {
  minSplashDuration: 2000, // 2 seconds minimum for good UX
  maxSplashDuration: 8000, // 8 seconds maximum safety timeout
  enableCacheCleanup: true,
  cacheMaxAge: 7,
  enablePerformanceMonitoring: true,
  autoRetryOnError: true,
  maxRetries: 3,
};

/**
 * Main app initialization hook
 *
 * Handles all initialization tasks with proper error handling and retry logic.
 * Returns current state and utility functions for manual control.
 */
export const useAppInitialization = (options: UseAppInitializationOptions = {}) => {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  const [state, setState] = useState<InitializationState>({
    isInitialized: false,
    isAuthenticated: false,
    showSplash: true, // Controlled by splash animation finish
    currentPhase: InitializationPhase.SPLASH,
    progress: 0,
    error: null,
    cacheSize: 0,
    cacheCleared: false,
    networkConnected: false,
    fontsLoaded: false,
    servicesInitialized: {
      sentry: false,
      clarity: false,
      revenueCat: false,
    },
  });

  const retryCountRef = useRef(0);
  const initStartTimeRef = useRef<number>(Date.now());
  const splashStartTimeRef = useRef<number>(Date.now());
  const splashDismissedRef = useRef(false); // Track if splash has been dismissed
  const isInitialLoadRef = useRef(true); // Track if this is the initial app load
  const [retryTrigger, setRetryTrigger] = useState(0); // Trigger for retries

  // Load fonts
  const [fontsLoaded, fontError] = useFonts({
    Roboto_600SemiBold,
    Roboto_600SemiBold_Italic,
    Roboto_400Regular,
    Roboto_700Bold,
  });

  // Log font loading issues for debugging
  useEffect(() => {
    if (fontError) {
      console.error('[Init] Font loading error:', fontError);
    }
    console.log('[Init] Fonts loaded:', fontsLoaded, 'Error:', fontError?.message || 'none');
  }, [fontsLoaded, fontError]);

  // Network connectivity
  const { isChecking: isCheckingNetwork, checkNetwork } = useNetworkCheck();

  /**
   * Update initialization phase and progress
   */
  const updatePhase = useCallback((phase: InitializationPhase, progress: number) => {
    setState((prev) => ({
      ...prev,
      currentPhase: phase,
      progress: Math.min(100, Math.max(0, progress)),
    }));
  }, []);

  /**
   * Set initialization error
   */
  const setError = useCallback((error: InitializationError) => {
    console.error(`[Init Error] ${error.type}: ${error.message}`, error.error);
    setState((prev) => ({
      ...prev,
      error,
    }));
  }, []);

  /**
   * Clear error state
   */
  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  /**
   * Phase 1: Start initialization immediately (no splash delay)
   * Splash animation runs in parallel with initialization
   */
  useEffect(() => {
    if (state.currentPhase === InitializationPhase.SPLASH) {
      // Start initialization immediately, splash animation controls visibility
      updatePhase(InitializationPhase.FONTS, 20);
    }
  }, [state.currentPhase, updatePhase]);

  /**
   * Hide splash screen once we reach AUTH phase AND minimum duration elapsed
   * Errors immediately hide splash regardless of duration for quick feedback
   * Once dismissed, splash never shows again (prevents retry loops)
   */
  useEffect(() => {
    // If splash already dismissed (e.g., during error/retry), keep it hidden
    if (splashDismissedRef.current && state.showSplash) {
      setState((prev) => ({ ...prev, showSplash: false }));
      return;
    }

    if (!state.showSplash) return;

    const elapsedTime = Date.now() - splashStartTimeRef.current;
    const minDurationMet = elapsedTime >= opts.minSplashDuration!;

    // Hide splash on error immediately (don't wait for min duration)
    if (state.error !== null) {
      splashDismissedRef.current = true;
      setState((prev) => ({ ...prev, showSplash: false }));
      return;
    }

    // Check if we've reached a phase where splash should hide
    const phaseReached =
      state.currentPhase === InitializationPhase.AUTH ||
      state.currentPhase === InitializationPhase.SERVICES ||
      state.currentPhase === InitializationPhase.READY;

    if (!phaseReached) return; // Not ready to hide yet

    // If minimum duration already met, hide immediately
    if (minDurationMet) {
      splashDismissedRef.current = true;
      setState((prev) => ({ ...prev, showSplash: false }));
      return;
    }

    // If phase reached but minimum duration NOT met yet, schedule hide for when it will be met
    const remainingTime = opts.minSplashDuration! - elapsedTime;
    const timeout = setTimeout(() => {
      splashDismissedRef.current = true;
      setState((prev) => ({ ...prev, showSplash: false }));
    }, remainingTime);

    return () => clearTimeout(timeout);
  }, [state.currentPhase, state.error, state.showSplash, opts.minSplashDuration]);

  /**
   * Backup timeout to hide splash after maximum duration
   * Prevents infinite looping in case initialization stalls
   */
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (state.showSplash) {
        console.warn('[Init] Max splash duration reached, forcing hide');
        splashDismissedRef.current = true;
        setState((prev) => ({ ...prev, showSplash: false }));
      }
    }, opts.maxSplashDuration!);

    return () => clearTimeout(timeout);
  }, [state.showSplash, opts.maxSplashDuration]);

  /**
   * Phase 2: Font Loading (with 5s timeout to prevent indefinite stall)
   */
  useEffect(() => {
    if (state.currentPhase !== InitializationPhase.FONTS) return;

    if (fontsLoaded || fontError) {
      if (fontError) {
        console.warn(
          '[Init] Fonts failed to load, proceeding with system fonts:',
          fontError.message
        );
      }
      setState((prev) => ({ ...prev, fontsLoaded: fontsLoaded }));
      updatePhase(InitializationPhase.NETWORK, 35);
      return;
    }

    // Timeout: proceed without custom fonts after 2s (system fonts used as fallback)
    const timeout = setTimeout(() => {
      console.warn('[Init] Font loading timed out after 2s, proceeding with system fonts');
      updatePhase(InitializationPhase.NETWORK, 35);
    }, 2000);

    return () => clearTimeout(timeout);
  }, [state.currentPhase, fontsLoaded, fontError, updatePhase]);

  /**
   * Phase 3: Network Check
   * Initial load: 3 attempts with 1s, 2s, 3s timeouts and 1s, 2s delays between
   * Manual retry: Single attempt with 5s timeout (fast feedback)
   */
  useEffect(() => {
    if (state.currentPhase === InitializationPhase.NETWORK) {
      const performNetworkCheck = async () => {
        try {
          let isConnected = false;

          // Initial load: Try 3 times with progressive timeouts (1s, 2s, 3s)
          if (isInitialLoadRef.current) {
            const maxAttempts = 3;
            const timeouts = [1000, 2000, 3000]; // Progressive timeouts: 1s, 2s, 3s

            for (let attempt = 0; attempt < maxAttempts; attempt++) {
              const attemptTimeout = timeouts[attempt];
              console.log(
                `[Init] Network check attempt ${attempt + 1}/${maxAttempts} (timeout: ${attemptTimeout}ms)`
              );
              isConnected = await checkNetwork(attemptTimeout);

              if (isConnected) {
                console.log(`[Init] Network connected on attempt ${attempt + 1}`);
                break;
              }

              // If not the last attempt, wait before retrying
              if (attempt < maxAttempts - 1) {
                const delay = 1000 * Math.pow(2, attempt); // 1s, 2s
                console.log(`[Init] Network check failed, retrying in ${delay}ms...`);
                await new Promise((resolve) => setTimeout(resolve, delay));
              }
            }
            // Mark initial load as complete after first network check phase
            isInitialLoadRef.current = false;
          } else {
            // Manual retry: Single attempt with 5s timeout (fast feedback for user)
            console.log('[Init] Manual retry - single network check (5s timeout)');
            isConnected = await checkNetwork(5000);
          }

          if (isConnected) {
            // Clear any previous errors on success
            setState((prev) => ({
              ...prev,
              error: null,
              networkConnected: true,
            }));
            updatePhase(InitializationPhase.CACHE, 50);
          } else {
            setError({
              type: InitializationErrorType.NETWORK_ERROR,
              message: 'No network connection detected',
              userMessage: 'Please check your internet connection and try again.',
              retryable: true,
            });
          }
        } catch (error) {
          setError({
            type: InitializationErrorType.NETWORK_ERROR,
            message: 'Network check failed',
            userMessage: 'Unable to verify network connection. Please try again.',
            retryable: true,
            error,
          });
        }
      };

      performNetworkCheck();
    }
  }, [state.currentPhase, retryTrigger, checkNetwork, updatePhase, setError]);

  /**
   * Phase 4: Cache Management
   */
  useEffect(() => {
    if (state.currentPhase === InitializationPhase.CACHE) {
      const manageCaches = async () => {
        try {
          // Get cache stats
          const stats = await getCacheStats();
          setState((prev) => ({ ...prev, cacheSize: stats.totalSize }));

          // Clean old cache if enabled
          if (opts.enableCacheCleanup) {
            await performCacheCleanup();
            setState((prev) => ({ ...prev, cacheCleared: true }));
          }
        } catch (error) {
          console.warn('[Cache] Cache management failed, continuing:', error);
        }

        updatePhase(InitializationPhase.AUTH, 65);
      };

      manageCaches();
    }
  }, [state.currentPhase, opts.enableCacheCleanup, opts.cacheMaxAge, updatePhase]);

  /**
   * Phase 5: Authentication Check
   */
  useEffect(() => {
    if (state.currentPhase === InitializationPhase.AUTH) {
      const checkAuth = async () => {
        try {
          // First check if we have any tokens at all (distinguishes fresh install from expired session)
          const accessToken = await SecureStore.getItemAsync('accessToken');
          const refreshToken = await SecureStore.getItemAsync('refreshToken');

          // Fresh install - no tokens exist, proceed silently to login
          if (!accessToken && !refreshToken) {
            console.log('[Auth] Fresh install - no tokens found, proceeding to login');
            setState((prev) => ({ ...prev, isAuthenticated: false }));

            if (!__DEV__) {
              setClarityAuthStatus(false);
            }

            updatePhase(InitializationPhase.SERVICES, 80);
            return;
          }

          // Tokens exist - use AuthManager to get a valid token (handles refresh automatically)
          let validToken: string | null = null;
          try {
            validToken = await authManager.getValidToken();
          } catch (tokenError: any) {
            // Network error during refresh — don't logout, trust the stored token
            if (tokenError.isNetworkError) {
              console.log('[Auth] Network error during token refresh - keeping session');
              validToken = accessToken; // Use the stored token as-is
            } else {
              throw tokenError;
            }
          }

          if (validToken) {
            // Token is locally valid (not expired, or just refreshed).
            // Trust it and skip the extra validateToken() network call.
            // The apiClient interceptor will handle 401s on real API calls.
            console.log('[Auth] Token is valid, proceeding as authenticated');
            setState((prev) => ({ ...prev, isAuthenticated: true }));

            if (!__DEV__) {
              setClarityAuthStatus(true);
            }
          } else {
            // Token refresh failed (invalid refresh token) - clear auth and proceed to login
            console.log('[Auth] Token refresh failed - clearing auth');
            await authManager.clearAuth();
            setState((prev) => ({ ...prev, isAuthenticated: false }));

            if (!__DEV__) {
              setClarityAuthStatus(false);
            }
          }

          // Clear any previous errors on success
          setState((prev) => ({ ...prev, error: null }));

          updatePhase(InitializationPhase.SERVICES, 80);
        } catch (error: any) {
          console.error('[Auth] Authentication check error:', error);

          // Network errors should NOT clear auth — user may have valid tokens
          // but just be temporarily offline during startup
          if (error?.isNetworkError || error?.message?.includes('Network Error')) {
            console.log('[Auth] Network error during auth check - preserving session');
            // Check if we have tokens and assume authenticated
            const storedToken = await SecureStore.getItemAsync('accessToken');
            setState((prev) => ({
              ...prev,
              isAuthenticated: !!storedToken,
              error: null,
            }));
          } else {
            // Non-network error — clear auth and proceed to login
            try {
              await authManager.clearAuth();
            } catch (clearError) {
              console.warn('[Auth] Failed to clear auth during error recovery:', clearError);
            }

            setState((prev) => ({
              ...prev,
              isAuthenticated: false,
              error: null,
            }));

            if (!__DEV__) {
              setClarityAuthStatus(false);
            }
          }

          // Continue to next phase
          updatePhase(InitializationPhase.SERVICES, 80);
        }
      };

      checkAuth();
    }
  }, [state.currentPhase, retryTrigger, updatePhase, setError]);

  /**
   * Phase 6: Initialize Third-Party Services
   */
  useEffect(() => {
    if (state.currentPhase === InitializationPhase.SERVICES) {
      const initializeServices = async () => {
        try {
          const servicesStatus = {
            sentry: false,
            clarity: false,
            revenueCat: false,
          };

          // Only initialize in production builds
          if (!__DEV__) {
            // Initialize Sentry
            try {
              const appVersion = Constants.expoConfig?.version;
              const buildNumber =
                Constants.expoConfig?.android?.versionCode ||
                Constants.expoConfig?.ios?.buildNumber;

              safeSentry.init({
                dsn:
                  process.env.EXPO_APP_SENTRY_DSN ??
                  'https://158191e94f002220de7c311775b2d1cb@o4508449362411521.ingest.de.sentry.io/4509921469661264',
                tracesSampleRate: 1.0,
                release: `kadhaishorts@${appVersion}+${buildNumber}`,
                environment: process.env.EXPO_PUBLIC_ENV ?? 'production',
                enableAutoSessionTracking: true,
              });
              servicesStatus.sentry = true;
            } catch (error) {
              console.warn('[Services] Sentry initialization failed:', error);
            }

            // Initialize Microsoft Clarity
            try {
              const clarityInitialized = initializeClarity();
              if (clarityInitialized) {
                safeClarity.setOnSessionStartedCallback((sessionId: string) => {
                  console.log('[Clarity] Session started:', sessionId);
                });
                servicesStatus.clarity = true;
              }
            } catch (error) {
              console.warn('[Services] Clarity initialization failed:', error);
            }

            // Initialize RevenueCat
            try {
              safePurchases.setLogLevel('DEBUG');
              if (Platform.OS === 'ios') {
                safePurchases.configure({
                  apiKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
                });
              } else if (Platform.OS === 'android') {
                safePurchases.configure({
                  apiKey: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID,
                });
              }
              servicesStatus.revenueCat = true;
            } catch (error) {
              console.warn('[Services] RevenueCat initialization failed:', error);
            }
          } else {
            console.log('[Services] Development mode - skipping production services');
          }

          setState((prev) => ({
            ...prev,
            servicesInitialized: servicesStatus,
          }));

          updatePhase(InitializationPhase.READY, 100);

          // Mark as initialized
          setState((prev) => ({ ...prev, isInitialized: true }));

          // Log initialization time
          const initTime = Date.now() - initStartTimeRef.current;
          console.log(`[Init] Completed in ${initTime}ms`);
        } catch (error) {
          console.error('[Services] Service initialization error:', error);
          // Non-critical, continue anyway
          setState((prev) => ({ ...prev, isInitialized: true }));
          updatePhase(InitializationPhase.READY, 100);
        }
      };

      initializeServices();
    }
  }, [state.currentPhase, updatePhase]);

  /**
   * Manual retry function
   * Resets retry counter to allow unlimited manual retries
   * Keeps error visible during retry to show loading state
   */
  const retry = useCallback(() => {
    // Reset retry counter for manual retries
    retryCountRef.current = 0;

    // DON'T clear error yet - let it clear when retry succeeds/fails
    // This keeps the error screen visible with loading state

    // Reset to appropriate phase based on error type
    if (state.error) {
      switch (state.error.type) {
        case InitializationErrorType.NETWORK_ERROR:
          updatePhase(InitializationPhase.NETWORK, 35);
          break;
        case InitializationErrorType.AUTH_ERROR:
          updatePhase(InitializationPhase.AUTH, 65);
          break;
        default:
          updatePhase(InitializationPhase.FONTS, 20);
      }
      // Increment trigger to force effect re-run even if phase is the same
      setRetryTrigger((prev) => prev + 1);
    }
  }, [state.error, updatePhase]);

  /**
   * Auto-retry on error (disabled for network errors to allow manual user retry)
   */
  useEffect(() => {
    if (state.error && state.error.retryable && opts.autoRetryOnError) {
      // Don't auto-retry network errors - let user manually retry
      if (state.error.type === InitializationErrorType.NETWORK_ERROR) {
        console.log('[Init] Network error detected - waiting for manual retry');
        return;
      }

      if (retryCountRef.current < opts.maxRetries!) {
        retryCountRef.current += 1;
        console.log(`[Init] Auto-retry attempt ${retryCountRef.current}/${opts.maxRetries}`);

        const retryDelay = Math.min(1000 * Math.pow(2, retryCountRef.current - 1), 5000);
        const timeout = setTimeout(() => {
          retry();
        }, retryDelay);

        return () => clearTimeout(timeout);
      } else {
        console.error('[Init] Max retries reached, giving up');
      }
    }
  }, [state.error, retryTrigger, opts.autoRetryOnError, opts.maxRetries, retry]);

  /**
   * Callback when splash animation finishes
   */
  const onSplashFinish = useCallback(() => {
    splashDismissedRef.current = true;
    setState((prev) => ({ ...prev, showSplash: false }));
  }, []);

  /**
   * Sign out function
   */
  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync('accessToken');
    await SecureStore.deleteItemAsync('refreshToken');
    await SecureStore.deleteItemAsync('userId');

    // Clear UI language preference on logout and reset to device default
    await AsyncStorage.removeItem('appUiLanguage');
    // Clear daily check-in popup preference so it shows for the next account
    await AsyncStorage.removeItem('dailyCheckInPopupLastShown');
    const deviceLanguage = getDeviceLanguage();
    await i18n.changeLanguage(deviceLanguage);

    setState((prev) => ({ ...prev, isAuthenticated: false }));

    if (!__DEV__) {
      setClarityAuthStatus(false);
    }
  }, []);

  /**
   * Sign in function
   */
  const signIn = useCallback(async (token: string) => {
    await SecureStore.setItemAsync('accessToken', token);
    setState((prev) => ({ ...prev, isAuthenticated: true }));

    // Refresh feature flags now that user is authenticated
    // (pre-auth fetch may have cached defaults from a failed/unauthenticated call)
    FeatureFlagService.refreshFlags().catch((err) =>
      console.warn('[Init] Feature flag refresh after sign-in failed:', err)
    );

    if (!__DEV__) {
      setClarityAuthStatus(true);
    }
  }, []);

  return {
    // State
    ...state,

    // Network status
    isCheckingNetwork,

    // Actions
    retry,
    clearError,
    signIn,
    signOut,
    onSplashFinish,

    // Utilities
    getPhaseDescription: (phase: InitializationPhase) => {
      const descriptions: Record<InitializationPhase, string> = {
        [InitializationPhase.SPLASH]: 'Loading...',
        [InitializationPhase.FONTS]: 'Loading fonts...',
        [InitializationPhase.NETWORK]: 'Checking connection...',
        [InitializationPhase.CACHE]: 'Optimizing storage...',
        [InitializationPhase.AUTH]: 'Verifying session...',
        [InitializationPhase.SERVICES]: 'Starting services...',
        [InitializationPhase.READY]: 'Ready!',
      };
      return descriptions[phase];
    },
  };
};
