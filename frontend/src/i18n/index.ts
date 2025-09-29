import i18n from "i18next";
import { initReactI18next } from "react-i18next";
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
    
    console.log('Device localization:', {
      languageTag: primaryLocale.languageTag,
      languageCode: deviceLanguage,
      regionCode: primaryLocale.regionCode,
      textDirection: primaryLocale.textDirection
    });
    
    // Map device locales to our supported languages
    // Using exact match for reliability
    switch (deviceLanguage) {
      case 'ta': return 'ta'; // Tamil
      case 'te': return 'te'; // Telugu
      case 'kn': return 'kn'; // Kannada  
      case 'ml': return 'ml'; // Malayalam
      default:
        console.log(`Unsupported device language '${deviceLanguage}', defaulting to English`);
        return 'en';
    }
  } catch (error) {
    console.error('Failed to detect device language:', error);
    return 'en'; // Safe fallback
  }
};

i18n.use(initReactI18next).init({
  compatibilityJSON: "v4",
  resources,
  lng: getDeviceLanguage(),
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

// For Android: Handle dynamic locale changes when app returns to foreground
// This ensures UI language updates if user changes device language while app is backgrounded
import { AppState } from 'react-native';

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
if (appStateSubscription) {
  appStateSubscription.remove();
}
appStateSubscription = AppState.addEventListener('change', handleAppStateChange);

export default i18n;
