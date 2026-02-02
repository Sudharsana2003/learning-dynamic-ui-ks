/**
 * Version Check Hook
 *
 * Custom hook for checking app version against backend configuration.
 * Triggers version check when user becomes authenticated.
 */

import { useState, useEffect, useCallback } from 'react';
import { checkAppVersion, VersionCheckResponse } from '../api/version';

interface UseVersionCheckResult {
  versionStatus: VersionCheckResponse | null;
  isChecking: boolean;
  recheckVersion: () => Promise<void>;
}

/**
 * Hook to check app version status.
 *
 * @param isAuthenticated - Whether the user is currently authenticated
 * @returns Object containing version status, loading state, and recheck function
 */
export const useVersionCheck = (isAuthenticated: boolean): UseVersionCheckResult => {
  const [versionStatus, setVersionStatus] = useState<VersionCheckResponse | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const checkVersion = useCallback(async () => {
    if (!isAuthenticated) return;

    setIsChecking(true);
    try {
      const result = await checkAppVersion();
      setVersionStatus(result);
    } catch (error) {
      // Silently fail - don't block app if version check fails
      if (__DEV__) {
        console.warn('[useVersionCheck] Version check failed:', error);
      }
    } finally {
      setIsChecking(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    checkVersion();
  }, [checkVersion]);

  return { versionStatus, isChecking, recheckVersion: checkVersion };
};
