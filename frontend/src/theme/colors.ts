/**
 * Theme Color Definitions
 *
 * Defines color palettes for light and dark themes.
 * All color values should be referenced through the theme context
 * to support dynamic theme switching.
 */

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeColors {
  // Background colors
  background: {
    primary: string;
    secondary: string;
    tertiary: string;
    card: string;
    modal: string;
    input: string;
    skeleton: string;
  };

  // Text colors
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    muted: string;
    inverse: string;
    disabled: string;
  };

  // Border colors
  border: {
    primary: string;
    secondary: string;
    focus: string;
    input: string;
  };

  // Status colors (same across themes)
  status: {
    success: string;
    successDark: string;
    error: string;
    errorAlt: string;
    warning: string;
    info: string;
    update: string;
  };

  // UI element colors
  ui: {
    accent: string;
    accentLight: string;
    disabled: string;
    overlay: string;
    overlayLight: string;
    overlayDark: string;
    separator: string;
    progress: string;
    progressBackground: string;
    loading: string;
  };

  // Brand colors (spec: #F16623, #E71F2C, #991C4A, #CF2E4E, #FF6B81)
  brand: {
    primary: string; // #CF2E4E — text ≥16px on dark, stroke
    primaryLight: string; // #FF6B81 — text ≤14px on dark (AA-safe)
    gradientStart: string; // #F16623 — orange (0%)
    gradientMid: string; // #E71F2C — red (30%)
    gradientEnd: string; // #991C4A — rose (100%)
  };

  // Premium/Membership colors
  premium: {
    text: string;
    textSecondary: string;
    button: string;
    gradientStart: string;
    gradientEnd: string;
    accent: string;
  };

  // Icon colors
  icon: {
    primary: string;
    secondary: string;
    accent: string;
    disabled: string;
    danger: string;
  };

  // Button colors
  button: {
    primaryBackground: string;
    primaryText: string;
    secondaryBackground: string;
    secondaryText: string;
    dangerBackground: string;
    dangerText: string;
    deleteBackground: string;
    disabledBackground: string;
    disabledText: string;
  };
}

export const darkTheme: ThemeColors = {
  background: {
    primary: '#0f0f0f',
    secondary: '#121212',
    tertiary: '#2a2a2a',
    card: '#1E1E1E',
    modal: '#0F0F0F',
    input: '#212121',
    skeleton: '#2A2A2A',
  },
  text: {
    primary: '#FFFFFF',
    secondary: '#CCCCCC',
    tertiary: '#999999',
    muted: '#929596',
    inverse: '#000000',
    disabled: '#5C5C5C',
  },
  border: {
    primary: '#333333',
    secondary: '#444444',
    focus: '#FFFFFF',
    input: '#5C5C5C',
  },
  status: {
    success: '#4CAF50',
    successDark: '#0D8C3E',
    error: '#F55555',
    errorAlt: '#E50914',
    warning: '#FFC107',
    info: '#2196F3',
    update: '#ff9900',
  },
  ui: {
    accent: '#FF6B00',
    accentLight: '#FF8533',
    disabled: '#666666',
    overlay: 'rgba(0, 0, 0, 0.7)',
    overlayLight: 'rgba(0, 0, 0, 0.5)',
    overlayDark: 'rgba(0, 0, 0, 0.8)',
    separator: '#333333',
    progress: '#FF6B6B',
    progressBackground: 'rgba(255, 255, 255, 0.3)',
    loading: '#007AFF',
  },
  brand: {
    primary: '#CF2E4E',
    primaryLight: '#FF6B81',
    gradientStart: '#F16623',
    gradientMid: '#E71F2C',
    gradientEnd: '#991C4A',
  },
  premium: {
    text: '#673B21',
    textSecondary: '#6A3F12',
    button: '#673B21',
    gradientStart: '#F9D684',
    gradientEnd: '#FBF1BF',
    accent: '#D4AF37',
  },
  icon: {
    primary: '#FFFFFF',
    secondary: '#929596',
    accent: '#FF6B00',
    disabled: '#5C5C5C',
    danger: '#FF4444',
  },
  button: {
    primaryBackground: '#FF6B00',
    primaryText: '#FFFFFF',
    secondaryBackground: '#333333',
    secondaryText: '#FFFFFF',
    dangerBackground: '#F55555',
    dangerText: '#FFFFFF',
    deleteBackground: '#FF3B30',
    disabledBackground: '#5C5C5C',
    disabledText: '#FFFFFF',
  },
};

export const lightTheme: ThemeColors = {
  background: {
    primary: '#FFFFFF',
    secondary: '#F5F5F5',
    tertiary: '#EEEEEE',
    card: '#F5F5F5',
    modal: '#FFFFFF',
    input: '#FFFFFF',
    skeleton: '#E0E0E0',
  },
  text: {
    primary: '#212121',
    secondary: '#929596',
    tertiary: '#929596',
    muted: '#929596',
    inverse: '#FFFFFF',
    disabled: '#BDBDBD',
  },
  border: {
    primary: '#E0E0E0',
    secondary: '#D0D0D0',
    focus: '#212121',
    input: '#E5E5E5',
  },
  status: {
    success: '#4CAF50',
    successDark: '#0D8C3E',
    error: '#E53935',
    errorAlt: '#E50914',
    warning: '#FB8C00',
    info: '#1E88E5',
    update: '#ff9900',
  },
  ui: {
    accent: '#FF6B00',
    accentLight: '#FF8533',
    disabled: '#BDBDBD',
    overlay: 'rgba(0, 0, 0, 0.5)',
    overlayLight: 'rgba(0, 0, 0, 0.3)',
    overlayDark: 'rgba(0, 0, 0, 0.6)',
    separator: '#E0E0E0',
    progress: '#FF6B6B',
    progressBackground: 'rgba(0, 0, 0, 0.1)',
    loading: '#007AFF',
  },
  brand: {
    primary: '#CF2E4E',
    primaryLight: '#FF6B81',
    gradientStart: '#F16623',
    gradientMid: '#E71F2C',
    gradientEnd: '#991C4A',
  },
  premium: {
    text: '#673B21',
    textSecondary: '#6A3F12',
    button: '#673B21',
    gradientStart: '#F9D684',
    gradientEnd: '#FBF1BF',
    accent: '#D4AF37',
  },
  icon: {
    primary: '#212121',
    secondary: '#929596',
    accent: '#FF6B00',
    disabled: '#BDBDBD',
    danger: '#E53935',
  },
  button: {
    primaryBackground: '#FF6B00',
    primaryText: '#FFFFFF',
    secondaryBackground: '#E0E0E0',
    secondaryText: '#212121',
    dangerBackground: '#E53935',
    dangerText: '#FFFFFF',
    deleteBackground: '#E0E0E0',
    disabledBackground: '#E0E0E0',
    disabledText: '#FFFFFF',
  },
};

/**
 * Get theme colors based on theme mode
 */
export const getThemeColors = (mode: 'light' | 'dark'): ThemeColors => {
  return mode === 'light' ? lightTheme : darkTheme;
};
