import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { AppState } from 'react-native';
import * as Localization from 'expo-localization';
import translationEn from "@/utils/languages/translationEn.json";
import translationTa from "@/utils/languages/translationTa.json";
import translationTe from "@/utils/languages/translationTe.json";
import translationKn from "@/utils/languages/translationKn.json";
import translationMl from "@/utils/languages/translationMl.json";

const resources = {
  en: {
    translation: translationEn,
  },
  ta: {
    translation: translationTa,
  },
  te: {
    translation: translationTe,
  },
  kn: {
    translation: translationKn,
  },
  ml: {
    translation: translationMl,
  },
};

// Get device language and map it to supported languages
const getDeviceLanguage = (): string => {
  try {
    const locales = Localization.getLocales();
    
    // Guaranteed to have at least 1 element, but add safety check
    if (!locales || locales.length === 0) {
      console.warn('No locales returned, defaulting to English');
      return 'en';
    }
    
    const primaryLocale = locales[0];
    const deviceLanguage = primaryLocale.languageCode?.toLowerCase() || 'en';
    
    console.log(`Device language detected: ${deviceLanguage}`);
    
    // Map device locales to our supported languages
    // Using exact match for reliability
    switch (deviceLanguage) {
      case 'ta': 
        return 'ta';
      case 'te': 
        return 'te';
      case 'kn': 
        return 'kn';
      case 'ml': 
        return 'ml';
      default:
        console.log(`Unsupported device language '${deviceLanguage}', defaulting to English`);
        return 'en';
    }
  } catch (error) {
    console.error('Failed to detect device language:', error);
    return 'en'; // Safe fallback
  }
};

const initialLanguage = getDeviceLanguage();

i18n.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources,
  lng: initialLanguage,
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

// For Android: Handle dynamic locale changes when app returns to foreground
// This ensures UI language updates if user changes device language while app is backgrounded

let appStateSubscription: any = null;

const handleAppStateChange = (nextAppState: string) => {
  if (nextAppState === 'active') {
    // App returned to foreground - check if device language changed
    const currentLanguage = getDeviceLanguage();
    if (i18n.language !== currentLanguage) {
      console.log(`Device language changed from ${i18n.language} to ${currentLanguage}`);
      i18n.changeLanguage(currentLanguage);
    }
  }
};

// Set up app state listener for Android dynamic locale updates
appStateSubscription?.remove();
appStateSubscription = AppState.addEventListener('change', handleAppStateChange);

export default i18n;
