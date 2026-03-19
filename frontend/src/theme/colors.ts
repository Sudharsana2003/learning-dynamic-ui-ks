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

  // Brand colors (gradients and CTAs)
  brand: {
    primary: string;
    secondary: string;
    gradientStart: string;
    gradientMid: string;
    gradientEnd: string;
    cta: string;
    tabActive: string;
    tabInactive: string;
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
    primary: '#E71F2C',
    secondary: '#F16623',
    gradientStart: '#F16623',
    gradientMid: '#E71F2C',
    gradientEnd: '#991D4A',
    cta: '#E71F2C',
    tabActive: '#E71F2C',
    tabInactive: '#929596',
  },
  premium: {
    text: '#5D3208',
    textSecondary: '#6A3F12',
    button: '#6B3F12',
    gradientStart: '#FFE99E',
    gradientEnd: '#FED974',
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
    disabledBackground: '#999999',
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
    primary: '#E71F2C',
    secondary: '#F16623',
    gradientStart: '#F16623',
    gradientMid: '#E71F2C',
    gradientEnd: '#991D4A',
    cta: '#E71F2C',
    tabActive: '#E71F2C',
    tabInactive: '#929596',
  },
  premium: {
    text: '#5D3208',
    textSecondary: '#6A3F12',
    button: '#6B3F12',
    gradientStart: '#FFE99E',
    gradientEnd: '#FED974',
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
  },
};

/**
 * Get theme colors based on theme mode
 */
export const getThemeColors = (mode: 'light' | 'dark'): ThemeColors => {
  return mode === 'light' ? lightTheme : darkTheme;
};
