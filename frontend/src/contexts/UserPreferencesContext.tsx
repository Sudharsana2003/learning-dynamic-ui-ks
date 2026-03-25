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

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from '../api/apiClient';
import i18n from '../i18n';
import { resolveAppLanguage } from '../utils/systemLanguage';
import { registerSuperProperties } from '../services/posthog';

interface UserProfile {
  id: string;
  full_name: string;
  image: string | null;
  theme_preference: 'system' | 'light' | 'dark' | null;
}

interface UserPreferences {
  selectedLanguage: string;
}

export interface CaptionPreferences {
  enabled: boolean;
  language: string;
  showBackground: boolean;
  position: 'bottom' | 'lower_middle' | 'middle';
  fontSize: 'small' | 'normal' | 'large';
}

const DEFAULT_CAPTION_PREFS: CaptionPreferences = {
  enabled: false,
  language: 'en',
  showBackground: true,
  position: 'bottom',
  fontSize: 'normal',
};

interface UserPreferencesContextType {
  selectedLanguage: string; // audio language for video playback
  setSelectedLanguage: (language: string) => Promise<void>;
  appUiLanguage: string | null; // interface language (null = system default)
  setAppUiLanguage: (language: string | null) => Promise<void>;
  resolvedAppLanguage: string; // actual language code being used (resolved from system default)
  syncFromBackend: () => Promise<void>;
  clearUserData: () => void;
  isLoading: boolean;
  // User profile data (cached from backend)
  userProfile: UserProfile | null;
  isProfileLoading: boolean;
  translationLanguages: Array<{
    code: string;
    name: string;
    is_translation_supported: boolean;
  }>;
  // Profile image management
  updateProfileImage: (imageUri: string | null) => Promise<void>;
  setAutoUnlockEnabled: (enabled: boolean) => void;
  autoUnlockEnabled: boolean;
  zoomToFill: boolean;
  setZoomToFill: (enabled: boolean) => void;
  autoScrollEnabled: boolean;
  setAutoScrollEnabled: (enabled: boolean) => Promise<void>;
  // Caption/subtitle preferences
  captionPrefs: CaptionPreferences;
  setCaptionPrefs: (prefs: Partial<CaptionPreferences>) => void;
}

const UserPreferencesContext = createContext<UserPreferencesContextType | undefined>(undefined);

interface UserPreferencesProviderProps {
  children: React.ReactNode;
  defaultLanguage?: string;
}

export const UserPreferencesProvider: React.FC<UserPreferencesProviderProps> = ({
  children,
  defaultLanguage = 'ta', // Match backend default (Tamil)
}) => {
  const [selectedLanguage, setSelectedLanguageState] = useState<string>(defaultLanguage);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [appUiLanguage, setAppUiLanguageState] = useState<string | null>(null); // null = system default
  const [translationLanguages, setTranslationLanguages] = useState<Array<any>>([]);
  const [resolvedAppLanguage, setResolvedAppLanguage] = useState<string>('en');
  const [autoUnlockEnabled, setAutoUnlockEnabledState] = useState<boolean>(false);
  const [zoomToFill, setZoomToFillState] = useState<boolean>(false);
  const [autoScrollEnabled, setAutoScrollEnabledState] = useState<boolean>(true);
  const [captionPrefs, setCaptionPrefsState] = useState<CaptionPreferences>(DEFAULT_CAPTION_PREFS);

  // Centralized function to resolve and apply language
  const resolveAndApplyLanguage = useCallback(
    async (appLang: string | null) => {
      const resolved = resolveAppLanguage(appLang, translationLanguages);
      setResolvedAppLanguage(resolved);

      if (i18n.language !== resolved) {
        try {
          await i18n.changeLanguage(resolved);
          console.log(`[UserPreferences] Applied language: ${resolved}`);
        } catch (e) {
          console.error('[UserPreferences] Failed to apply language to i18n:', e);
        }
      }
      return resolved;
    },
    [translationLanguages]
  );

  // Load initial preferences from AsyncStorage on mount
  useEffect(() => {
    const loadInitialPreferences = async () => {
      try {
        // Load translation languages FIRST and WAIT for them
        let loadedTranslationLanguages: Array<any> = [];
        try {
          const translationsResponse = await apiClient.get('/languages/translations/');
          loadedTranslationLanguages = translationsResponse.data || [];
          setTranslationLanguages(loadedTranslationLanguages);
        } catch (err) {
          loadedTranslationLanguages = [
            { code: 'en', name: 'English', is_translation_supported: true },
          ];
          setTranslationLanguages(loadedTranslationLanguages);
        }

        const storedLanguage = await AsyncStorage.getItem('userLanguages'); // audio
        const storedAppLang = await AsyncStorage.getItem('appUiLanguage'); // UI (can be 'system_default' or null)
        const storedZoomToFill = await AsyncStorage.getItem('zoomToFill');
        if (storedZoomToFill === 'true') {
          setZoomToFillState(true);
        }

        const storedAutoScroll = await AsyncStorage.getItem('autoScrollEnabled');
        if (storedAutoScroll === 'false') {
          setAutoScrollEnabledState(false);
        }

        const storedAutoUnlock = await AsyncStorage.getItem('autoUnlockEnabled');
        if (storedAutoUnlock === 'true') {
          setAutoUnlockEnabledState(true);
        }

        const storedCaptionPrefs = await AsyncStorage.getItem('captionPrefs');
        if (storedCaptionPrefs) {
          try {
            setCaptionPrefsState({ ...DEFAULT_CAPTION_PREFS, ...JSON.parse(storedCaptionPrefs) });
          } catch {}
        }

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

        // Resolve and apply language using centralized function
        await resolveAndApplyLanguage(appLang);
      } catch (error) {
        console.error('[UserPreferences] Error loading preferences:', error);
        // Keep default language
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialPreferences();
  }, []);

  // Handle app state changes for system default language
  useEffect(() => {
    const handleLanguageValidationOnForeground = async (nextAppState: string) => {
      if (nextAppState === 'active') {
        // App returned to foreground
        // Re-validate system default language against backend-supported languages
        try {
          const storedAppLang = await AsyncStorage.getItem('appUiLanguage');

          // Only re-validate if user chose system default (null or 'system_default')
          if (!storedAppLang || storedAppLang === 'system_default' || storedAppLang === 'null') {
            console.log(
              '[UserPreferences] App foregrounded with system default - re-validating...'
            );
            await resolveAndApplyLanguage(null);
          }
        } catch (error) {
          console.error('[UserPreferences] Error in handleLanguageValidationOnForeground:', error);
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleLanguageValidationOnForeground);

    return () => {
      subscription?.remove();
    };
  }, [translationLanguages]); // Re-run if supported languages change

  // Sync language and profile from backend (called after login)
  const syncFromBackend = useCallback(async () => {
    // Don't sync if already loading or if profile already exists
    if (isProfileLoading) {
      return;
    }

    setIsProfileLoading(true);
    try {
      const response = await apiClient.get('/user/profile/');
      const backendLanguage = response.data?.audio_language?.code; // audio language
      const backendAppLanguage = response.data?.app_language?.code; // UI language (null means system default)

      // Extract and cache user profile data
      const profileData: UserProfile = {
        id: response.data?.id,
        full_name: response.data?.full_name,
        image: response.data?.image,
        theme_preference: response.data?.theme_preference || null,
      };
      setUserProfile(profileData);

      if (backendLanguage) {
        setSelectedLanguageState(backendLanguage);
        await AsyncStorage.setItem('userLanguages', backendLanguage);
      }

      if (typeof response.data?.auto_unlock_enabled === 'boolean') {
        setAutoUnlockEnabledState(response.data.auto_unlock_enabled);
        await AsyncStorage.setItem(
          'autoUnlockEnabled',
          response.data.auto_unlock_enabled.toString()
        );
      }

      if (typeof response.data?.auto_scroll_enabled === 'boolean') {
        setAutoScrollEnabledState(response.data.auto_scroll_enabled);
        await AsyncStorage.setItem(
          'autoScrollEnabled',
          response.data.auto_scroll_enabled.toString()
        );
      }

      // Handle app UI language (can be null for system default)
      if (backendAppLanguage) {
        setAppUiLanguageState(backendAppLanguage);
        await AsyncStorage.setItem('appUiLanguage', backendAppLanguage);
        await resolveAndApplyLanguage(backendAppLanguage);
      } else {
        setAppUiLanguageState(null);
        await AsyncStorage.removeItem('appUiLanguage');

        // Load translation languages if not already loaded
        if (translationLanguages.length === 0) {
          try {
            const translationsResponse = await apiClient.get('/languages/translations/');
            setTranslationLanguages(translationsResponse.data || []);
          } catch (err) {
            setTranslationLanguages([
              { code: 'en', name: 'English', is_translation_supported: true },
            ]);
          }
        }

        await resolveAndApplyLanguage(null);
      }
    } catch (error) {
      console.error('[UserPreferences] Error syncing from backend:', error);
      // Keep local cached value
    } finally {
      setIsProfileLoading(false);
    }
  }, [isProfileLoading, userProfile, resolveAndApplyLanguage, translationLanguages.length]);

  const setSelectedLanguage = useCallback(async (language: string) => {
    try {
      // Update state immediately for responsive UI
      setSelectedLanguageState(language);

      // Persist to AsyncStorage (fast local cache)
      await AsyncStorage.setItem('userLanguages', language);

      // Sync to backend (non-blocking for UI responsiveness)
      apiClient
        .post('/user/update_language/', { language_code: language })
        .then(() => {
          console.log('[UserPreferences] Language synced to backend:', language);
        })
        .catch((error) => {
          console.error('[UserPreferences] Backend sync failed (will retry on next login):', error);
          // Local state is already updated, so user experience isn't affected
        });
    } catch (error) {
      console.error('[UserPreferences] Error saving language preference:', error);
      // State is already updated, so UI remains responsive even if storage fails
    }
  }, []);

  const clearUserData = useCallback(() => {
    console.log('[UserPreferences] Clearing user data on logout');
    setUserProfile(null);
    setIsProfileLoading(false);
  }, []);

  // Update app (UI) language (null = system default)
  const setAppUiLanguage = useCallback(
    async (language: string | null) => {
      try {
        setAppUiLanguageState(language); // immediate UI state update

        // Save preference
        if (language === null) {
          await AsyncStorage.removeItem('appUiLanguage');
        } else {
          await AsyncStorage.setItem('appUiLanguage', language);
        }

        // Resolve and apply language using centralized function
        await resolveAndApplyLanguage(language);

        // Sync to backend (non-blocking)
        apiClient
          .post('/user/update_language/', {
            app_language_code: language === null ? 'system_default' : language,
          })
          .then(() => {
            console.log(
              '[UserPreferences] App UI language synced to backend:',
              language === null ? 'system_default' : language
            );
          })
          .catch((err) => {
            console.error('[UserPreferences] Backend app UI language sync failed:', err);
          });
      } catch (error) {
        console.error('[UserPreferences] Error saving app UI language preference:', error);
      }
    },
    [translationLanguages]
  );

  const setAutoUnlockEnabled = useCallback(async (enabled: boolean) => {
    try {
      setAutoUnlockEnabledState(enabled);
      await AsyncStorage.setItem('autoUnlockEnabled', enabled.toString());
      console.log('[UserPreferences] Auto-unlock preference updated:', enabled);

      apiClient
        .patch('/user/profile/update/', { auto_unlock_enabled: enabled })
        .then(() => {
          console.log('[UserPreferences] Auto-unlock preference synced to backend:', enabled);
        })
        .catch((error) => {
          console.error(
            '[UserPreferences] Backend auto-unlock sync failed (will retry on next login):',
            error
          );
        });
    } catch (error) {
      console.error('[UserPreferences] Error saving auto-unlock preference:', error);
    }
  }, []);

  const setZoomToFill = useCallback((enabled: boolean) => {
    setZoomToFillState(enabled);
    AsyncStorage.setItem('zoomToFill', enabled ? 'true' : 'false');
    registerSuperProperties({ zoom_to_fill: enabled });
  }, []);

  const setAutoScrollEnabled = useCallback(async (enabled: boolean) => {
    try {
      setAutoScrollEnabledState(enabled);
      await AsyncStorage.setItem('autoScrollEnabled', enabled.toString());

      apiClient
        .patch('/user/profile/update/', { auto_scroll_enabled: enabled })
        .then(() => {
          console.log('[UserPreferences] Auto-scroll preference synced to backend:', enabled);
        })
        .catch((error) => {
          console.error(
            '[UserPreferences] Backend auto-scroll sync failed (will retry on next login):',
            error
          );
        });
    } catch (error) {
      console.error('[UserPreferences] Error saving auto-scroll preference:', error);
    }
  }, []);

  const setCaptionPrefs = useCallback((partial: Partial<CaptionPreferences>) => {
    setCaptionPrefsState((prev) => {
      const updated = { ...prev, ...partial };
      AsyncStorage.setItem('captionPrefs', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Register initial zoom super property once loaded
  useEffect(() => {
    if (!isLoading) {
      registerSuperProperties({ zoom_to_fill: zoomToFill });
    }
  }, [isLoading]); // Only on initial load

  // Update profile image (upload new or delete)
  const updateProfileImage = useCallback(async (imageUri: string | null) => {
    try {
      if (imageUri === null) {
        await apiClient.patch('/user/profile/update/', {
          image: null,
        });
        setUserProfile((prev) => (prev ? { ...prev, image: null } : null));
      } else {
        const optimisticImageUri = `${imageUri}?t=${Date.now()}`;
        setUserProfile((prev) => (prev ? { ...prev, image: optimisticImageUri } : null));

        const formData = new FormData();
        const filename = imageUri.split('/').pop() || 'profile.jpg';
        const match = /\.(\w+)$/.exec(filename);
        const type = match ? `image/${match[1]}` : 'image/jpeg';

        formData.append('image', {
          uri: imageUri,
          name: filename,
          type,
        } as any);

        const response = await apiClient.patch('/user/profile/update/', formData, {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        });

        const backendImageUrl = response.data?.image;
        if (backendImageUrl) {
          const separator = backendImageUrl.includes('?') ? '&' : '?';
          const cacheBustedUrl = `${backendImageUrl}${separator}t=${Date.now()}`;
          setUserProfile((prev) => (prev ? { ...prev, image: cacheBustedUrl } : null));
        }
      }
    } catch (error) {
      console.error('[UserPreferences] Error updating profile image:', error);
      try {
        const response = await apiClient.get('/user/profile/');
        setUserProfile((prev) => (prev ? { ...prev, image: response.data?.image } : null));
      } catch (revertError) {
        console.error('[UserPreferences] Error reverting image:', revertError);
      }
      throw error; // Re-throw so the caller can handle it
    }
  }, []);

  return (
    <UserPreferencesContext.Provider
      value={{
        selectedLanguage,
        setSelectedLanguage,
        appUiLanguage,
        setAppUiLanguage,
        resolvedAppLanguage,
        syncFromBackend,
        clearUserData,
        isLoading,
        userProfile,
        isProfileLoading,
        translationLanguages,
        updateProfileImage,
        autoUnlockEnabled,
        setAutoUnlockEnabled,
        zoomToFill,
        setZoomToFill,
        autoScrollEnabled,
        setAutoScrollEnabled,
        captionPrefs,
        setCaptionPrefs,
      }}
    >
      {children}
    </UserPreferencesContext.Provider>
  );
};

export const useUserPreferences = (): UserPreferencesContextType => {
  const context = useContext(UserPreferencesContext);
  if (context === undefined) {
    throw new Error('useUserPreferences must be used within a UserPreferencesProvider');
  }
  return context;
};
