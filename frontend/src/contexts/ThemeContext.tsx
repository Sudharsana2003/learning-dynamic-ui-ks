/**
 * Theme Context
 *
 * Manages app-wide theme state with support for:
 * - Light, dark, and system themes
 * - Persistence via AsyncStorage
 * - System appearance detection
 * - Backend sync (optional)
 *
 * Usage:
 * - Wrap app with ThemeProvider
 * - Use useTheme() hook to access theme colors and toggle function
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useColorScheme, StatusBar, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeMode, ThemeColors, getThemeColors, darkTheme } from '../theme/colors';
import { updateThemePreference } from '../utils/themeUtils';

const THEME_STORAGE_KEY = '@app_theme_preference';

interface ThemeContextType {
  /** Current theme mode preference ('light' | 'dark' | 'system') */
  themeMode: ThemeMode;
  /** Resolved theme based on mode and system preference ('light' | 'dark') */
  resolvedTheme: 'light' | 'dark';
  /** Theme color palette for current resolved theme */
  colors: ThemeColors;
  /** Whether the current resolved theme is dark */
  isDark: boolean;
  /** Set theme mode preference */
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  /** Toggle between light and dark (ignores system) */
  toggleTheme: () => Promise<void>;
  /** Whether theme is currently loading from storage */
  isLoading: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: React.ReactNode;
  /** Default theme mode if none is saved */
  defaultTheme?: ThemeMode;
  /** Whether to sync theme preference to backend */
  syncToBackend?: boolean;
  initialThemeFromBackend?: ThemeMode | null;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultTheme = 'system',
  syncToBackend = true,
  initialThemeFromBackend = null,
}) => {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>(defaultTheme);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadedFromBackend, setHasLoadedFromBackend] = useState(false);

  // Resolve the actual theme based on mode and system preference
  const resolvedTheme = useMemo((): 'light' | 'dark' => {
    if (themeMode === 'system') {
      return systemColorScheme === 'light' ? 'light' : 'dark';
    }
    return themeMode;
  }, [themeMode, systemColorScheme]);

  // Get colors for the resolved theme
  const colors = useMemo(() => getThemeColors(resolvedTheme), [resolvedTheme]);

  const isDark = resolvedTheme === 'dark';

  // Load saved theme preference on mount
  useEffect(() => {
    const loadThemePreference = async () => {
      try {
        const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme && ['light', 'dark', 'system'].includes(savedTheme)) {
          setThemeModeState(savedTheme as ThemeMode);
        } else if (savedTheme === null || savedTheme === 'null') {
          // Handle null initial value - default to system
          setThemeModeState('system');
          await AsyncStorage.setItem(THEME_STORAGE_KEY, 'system');
        }
      } catch (error) {
        console.error('[ThemeContext] Failed to load theme preference:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadThemePreference();
  }, []);

  useEffect(() => {
    if (
      !hasLoadedFromBackend &&
      initialThemeFromBackend !== undefined &&
      initialThemeFromBackend !== null
    ) {
      const syncThemeFromBackend = async () => {
        try {
          const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);

          // Only use backend value if no local preference exists
          if (!savedTheme || savedTheme === 'null') {
            const validTheme = ['light', 'dark', 'system'].includes(initialThemeFromBackend)
              ? initialThemeFromBackend
              : 'system';

            setThemeModeState(validTheme);
            await AsyncStorage.setItem(THEME_STORAGE_KEY, validTheme);
          }

          setHasLoadedFromBackend(true);
        } catch (error) {
          console.error('[ThemeContext] Failed to sync theme from backend:', error);
          setHasLoadedFromBackend(true);
        }
      };

      syncThemeFromBackend();
    }
  }, [initialThemeFromBackend, hasLoadedFromBackend]);

  // Update StatusBar based on theme
  useEffect(() => {
    StatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', true);
    if (Platform.OS === 'android') {
      StatusBar.setBackgroundColor(colors.background.primary, true);
    }
  }, [isDark, colors.background.primary]);

  // Set theme mode with persistence and optional backend sync
  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      try {
        setThemeModeState(mode);
        await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);

        // Sync to backend if enabled
        if (syncToBackend) {
          try {
            await updateThemePreference(mode);
          } catch (backendError) {
            // Log but don't fail - local preference is still saved
            console.warn('[ThemeContext] Failed to sync theme to backend:', backendError);
          }
        }
      } catch (error) {
        console.error('[ThemeContext] Failed to save theme preference:', error);
        throw error;
      }
    },
    [syncToBackend]
  );

  // Toggle between light and dark themes
  const toggleTheme = useCallback(async () => {
    const newTheme: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    await setThemeMode(newTheme);
  }, [resolvedTheme, setThemeMode]);

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      themeMode,
      resolvedTheme,
      colors,
      isDark,
      setThemeMode,
      toggleTheme,
      isLoading,
    }),
    [themeMode, resolvedTheme, colors, isDark, setThemeMode, toggleTheme, isLoading]
  );

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
};

/**
 * Hook to access theme context
 *
 * @example
 * const { colors, isDark, toggleTheme } = useTheme();
 *
 * // Use colors in styles
 * <View style={{ backgroundColor: colors.background.primary }}>
 *   <Text style={{ color: colors.text.primary }}>Hello</Text>
 * </View>
 *
 * // Toggle theme
 * <Button onPress={toggleTheme} title={isDark ? 'Light Mode' : 'Dark Mode'} />
 */
export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);

  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
};

/**
 * Hook to get just the colors without other theme utilities
 * Useful for components that only need color values
 */
export const useThemeColors = (): ThemeColors => {
  const { colors } = useTheme();
  return colors;
};

/**
 * Create themed styles helper
 * Use this to create styles that depend on theme colors
 *
 * @example
 * const ThemedComponent = () => {
 *   const styles = useThemedStyles((colors) => ({
 *     container: { backgroundColor: colors.background.primary },
 *     text: { color: colors.text.primary },
 *   }));
 *
 *   return <View style={styles.container}><Text style={styles.text}>Hello</Text></View>;
 * };
 */
export const useThemedStyles = <T extends Record<string, any>>(
  styleFactory: (colors: ThemeColors) => T
): T => {
  const { colors } = useTheme();
  return useMemo(() => styleFactory(colors), [colors, styleFactory]);
};

export default ThemeContext;
