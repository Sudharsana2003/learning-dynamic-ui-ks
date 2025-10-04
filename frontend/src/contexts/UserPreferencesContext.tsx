/**
 * User Preferences Context
 * 
 * Manages user preferences like language selection in memory instead of
 * repeatedly accessing storage. Uses AsyncStorage for fast, non-sensitive
 * preference data with global state management across the app.
 */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface UserPreferences {
  selectedLanguage: string;
}

interface UserPreferencesContextType {
  selectedLanguage: string;
  setSelectedLanguage: (language: string) => Promise<void>;
  isLoading: boolean;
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

  const setSelectedLanguage = useCallback(async (language: string) => {
    try {
      // Update state immediately for responsive UI
      setSelectedLanguageState(language);
      
      // Persist to AsyncStorage in background (faster than SecureStore)
      await AsyncStorage.setItem('userLanguages', language);
      console.log('[UserPreferences] Language preference saved:', language);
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
        isLoading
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