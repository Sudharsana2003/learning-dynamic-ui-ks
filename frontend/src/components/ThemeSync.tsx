import React, { useEffect } from 'react';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeMode } from '../theme/colors';

export const ThemeSync: React.FC = () => {
  const { userProfile } = useUserPreferences();
  const { setThemeMode, themeMode } = useTheme();

  useEffect(() => {
    if (userProfile?.theme_preference) {
      const backendTheme = userProfile.theme_preference;

      if (backendTheme !== themeMode && ['light', 'dark', 'system'].includes(backendTheme)) {
        console.log('[ThemeSync] Syncing theme from backend:', backendTheme);
        setThemeMode(backendTheme as ThemeMode).catch((error) => {
          console.error('[ThemeSync] Failed to sync theme from backend:', error);
        });
      }
    }
  }, [userProfile?.theme_preference]);

  return null;
};
