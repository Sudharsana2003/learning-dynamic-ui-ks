import * as Clarity from '@microsoft/react-native-clarity';

/**
 * Utility functions for Microsoft Clarity integration
 */

/**
 * Get the Clarity project ID from environment variables
 */
export const getClarityProjectId = (): string | undefined => {
  return process.env.EXPO_PUBLIC_CLARITY_PROJECT_ID ?? "t1ued0amxu";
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
 * Only initializes if EXPO_PUBLIC_CLARITY_ENABLED is true
 */
export const initializeClarity = (additionalConfig?: Partial<any>) => {
  // Check if Clarity is enabled in environment
  if (!isClarityEnabled()) {
    console.log('Clarity is disabled in environment (EXPO_PUBLIC_CLARITY_ENABLED=false). Skipping initialization.');
    return false;
  }

  const projectId = getClarityProjectId();
  
  if (!projectId) {
    console.warn('Clarity project ID not found in environment variables. Please set EXPO_PUBLIC_CLARITY_PROJECT_ID in your .env file.');
    return false;
  }

  const defaultConfig = {
    logLevel: __DEV__ ? Clarity.LogLevel.Verbose : Clarity.LogLevel.None
  };

  const config = { ...defaultConfig, ...additionalConfig };

  try {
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
  if (!isClarityEnabled()) return;
  
  try {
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
  if (!isClarityEnabled()) return;
  
  try {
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
  if (!isClarityEnabled()) return;
  
  try {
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
  if (!isClarityEnabled()) return null;
  
  try {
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
  if (!isClarityEnabled()) return null;
  
  try {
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
  if (!isClarityEnabled()) return;
  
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
