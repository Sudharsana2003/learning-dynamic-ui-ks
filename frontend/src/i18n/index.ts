/**
 * i18n Configuration with Dynamic Translation Loading.
 *
 * Architecture:
 * - Bundled translations for immediate availability (no loading screen)
 * - Dynamic loading from backend API in background
 * - 3-tier caching (Runtime → AsyncStorage → Bundled → Network)
 * - ETag-based conditional requests for bandwidth savings
 * - Offline-first with graceful fallback
 *
 * Flow:
 * 1. App starts with bundled translations (instant)
 * 2. Backend fetch happens in background (non-blocking)
 * 3. Fresh translations update i18n resources when available
 * 4. On network error, continues with bundled/cached translations
 */

import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { AppState } from "react-native";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Import bundled translations as fallback (always available)
import translationEn from "@/utils/languages/translationEn.json";
import translationTa from "@/utils/languages/translationTa.json";
import translationTe from "@/utils/languages/translationTe.json";
import translationKn from "@/utils/languages/translationKn.json";
import translationMl from "@/utils/languages/translationMl.json";

// Import translation service for dynamic loading
import { translationService } from "@/services/translations";

// Bundled translations object
const bundledTranslations: Record<string, any> = {
  en: translationEn,
  ta: translationTa,
  te: translationTe,
  kn: translationKn,
  ml: translationMl,
};

let isInitialized = false;

/**
 * Gets device language and maps to supported languages.
 */
export const getDeviceLanguage = (): string => {
  try {
    const locales = Localization.getLocales();

    if (!locales || locales.length === 0) {
      return "en";
    }

    const primaryLocale = locales[0];
    const deviceLanguage = primaryLocale.languageCode?.toLowerCase() || "en";

    // Map device locales to our supported languages
    switch (deviceLanguage) {
      case "ta":
        return "ta";
      case "te":
        return "te";
      case "kn":
        return "kn";
      case "ml":
        return "ml";
      default:
        return "en";
    }
  } catch (error) {
    return "en";
  }
};

/**
 * Initializes i18n with dynamic loading support.
 *
 * Process:
 * 1. Get saved or device language preference
 * 2. Initialize i18n with bundled translations (immediate)
 * 3. Fetch fresh translations from backend (background)
 * 4. Update i18n when fresh data arrives
 */
export const initI18n = async (): Promise<void> => {
  if (isInitialized) {
    return;
  }

  try {
    // Get saved UI language preference (app interface) or detect device language
    // We now store UI preference under 'appUiLanguage' to distinguish from audio playback language
    let preferredLanguage = await AsyncStorage.getItem("appUiLanguage");
    
    // If system default is selected (null, 'system_default', or 'null'), use device language
    if (!preferredLanguage || preferredLanguage === 'system_default' || preferredLanguage === 'null') {
      preferredLanguage = getDeviceLanguage();
    }

    // Initialize i18n with bundled translations for immediate availability
    const initialResources: Record<string, any> = {};
    Object.entries(bundledTranslations).forEach(([lang, translation]) => {
      initialResources[lang] = { translation };
    });

    await i18n.use(initReactI18next).init({
      compatibilityJSON: "v4",
      lng: preferredLanguage,
      fallbackLng: "en",
      resources: initialResources,
      interpolation: {
        escapeValue: false,
      },
      react: {
        useSuspense: false, // Don't suspend rendering while loading
      },
    });

    // Load fresh translations from backend in background (non-blocking)
    // This happens asynchronously - app continues with bundled translations
    loadTranslationWithFallback(preferredLanguage);

    isInitialized = true;
  } catch (error) {
    console.error("Failed to initialize i18n:", error);
    throw error;
  }
};

/**
 * Loads translation with multi-tier fallback strategy.
 *
 * Fallback Chain:
 * 1. Backend API (with cached ETag check)
 * 2. AsyncStorage cache
 * 3. Bundled translation (already loaded)
 * 4. English fallback
 */
const loadTranslationWithFallback = async (
  languageCode: string
): Promise<void> => {
  try {
    // 1. Try backend API first (with cache check via ETag)
    const translationData = await translationService.fetchTranslation(
      languageCode
    );

    if (translationData && Object.keys(translationData).length > 0) {
      // Update i18n with fresh data (deep merge, override existing)
      i18n.addResourceBundle(
        languageCode,
        "translation",
        translationData,
        true,
        true
      );
      return;
    }
  } catch (error) {
    console.warn(
      `⚠️ Backend translation fetch failed for ${languageCode}:`,
      error
    );
  }

  // 2. Bundled translation is already loaded in init, so we're good
  const bundledTranslation = bundledTranslations[languageCode];
  if (bundledTranslation) {
    return;
  }

  // 3. Final fallback: English
  if (languageCode !== "en" && bundledTranslations.en) {
    i18n.addResourceBundle(
      "en",
      "translation",
      bundledTranslations.en,
      true,
      true
    );
    await i18n.changeLanguage("en");
  }
};

/**
 * Changes the current language with backend sync.
 *
 * @param languageCode - Target language code
 */
export const changeLanguage = async (languageCode: string): Promise<void> => {
  try {
    // Save UI preference under appUiLanguage
    await AsyncStorage.setItem("appUiLanguage", languageCode);

    // Load fresh translations
    await loadTranslationWithFallback(languageCode);

    // Change i18n language
    await i18n.changeLanguage(languageCode);
  } catch (error) {
    console.error(`Failed to change language to ${languageCode}:`, error);
    throw error;
  }
};

/**
 * Clears translation cache and reloads from backend.
 *
 * @param languageCode - Optional language to clear (all if not provided)
 */
export const refreshTranslations = async (
  languageCode?: string
): Promise<void> => {
  try {
    await translationService.clearCache(languageCode);

    if (languageCode) {
      await loadTranslationWithFallback(languageCode);
    } else {
      // Reload current language
      await loadTranslationWithFallback(i18n.language);
    }
  } catch (error) {
    console.error("❌ Failed to refresh translations:", error);
  }
};

// Handle dynamic locale changes when app returns to foreground
let appStateSubscription: any = null;

const handleAppStateChange = async (nextAppState: string) => {
  if (nextAppState === "active") {
    // App returned to foreground
    // Only change language if user has "system default" selected
    // Do NOT override user's explicit language choice
    try {
      const storedAppLang = await AsyncStorage.getItem("appUiLanguage");
      
      // Only update if user chose system default (null or 'system_default')
      if (!storedAppLang || storedAppLang === 'system_default' || storedAppLang === 'null') {
        const deviceLanguage = getDeviceLanguage();
        
        if (i18n.language !== deviceLanguage) {
          await changeLanguage(deviceLanguage);
        }
      } else {
        // User has explicit language preference - restore it if needed
        if (i18n.language !== storedAppLang) {
          await changeLanguage(storedAppLang);
        }
      }
    } catch (error) {
      console.error("Error in handleAppStateChange:", error);
    }
  }
};

/**
 * Sets up app state listener for dynamic language updates.
 */
const setupAppStateListener = () => {
  appStateSubscription?.remove();
  appStateSubscription = AppState.addEventListener(
    "change",
    handleAppStateChange
  );
};

/**
 * Cleanup function for app state listener.
 */
export const cleanupI18n = () => {
  if (appStateSubscription) {
    appStateSubscription.remove();
    appStateSubscription = null;
  }
};

// Initialize on module load
initI18n().then(() => {
  setupAppStateListener();
});

export default i18n;
