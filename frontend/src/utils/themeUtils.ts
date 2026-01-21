import { updateThemePreference as updateThemeAPI } from '@/api/user';

export type ThemePreference = 'system' | 'light' | 'dark';

/**
 * Update theme preference on server
 */
export const updateThemePreference = async (theme: ThemePreference): Promise<void> => {
  try {
    await updateThemeAPI(theme);
  } catch (error) {
    // Log but don't throw - theme preference is still saved locally
    console.warn('[themeUtils] Failed to sync theme to backend:', error);
  }
};

/**
 * Get display name for theme mode
 */
export const getThemeDisplayName = (theme: ThemePreference): string => {
  switch (theme) {
    case 'light':
      return 'Light';
    case 'dark':
      return 'Dark';
    case 'system':
      return 'System';
    default:
      return 'Dark';
  }
};

/**
 * Get all available theme options
 */
export const getThemeOptions = (): Array<{ value: ThemePreference; label: string }> => [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];
