/**
 * Auth Sync Component
 * 
 * Handles synchronization of user preferences and profile data from backend after authentication.
 * Runs once per session after user logs in.
 * 
 * Syncs:
 * 1. User language preference (audio_language)
 * 2. User profile data (stored in UserPreferencesContext for reuse)
 */

import { useEffect, useRef } from 'react';
import { useUserPreferences } from '../contexts/UserPreferencesContext';

interface AuthSyncProps {
  isAuthenticated: boolean;
}

export const AuthSync: React.FC<AuthSyncProps> = ({ isAuthenticated }) => {
  const { syncFromBackend } = useUserPreferences();
  const hasSynced = useRef(false);

  useEffect(() => {
    // Sync user preferences and profile from backend once after authentication
    if (isAuthenticated && !hasSynced.current) {
      console.log('[AuthSync] User authenticated, syncing preferences and profile from backend...');
      syncFromBackend()
        .then(() => {
          hasSynced.current = true;
          console.log('[AuthSync] Preferences and profile synced successfully');
        })
        .catch((error) => {
          console.error('[AuthSync] Failed to sync preferences:', error);
          // Don't retry automatically - local cache will be used
        });
    }

    // Reset sync flag when user logs out
    if (!isAuthenticated && hasSynced.current) {
      console.log('[AuthSync] User logged out, resetting sync flag');
      hasSynced.current = false;
    }
  }, [isAuthenticated, syncFromBackend]);

  return null; // This component doesn't render anything
};
