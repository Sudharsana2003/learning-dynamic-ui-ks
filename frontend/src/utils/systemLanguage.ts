import * as Localization from 'expo-localization';

/**
 * Get the device's system language code
 * Returns the primary language code (e.g., 'en' from 'en-US')
 */
export const getSystemLanguageCode = (): string => {
  try {
    const locales = Localization.getLocales();
    if (locales && locales.length > 0) {
      // Get primary locale and extract language code
      const primaryLocale = locales[0];
      const languageCode = primaryLocale.languageCode || 'en';
      return languageCode;
    }
  } catch (error) {
    console.error('[SystemLanguage] Error detecting system language:', error);
  }
  return 'en'; // Fallback to English
};

/**
 * Get full locale information for debugging
 */
export const getSystemLocaleInfo = () => {
  try {
    return {
      locales: Localization.getLocales(),
    };
  } catch (error) {
    console.error('[SystemLanguage] Error getting locale info:', error);
    return null;
  }
};

/**
 * Check if a language code is supported in available translations
 * @param languageCode - The language code to check
 * @param supportedLanguages - Array of supported language objects with 'code' property
 * @returns boolean indicating if language is supported
 */
export const isLanguageSupported = (
  languageCode: string,
  supportedLanguages: Array<{ code: string }>
): boolean => {
  return supportedLanguages.some(lang => lang.code === languageCode);
};

/**
 * Get display name for system default language option
 * @param systemLangCode - System language code
 * @param supportedLanguages - Array of supported language objects
 * @returns Display string like "System Default (English)" or "System Default (Not supported, using English)"
 */
export const getSystemDefaultDisplayName = (
  systemLangCode: string,
  supportedLanguages: Array<{ code: string; name: string }>
): string => {
  const language = supportedLanguages.find(lang => lang.code === systemLangCode);
  
  if (language) {
    // System language is in the translation-supported list
    return `System Default (${language.name})`;
  } else {
    // System language not supported, fallback to English
    return `System Default (Not supported, using English)`;
  }
};

/**
 * Resolve the actual language code to use based on user preference
 * @param userPreference - User's app language preference (null means system default)
 * @param supportedLanguages - Array of supported language objects
 * @returns The language code to use
 */
export const resolveAppLanguage = (
  userPreference: string | null,
  supportedLanguages: Array<{ code: string }>
): string => {
  // If user has explicit preference, use it
  if (userPreference && userPreference !== 'system_default') {
    return userPreference;
  }
  
  // User wants system default
  const systemLang = getSystemLanguageCode();
  
  // Check if system language is supported
  if (isLanguageSupported(systemLang, supportedLanguages)) {
    return systemLang;
  }
  
  // Fallback to English
  return 'en';
};
