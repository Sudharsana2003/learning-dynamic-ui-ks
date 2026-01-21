/**
 * Theme Debug Menu
 *
 * Development-only component to quickly switch between themes
 * Shows a floating debug button when in development mode
 * Toggles between: light ↔ dark
 */

import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '../contexts/ThemeContext';

interface ThemeDebugMenuProps {
  visible?: boolean;
}

export const ThemeDebugMenu: React.FC<ThemeDebugMenuProps> = ({
  visible = __DEV__, // Only show in development
}) => {
  const { isDark, setThemeMode } = useTheme();

  if (!visible) return null;

  const toggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  return (
    <TouchableOpacity style={styles.floatingButton} onPress={toggleTheme} activeOpacity={0.8}>
      <Text style={styles.buttonText}>{isDark ? '🌙' : '☀️'}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  floatingButton: {
    position: 'absolute',
    bottom: 100,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1d2c37',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    zIndex: 9998,
  },
  buttonText: {
    fontSize: 24,
  },
});

export default ThemeDebugMenu;
