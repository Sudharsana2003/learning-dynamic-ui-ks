/**
 * Auth Sync Component
 *
 * Handles synchronization of user preferences, profile data, and available languages from backend after authentication.
 * Runs once per session after user logs in.
 *
 * Syncs:
 * 1. User language preference (audio_language)
 * 2. User profile data (stored in UserPreferencesContext for reuse)
 * 3. Available audio languages (stored in LanguagesContext for video player)
 */

import { useEffect, useRef } from 'react';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { useLanguages } from '../contexts/LanguagesContext';

interface AuthSyncProps {
  isAuthenticated: boolean;
}

export const AuthSync: React.FC<AuthSyncProps> = ({ isAuthenticated }) => {
  const { syncFromBackend, clearUserData } = useUserPreferences();
  const { fetchIfAuthenticated } = useLanguages();
  const hasSynced = useRef(false);

  useEffect(() => {
    // Sync user preferences, profile, and languages from backend once after authentication
    if (isAuthenticated && !hasSynced.current) {
      console.log(
        '[AuthSync] User authenticated, syncing preferences, profile, and languages from backend...'
      );

      // Sync both user preferences and languages in parallel
      Promise.all([syncFromBackend(), fetchIfAuthenticated()])
        .then(() => {
          hasSynced.current = true;
          console.log('[AuthSync] Preferences, profile, and languages synced successfully');
        })
        .catch((error) => {
          console.error('[AuthSync] Failed to sync data:', error);
          // Don't retry automatically - local cache will be used
        });
    }

    // Reset sync flag and clear user data when user logs out
    if (!isAuthenticated && hasSynced.current) {
      console.log('[AuthSync] User logged out, clearing user data and resetting sync flag');
      clearUserData();
      hasSynced.current = false;
    }
  }, [isAuthenticated, syncFromBackend, fetchIfAuthenticated, clearUserData]);

  return null; // This component doesn't render anything
};
