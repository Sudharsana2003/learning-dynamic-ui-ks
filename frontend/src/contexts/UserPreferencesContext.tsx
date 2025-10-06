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

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from '../api/apiClient';

interface UserProfile {
  id: string;
  full_name: string;
  image: string | null;
}

interface UserPreferences {
  selectedLanguage: string;
}

interface UserPreferencesContextType {
  selectedLanguage: string;
  setSelectedLanguage: (language: string) => Promise<void>;
  syncFromBackend: () => Promise<void>;
  isLoading: boolean;
  // User profile data (cached from backend)
  userProfile: UserProfile | null;
  isProfileLoading: boolean;
}

const UserPreferencesContext = createContext<UserPreferencesContextType | undefined>(undefined);

interface UserPreferencesProviderProps {
  children: React.ReactNode;
  defaultLanguage?: string;
}

export const UserPreferencesProvider: React.FC<UserPreferencesProviderProps> = ({ 
  children, 
  defaultLanguage = 'ta' // Match backend default (Tamil)
}) => {
  const [selectedLanguage, setSelectedLanguageState] = useState<string>(defaultLanguage);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);

  // Load initial preferences from AsyncStorage on mount
  useEffect(() => {
    const loadInitialPreferences = async () => {
      try {
        const storedLanguage = await AsyncStorage.getItem('userLanguages');
        if (storedLanguage) {
          console.log('[UserPreferences] Loaded language from storage:', storedLanguage);
          setSelectedLanguageState(storedLanguage);
        }
      } catch (error) {
        console.error('[UserPreferences] Error loading preferences:', error);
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
      const response = await apiClient.get('/user/profile/');
      const backendLanguage = response.data?.audio_language?.code;
      
      // Extract and cache user profile data
      const profileData: UserProfile = {
        id: response.data?.id,
        full_name: response.data?.full_name,
        image: response.data?.image,
      };
      setUserProfile(profileData);
      console.log('[UserPreferences] Cached user profile:', profileData);
      
      if (backendLanguage) {
        console.log('[UserPreferences] Synced language from backend:', backendLanguage);
        setSelectedLanguageState(backendLanguage);
        await AsyncStorage.setItem('userLanguages', backendLanguage);
      }
    } catch (error) {
      console.error('[UserPreferences] Error syncing from backend:', error);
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
      await AsyncStorage.setItem('userLanguages', language);
      
      // Sync to backend (non-blocking for UI responsiveness)
      apiClient.post('/user/update_language/', { language_code: language })
        .then(() => {
          console.log('[UserPreferences] Language synced to backend:', language);
        })
        .catch((error) => {
          console.error('[UserPreferences] Backend sync failed (will retry on next login):', error);
          // Local state is already updated, so user experience isn't affected
        });
      
      console.log('[UserPreferences] Language preference saved locally:', language);
    } catch (error) {
      console.error('[UserPreferences] Error saving language preference:', error);
      // State is already updated, so UI remains responsive even if storage fails
    }
  }, []);

  return (
    <UserPreferencesContext.Provider
      value={{
        selectedLanguage,
        setSelectedLanguage,
        syncFromBackend,
        isLoading,
        userProfile,
        isProfileLoading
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