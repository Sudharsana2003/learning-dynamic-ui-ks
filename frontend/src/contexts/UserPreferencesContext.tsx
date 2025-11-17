/**
 * User Preferences Context
 *
 * Manages user preferences and profile data with:
 * 1. Language preference (AsyncStorage + Backend sync)
 * 2. User profile data (cached from backend to avoid redundant API calls)
 *
 * Flow:
 * - On login: Fetch user profile → Extract audio_language + cache profile data
 * - On language change: Update AsyncStorage + Backend simultaneously
 * - On app launch: Load from AsyncStorage (already synced from last login)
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

interface UserProfile {
  id: string;
  full_name: string;
  image: string | null;
}

interface UserPreferences {
  selectedLanguage: string;
}

interface UserPreferencesContextType {
  selectedLanguage: string; // audio language
  setSelectedLanguage: (language: string) => Promise<void>;
  appUiLanguage: string; // interface language
  setAppUiLanguage: (language: string) => Promise<void>;
  syncFromBackend: () => Promise<void>;
  isLoading: boolean;
  // User profile data (cached from backend)
  userProfile: UserProfile | null;
  isProfileLoading: boolean;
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
  const [appUiLanguage, setAppUiLanguageState] = useState<string>("en");

  // Load initial preferences from AsyncStorage on mount
  useEffect(() => {
    const loadInitialPreferences = async () => {
      try {
        const storedLanguage = await AsyncStorage.getItem("userLanguages"); // audio
        const storedAppLang = await AsyncStorage.getItem("appUiLanguage"); // UI
        if (storedLanguage) {
          console.log(
            "[UserPreferences] Loaded language from storage:",
            storedLanguage
          );
          setSelectedLanguageState(storedLanguage);
        }
        if (storedAppLang) {
          console.log(
            "[UserPreferences] Loaded app UI language from storage:",
            storedAppLang
          );
          setAppUiLanguageState(storedAppLang);
          // Apply UI language immediately on app startup
          try {
            await i18n.changeLanguage(storedAppLang);
            console.log(
              "[UserPreferences] Applied stored UI language to i18n:",
              storedAppLang
            );
          } catch (e) {
            console.error(
              "[UserPreferences] Failed to apply stored UI language to i18n:",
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
      console.log(
        "[ <====> UserPreferences <====> ] Fetched user profile from backend:",
        response.data
      );
      const backendLanguage = response.data?.audio_language?.code; // audio language
      const backendAppLanguage = response.data?.app_language?.code; // UI language

      // Extract and cache user profile data
      const profileData: UserProfile = {
        id: response.data?.id,
        full_name: response.data?.full_name,
        image: response.data?.image,
      };
      setUserProfile(profileData);
      console.log("[UserPreferences] Cached user profile:", profileData);

      if (backendLanguage) {
        console.log(
          "[UserPreferences] Synced language from backend:",
          backendLanguage
        );
        setSelectedLanguageState(backendLanguage);
        await AsyncStorage.setItem("userLanguages", backendLanguage);
      }
      if (backendAppLanguage) {
        console.log(
          "[UserPreferences] Synced app UI language from backend:",
          backendAppLanguage
        );
        setAppUiLanguageState(backendAppLanguage);
        await AsyncStorage.setItem("appUiLanguage", backendAppLanguage);
        // Apply backend authoritative value (might differ from cached storage)
        try {
          await i18n.changeLanguage(backendAppLanguage);
          console.log(
            "[UserPreferences] Applied backend UI language to i18n:",
            backendAppLanguage
          );
        } catch (e) {
          console.error(
            "[UserPreferences] Failed to apply backend UI language to i18n:",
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

      console.log(
        "[UserPreferences] Language preference saved locally:",
        language
      );
    } catch (error) {
      console.error(
        "[UserPreferences] Error saving language preference:",
        error
      );
      // State is already updated, so UI remains responsive even if storage fails
    }
  }, []);

  // Update app (UI) language
  const setAppUiLanguage = useCallback(async (language: string) => {
    try {
      setAppUiLanguageState(language); // immediate UI
      await AsyncStorage.setItem("appUiLanguage", language);

      apiClient
        .post("/user/update_language/", { app_language_code: language })
        .then(async () => {
          console.log(
            "[UserPreferences] App UI language synced to backend:",
            language
          );
          try {
            await i18n.changeLanguage(language);
            console.log(
              "[UserPreferences] Applied new UI language to i18n:",
              language
            );
          } catch (e) {
            console.error(
              "[UserPreferences] Failed to apply new UI language to i18n:",
              e
            );
          }
        })
        .catch((err) => {
          console.error(
            "[UserPreferences] Backend app UI language sync failed:",
            err
          );
        });

      console.log(
        "[UserPreferences] App UI language preference saved locally:",
        language
      );
    } catch (error) {
      console.error(
        "[UserPreferences] Error saving app UI language preference:",
        error
      );
    }
  }, []);

  return (
    <UserPreferencesContext.Provider
      value={{
        selectedLanguage,
        setSelectedLanguage,
        appUiLanguage,
        setAppUiLanguage,
        syncFromBackend,
        isLoading,
        userProfile,
        isProfileLoading,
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
