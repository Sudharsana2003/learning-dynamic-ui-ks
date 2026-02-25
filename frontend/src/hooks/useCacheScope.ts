/**
 * Purpose: Centralized hook to build cache scope (language + user) for caching.
 * Keeps cache key behavior consistent without importing i18n in every consumer.
 * Also persists scope to MMKV so background tasks can read it.
 */
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import type { CacheScope } from '../services/cache';
import { persistScope } from '../services/cache/cacheKeys';

export const useCacheScope = (): CacheScope => {
  const { i18n } = useTranslation();
  const { userProfile } = useUserPreferences();

  const scope = useMemo(
    () => ({
      language: i18n.language,
      userId: userProfile?.id ?? null,
    }),
    [i18n.language, userProfile?.id]
  );

  // Persist scope to MMKV so background fetch tasks can read it
  useEffect(() => {
    persistScope(scope);
  }, [scope]);

  return scope;
};
