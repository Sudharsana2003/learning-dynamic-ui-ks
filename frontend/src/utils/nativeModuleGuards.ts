/**
 * Native Module Guards
 *
 * This utility provides safe access to native modules that may not be available
 * in Expo Go development environment. All native module calls should go through
 * these guards to prevent runtime errors.
 */

// Safe Sentry wrapper
export const safeSentry = {
  init: (config: any) => {
    try {
      const Sentry = require('@sentry/react-native');
      Sentry.init({
        ...config,
        environment: __DEV__ ? 'development' : config.environment || 'production',
      });
      console.log(
        'Sentry initialized successfully in',
        __DEV__ ? 'development' : 'production',
        'mode'
      );
    } catch (error) {
      console.log('Sentry not available:', error);
    }
  },
};

// Safe RevenueCat wrapper
export const safePurchases = {
  configure: (config: any) => {
    if (__DEV__) {
      console.log('RevenueCat configuration skipped in development mode');
      return;
    }
    try {
      const Purchases = require('react-native-purchases').default;
      Purchases.configure(config);
      console.log('RevenueCat configured successfully');
    } catch (error) {
      console.log('RevenueCat not available:', error);
    }
  },
  setLogLevel: (level: string) => {
    if (__DEV__) return;
    try {
      const Purchases = require('react-native-purchases').default;
      const logLevelMap: { [key: string]: any } = {
        DEBUG: Purchases.LOG_LEVEL.DEBUG,
        INFO: Purchases.LOG_LEVEL.INFO,
        WARN: Purchases.LOG_LEVEL.WARN,
        ERROR: Purchases.LOG_LEVEL.ERROR,
      };
      Purchases.setLogLevel(logLevelMap[level] || Purchases.LOG_LEVEL.DEBUG);
    } catch (error) {
      console.log('RevenueCat not available:', error);
    }
  },
  getOfferings: async () => {
    if (__DEV__) {
      throw new Error('Purchases are not available in development mode');
    }
    try {
      const Purchases = require('react-native-purchases').default;
      return await Purchases.getOfferings();
    } catch (error) {
      console.log('RevenueCat not available:', error);
      throw error;
    }
  },
  logIn: async (appUserId: string) => {
    if (__DEV__) {
      console.log('RevenueCat logIn skipped in development mode');
      return { customerInfo: null, created: false };
    }
    try {
      const Purchases = require('react-native-purchases').default;
      return await Purchases.logIn(appUserId);
    } catch (error) {
      console.log('RevenueCat logIn failed:', error);
      throw error;
    }
  },
  purchasePackage: async (packageToPurchase: any) => {
    if (__DEV__) {
      throw new Error('Purchases are not available in development mode');
    }
    try {
      const Purchases = require('react-native-purchases').default;
      return await Purchases.purchasePackage(packageToPurchase);
    } catch (error) {
      console.log('RevenueCat not available:', error);
      throw error;
    }
  },
  getCustomerInfo: async () => {
    if (__DEV__) {
      console.log('RevenueCat getCustomerInfo skipped in development mode');
      return null;
    }
    try {
      const Purchases = require('react-native-purchases').default;
      return await Purchases.getCustomerInfo();
    } catch (error) {
      console.log('RevenueCat getCustomerInfo failed:', error);
      throw error;
    }
  },
  setAttributes: async (attributes: { [key: string]: string | null }) => {
    if (__DEV__) return;
    try {
      const Purchases = require('react-native-purchases').default;
      await Purchases.setAttributes(attributes);
    } catch (error) {
      console.log('RevenueCat setAttributes failed:', error);
    }
  },
  restorePurchases: async () => {
    if (__DEV__) {
      throw new Error('Restore purchases not available in development mode');
    }
    try {
      const Purchases = require('react-native-purchases').default;
      return await Purchases.restorePurchases();
    } catch (error) {
      console.log('RevenueCat restorePurchases failed:', error);
      throw error;
    }
  },
};

// Safe Clarity wrapper
export const safeClarity = {
  setOnSessionStartedCallback: (callback: (sessionId: string) => void) => {
    if (__DEV__) return;
    try {
      const Clarity = require('@microsoft/react-native-clarity');
      Clarity.setOnSessionStartedCallback(callback);
    } catch (error) {
      console.log('Clarity not available:', error);
    }
  },
  setCurrentScreenName: (screenName: string) => {
    if (__DEV__) return;
    try {
      const Clarity = require('@microsoft/react-native-clarity');
      Clarity.setCurrentScreenName(screenName);
    } catch (error) {
      console.log('Clarity not available:', error);
    }
  },
  sendCustomEvent: (eventName: string) => {
    if (__DEV__) return;
    try {
      const Clarity = require('@microsoft/react-native-clarity');
      Clarity.sendCustomEvent(eventName);
    } catch (error) {
      console.log('Clarity not available:', error);
    }
  },
};

// Safe Haptics wrapper
export const safeHaptics = {
  impactAsync: (style: 'light' | 'medium' | 'heavy') => {
    if (__DEV__) return;
    try {
      const Haptics = require('expo-haptics');
      const styleMap = {
        light: Haptics.ImpactFeedbackStyle.Light,
        medium: Haptics.ImpactFeedbackStyle.Medium,
        heavy: Haptics.ImpactFeedbackStyle.Heavy,
      };
      return Haptics.impactAsync(styleMap[style]);
    } catch (error) {
      console.log('Haptics not available:', error);
    }
  },
  notificationAsync: (type: 'success' | 'warning' | 'error') => {
    if (__DEV__) return;
    try {
      const Haptics = require('expo-haptics');
      const typeMap = {
        success: Haptics.NotificationFeedbackType.Success,
        warning: Haptics.NotificationFeedbackType.Warning,
        error: Haptics.NotificationFeedbackType.Error,
      };
      return Haptics.notificationAsync(typeMap[type]);
    } catch (error) {
      console.log('Haptics not available:', error);
    }
  },
};
