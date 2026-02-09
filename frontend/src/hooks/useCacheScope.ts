/**
 * Purpose: Centralized hook to build cache scope (language + user) for caching.
 * Keeps cache key behavior consistent without importing i18n in every consumer.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import type { CacheScope } from '../services/cache';

export const useCacheScope = (): CacheScope => {
  const { i18n } = useTranslation();
  const { userProfile } = useUserPreferences();

  return useMemo(
    () => ({
      language: i18n.language,
      userId: userProfile?.id ?? null,
    }),
    [i18n.language, userProfile?.id]
  );
};
