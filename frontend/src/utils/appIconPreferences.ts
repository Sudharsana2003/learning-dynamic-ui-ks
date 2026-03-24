import AsyncStorage from '@react-native-async-storage/async-storage';

const PREMIUM_ICON_KEY = 'premiumIconEnabled';
const PREMIUM_ICON_NAME = 'Premium';

/**
 * Get the stored premium icon preference.
 * Returns false by default if no preference is set.
 */
export const getPremiumIconEnabled = async (): Promise<boolean> => {
  try {
    const stored = await AsyncStorage.getItem(PREMIUM_ICON_KEY);
    return stored === 'true';
  } catch {
    return false;
  }
};

/**
 * Persist the premium icon preference.
 */
const savePremiumIconPreference = async (enabled: boolean): Promise<void> => {
  await AsyncStorage.setItem(PREMIUM_ICON_KEY, enabled.toString());
};

/**
 * Switch the app icon between premium and default.
 * Silently no-ops in Expo Go (native module unavailable).
 */
export const setPremiumIcon = async (enabled: boolean): Promise<void> => {
  try {
    const { setAlternateAppIcon } = await import('expo-alternate-app-icons');
    console.log(
      '[PremiumIcon] Calling setAlternateAppIcon with:',
      enabled ? PREMIUM_ICON_NAME : null
    );
    const result = await setAlternateAppIcon(enabled ? PREMIUM_ICON_NAME : null);
    console.log('[PremiumIcon] Result:', result);
    await savePremiumIconPreference(enabled);
  } catch (error) {
    console.log('[PremiumIcon] Error:', error);
    // Still save the preference so it applies after a real build
    await savePremiumIconPreference(enabled).catch(() => {});
  }
};
