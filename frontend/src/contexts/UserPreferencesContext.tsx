/**
 * User Preferences Context
 *
 * Manages user preferences and profile data with:
 * 1. Audio language preference - for video playback
 * 2. App UI language preference - for interface translations (supports system default)
 * 3. User profile data (cached from backend to avoid redundant API calls)
 *
 * Flow:
 * - On login: Fetch user profile → Extract audio_language + app_language + cache profile data
 * - On language change: Update AsyncStorage + Backend simultaneously
 * - On app launch: Load from AsyncStorage (already synced from last login)
 * - System default: If app_language is null, use device system language or fallback to English
 *
 * Profile data cached here includes: id, full_name, image
 * This eliminates redundant API calls from ProfileScreen and other components
 */

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import apiClient from "../api/apiClient";
import i18n from "../i18n";
import { resolveAppLanguage } from "../utils/systemLanguage";

interface UserProfile {
  id: string;
  full_name: string;
  image: string | null;
}

interface UserPreferences {
  selectedLanguage: string;
}

interface UserPreferencesContextType {
  selectedLanguage: string; // audio language for video playback
  setSelectedLanguage: (language: string) => Promise<void>;
  appUiLanguage: string | null; // interface language (null = system default)
  setAppUiLanguage: (language: string | null) => Promise<void>;
  resolvedAppLanguage: string; // actual language code being used (resolved from system default)
  syncFromBackend: () => Promise<void>;
  isLoading: boolean;
  // User profile data (cached from backend)
  userProfile: UserProfile | null;
  isProfileLoading: boolean;
  translationLanguages: Array<{ code: string; name: string; is_translation_supported: boolean }>;
}

const UserPreferencesContext = createContext<
  UserPreferencesContextType | undefined
>(undefined);

interface UserPreferencesProviderProps {
  children: React.ReactNode;
  defaultLanguage?: string;
}

export const UserPreferencesProvider: React.FC<
  UserPreferencesProviderProps
> = ({
  children,
  defaultLanguage = "ta", // Match backend default (Tamil)
}) => {
  const [selectedLanguage, setSelectedLanguageState] =
    useState<string>(defaultLanguage);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [appUiLanguage, setAppUiLanguageState] = useState<string | null>(null); // null = system default
  const [translationLanguages, setTranslationLanguages] = useState<Array<any>>([]);
  const [resolvedAppLanguage, setResolvedAppLanguage] = useState<string>("en");

  // Load initial preferences from AsyncStorage on mount
  useEffect(() => {
    const loadInitialPreferences = async () => {
      try {
        // Load translation languages FIRST and WAIT for them
        let loadedTranslationLanguages: Array<any> = [];
        try {
          const translationsResponse = await apiClient.get("/languages/translations/");
          loadedTranslationLanguages = translationsResponse.data || [];
          setTranslationLanguages(loadedTranslationLanguages);
        } catch (err) {
          loadedTranslationLanguages = [{ code: 'en', name: 'English', is_translation_supported: true }];
          setTranslationLanguages(loadedTranslationLanguages);
        }

        const storedLanguage = await AsyncStorage.getItem("userLanguages"); // audio
        const storedAppLang = await AsyncStorage.getItem("appUiLanguage"); // UI (can be 'system_default' or null)
        
        if (storedLanguage) {
          setSelectedLanguageState(storedLanguage);
        }
        
        // Handle app UI language (null or 'system_default' means system default)
        let appLang: string | null = null;
        if (storedAppLang && storedAppLang !== 'system_default' && storedAppLang !== 'null') {
          appLang = storedAppLang;
          setAppUiLanguageState(storedAppLang);
        } else {
          setAppUiLanguageState(null); // Use system default
        }
        
        // Resolve actual language code to use with LOADED translation languages
        const resolved = resolveAppLanguage(appLang, loadedTranslationLanguages);
        setResolvedAppLanguage(resolved);
        
        // Only change language if it's different from what i18n already has
        if (i18n.language !== resolved) {
          // Apply resolved UI language immediately on app startup
          try {
            await i18n.changeLanguage(resolved);
          } catch (e) {
            console.error(
              "[UserPreferences] Failed to apply UI language to i18n:",
              e
            );
          }
        }
      } catch (error) {
        console.error("[UserPreferences] Error loading preferences:", error);
        // Keep default language
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialPreferences();
  }, []);

  // Sync language and profile from backend (called after login)
  const syncFromBackend = useCallback(async () => {
    setIsProfileLoading(true);
    try {
      const response = await apiClient.get("/user/profile/");
      const backendLanguage = response.data?.audio_language?.code; // audio language
      const backendAppLanguage = response.data?.app_language?.code; // UI language (null means system default)

      // Extract and cache user profile data
      const profileData: UserProfile = {
        id: response.data?.id,
        full_name: response.data?.full_name,
        image: response.data?.image,
      };
      setUserProfile(profileData);

      if (backendLanguage) {
        setSelectedLanguageState(backendLanguage);
        await AsyncStorage.setItem("userLanguages", backendLanguage);
      }
      
      // Handle app UI language (can be null for system default)
      if (backendAppLanguage) {
        setAppUiLanguageState(backendAppLanguage);
        await AsyncStorage.setItem("appUiLanguage", backendAppLanguage);
        setResolvedAppLanguage(backendAppLanguage);
        
        // Apply backend authoritative value
        try {
          await i18n.changeLanguage(backendAppLanguage);
        } catch (e) {
          console.error(
            "[UserPreferences] Failed to apply backend UI language to i18n:",
            e
          );
        }
      } else {
        setAppUiLanguageState(null);
        await AsyncStorage.removeItem("appUiLanguage");
        
        // Load translation languages if not already loaded
        let currentTranslationLanguages = translationLanguages;
        if (currentTranslationLanguages.length === 0) {
          try {
            const translationsResponse = await apiClient.get("/languages/translations/");
            currentTranslationLanguages = translationsResponse.data || [];
            setTranslationLanguages(currentTranslationLanguages);
          } catch (err) {
            currentTranslationLanguages = [{ code: 'en', name: 'English', is_translation_supported: true }];
            setTranslationLanguages(currentTranslationLanguages);
          }
        }
        
        // Resolve to actual system language with loaded translation languages
        const resolved = resolveAppLanguage(null, currentTranslationLanguages);
        setResolvedAppLanguage(resolved);
        
        try {
          await i18n.changeLanguage(resolved);
        } catch (e) {
          console.error(
            "[UserPreferences] Failed to apply system default language to i18n:",
            e
          );
        }
      }
    } catch (error) {
      console.error("[UserPreferences] Error syncing from backend:", error);
      // Keep local cached value
    } finally {
      setIsProfileLoading(false);
    }
  }, []);

  const setSelectedLanguage = useCallback(async (language: string) => {
    try {
      // Update state immediately for responsive UI
      setSelectedLanguageState(language);

      // Persist to AsyncStorage (fast local cache)
      await AsyncStorage.setItem("userLanguages", language);

      // Sync to backend (non-blocking for UI responsiveness)
      apiClient
        .post("/user/update_language/", { language_code: language })
        .then(() => {
          console.log(
            "[UserPreferences] Language synced to backend:",
            language
          );
        })
        .catch((error) => {
          console.error(
            "[UserPreferences] Backend sync failed (will retry on next login):",
            error
          );
          // Local state is already updated, so user experience isn't affected
        });
    } catch (error) {
      console.error(
        "[UserPreferences] Error saving language preference:",
        error
      );
      // State is already updated, so UI remains responsive even if storage fails
    }
  }, []);

  // Update app (UI) language (null = system default)
  const setAppUiLanguage = useCallback(async (language: string | null) => {
    try {
      setAppUiLanguageState(language); // immediate UI state update
      
      // Resolve actual language code to use
      const resolved = resolveAppLanguage(language, translationLanguages);
      setResolvedAppLanguage(resolved);
      
      // Save preference
      if (language === null) {
        // Remove key for system default - let i18n detect device language on restart
        await AsyncStorage.removeItem("appUiLanguage");
      } else {
        await AsyncStorage.setItem("appUiLanguage", language);
      }

      // Apply the resolved language to i18n immediately
      try {
        await i18n.changeLanguage(resolved);
      } catch (e) {
        console.error(
          "[UserPreferences] Failed to apply UI language to i18n:",
          e
        );
      }

      // Sync to backend (non-blocking)
      apiClient
        .post("/user/update_language/", { 
          app_language_code: language === null ? 'system_default' : language 
        })
        .then(() => {
          console.log(
            "[UserPreferences] App UI language synced to backend:",
            language === null ? 'system_default' : language
          );
        })
        .catch((err) => {
          console.error(
            "[UserPreferences] Backend app UI language sync failed:",
            err
          );
        });
    } catch (error) {
      console.error(
        "[UserPreferences] Error saving app UI language preference:",
        error
      );
    }
  }, [translationLanguages]);

  return (
    <UserPreferencesContext.Provider
      value={{
        selectedLanguage,
        setSelectedLanguage,
        appUiLanguage,
        setAppUiLanguage,
        resolvedAppLanguage,
        syncFromBackend,
        isLoading,
        userProfile,
        isProfileLoading,
        translationLanguages,
      }}
    >
      {children}
    </UserPreferencesContext.Provider>
  );
};

export const useUserPreferences = (): UserPreferencesContextType => {
  const context = useContext(UserPreferencesContext);
  if (context === undefined) {
    throw new Error(
      "useUserPreferences must be used within a UserPreferencesProvider"
    );
  }
  return context;
};
