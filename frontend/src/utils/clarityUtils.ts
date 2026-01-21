/**
 * Utility functions for Microsoft Clarity integration
 * Uses dynamic imports to avoid loading native modules in Expo Go
 */

/**
 * Get the Clarity project ID from environment variables
 */
export const getClarityProjectId = (): string | undefined => {
  return process.env.EXPO_PUBLIC_CLARITY_PROJECT_ID ?? 't1ued0amxu';
};

/**
 * Check if Clarity is enabled in environment
 */
export const isClarityEnabled = (): boolean => {
  const enabled = process.env.EXPO_PUBLIC_CLARITY_ENABLED;
  return enabled === 'true';
};

/**
 * Initialize Clarity with environment configuration
 * Only initializes if EXPO_PUBLIC_CLARITY_ENABLED is true and not in development mode
 */
export const initializeClarity = (additionalConfig?: Partial<any>) => {
  // Skip initialization in development mode (Expo Go)
  if (__DEV__) {
    console.log('Clarity initialization skipped in development mode (Expo Go)');
    return false;
  }

  // Check if Clarity is enabled in environment
  if (!isClarityEnabled()) {
    console.log(
      'Clarity is disabled in environment (EXPO_PUBLIC_CLARITY_ENABLED=false). Skipping initialization.'
    );
    return false;
  }

  const projectId = getClarityProjectId();

  if (!projectId) {
    console.warn(
      'Clarity project ID not found in environment variables. Please set EXPO_PUBLIC_CLARITY_PROJECT_ID in your .env file.'
    );
    return false;
  }

  try {
    // Dynamic import to avoid loading native module in Expo Go
    const Clarity = require('@microsoft/react-native-clarity');

    const defaultConfig = {
      logLevel: !__DEV__ ? Clarity.LogLevel.None : Clarity.LogLevel.Verbose,
    };

    const config = { ...defaultConfig, ...additionalConfig };

    Clarity.initialize(projectId, config);
    console.log('Clarity initialized successfully with project ID:', projectId);
    return true;
  } catch (error) {
    console.error('Error initializing Clarity:', error);
    return false;
  }
};

/**
 * Set a custom user ID for the current Clarity session
 * This helps identify users across sessions
 */
export const setClarityUserId = (userId: string) => {
  if (__DEV__ || !isClarityEnabled()) return;

  try {
    const Clarity = require('@microsoft/react-native-clarity');
    Clarity.setCustomUserId(userId);
    console.log('Clarity user ID set:', userId);
  } catch (error) {
    console.error('Error setting Clarity user ID:', error);
  }
};

/**
 * Set custom tags for the current Clarity session
 * Useful for filtering sessions in the Clarity dashboard
 */
export const setClarityTag = (key: string, value: string) => {
  if (__DEV__ || !isClarityEnabled()) return;

  try {
    const Clarity = require('@microsoft/react-native-clarity');
    Clarity.setCustomTag(key, value);
    console.log(`Clarity tag set: ${key} = ${value}`);
  } catch (error) {
    console.error('Error setting Clarity tag:', error);
  }
};

/**
 * Send a custom event to Clarity
 * Track specific user interactions
 */
export const sendClarityEvent = (eventName: string) => {
  if (__DEV__ || !isClarityEnabled()) return;

  try {
    const Clarity = require('@microsoft/react-native-clarity');
    Clarity.sendCustomEvent(eventName);
    console.log('Clarity event sent:', eventName);
  } catch (error) {
    console.error('Error sending Clarity event:', error);
  }
};

/**
 * Get the current Clarity session ID
 */
export const getClaritySessionId = async (): Promise<string | null> => {
  if (__DEV__ || !isClarityEnabled()) return null;

  try {
    const Clarity = require('@microsoft/react-native-clarity');
    const sessionId = await Clarity.getCurrentSessionId();
    return sessionId || null;
  } catch (error) {
    console.error('Error getting Clarity session ID:', error);
    return null;
  }
};

/**
 * Get the current Clarity session URL for debugging
 */
export const getClaritySessionUrl = async (): Promise<string | null> => {
  if (__DEV__ || !isClarityEnabled()) return null;

  try {
    const Clarity = require('@microsoft/react-native-clarity');
    const sessionUrl = await Clarity.getCurrentSessionUrl();
    return sessionUrl || null;
  } catch (error) {
    console.error('Error getting Clarity session URL:', error);
    return null;
  }
};

/**
 * Set authentication status in Clarity
 * Call this when user logs in/out
 */
export const setClarityAuthStatus = (isAuthenticated: boolean, userId?: string) => {
  if (__DEV__ || !isClarityEnabled()) return;

  try {
    setClarityTag('authenticated', isAuthenticated.toString());
    if (isAuthenticated && userId) {
      setClarityUserId(userId);
      setClarityTag('user_type', 'authenticated');
    } else {
      setClarityTag('user_type', 'anonymous');
    }
  } catch (error) {
    console.error('Error setting Clarity auth status:', error);
  }
};
