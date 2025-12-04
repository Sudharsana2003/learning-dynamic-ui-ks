/**
 * Responsive Design Utilities
 * 
 * Provides responsive font scaling and dimension utilities for consistent
 * typography and layout across different screen sizes and accessibility settings.
 */

import { Dimensions, PixelRatio } from 'react-native';

// Get screen dimensions
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Base design dimensions (iPhone 14 Pro / similar mid-range device)
const BASE_WIDTH = 390;
const BASE_HEIGHT = 844;

/**
 * Scales font size responsively based on screen width and pixel density
 * Ensures fonts are readable across different device sizes while respecting accessibility
 * 
 * @param fontSize - Base font size from design
 * @param factor - Scaling factor (default: 0.5 for moderate scaling)
 * @returns Scaled font size that adapts to screen size
 */
export const scaleFontSize = (fontSize: number, factor: number = 0.5): number => {
  const scale = SCREEN_WIDTH / BASE_WIDTH;
  const newSize = fontSize + (scale - 1) * fontSize * factor;
  
  // Ensure minimum readable size and maximum reasonable size
  const minSize = fontSize * 0.85;
  const maxSize = fontSize * 1.3;
  
  return Math.max(minSize, Math.min(maxSize, newSize));
};

/**
 * Scales dimensions (width, height, margins, paddings) responsively
 * 
 * @param size - Base size value
 * @returns Scaled size value
 */
export const scaleSize = (size: number): number => {
  const scale = SCREEN_WIDTH / BASE_WIDTH;
  return PixelRatio.roundToNearestPixel(size * scale);
};

/**
 * Gets responsive spacing values for consistent margins and paddings
 * 
 * @param baseSpacing - Base spacing value
 * @returns Scaled spacing value
 */
export const getResponsiveSpacing = (baseSpacing: number): number => {
  return scaleSize(baseSpacing);
};

/**
 * Determines if the current device should use compact layout
 * Useful for adjusting UI density on smaller screens
 * 
 * @returns True if device should use compact layout
 */
export const isCompactDevice = (): boolean => {
  return SCREEN_WIDTH < 375 || SCREEN_HEIGHT < 667;
};

/**
 * Determines if the current device is a tablet/large screen
 * 
 * @returns True if device is considered large screen
 */
export const isLargeScreen = (): boolean => {
  return SCREEN_WIDTH >= 768;
};

/**
 * Gets responsive card dimensions for show cards
 * Adjusts card sizes based on screen width while maintaining aspect ratios
 * 
 * @param variant - Card variant type
 * @returns Responsive card dimensions
 */
export const getResponsiveCardDimensions = (variant: 'default' | 'comingSoon' | 'wide' | 'small') => {
  const baseMetrics = {
    default: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
    comingSoon: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
    wide: { W: 208, H: 253, IMAGE_H: 130, GAP: 10 },
    small: { W: 110, H: 205, IMAGE_H: 145, GAP: 8 },
  };

  const base = baseMetrics[variant];
  
  // Smart extra height - only add what's needed based on actual scaling
  const currentGenreFontSize = scaleFontSize(14);
  const currentTitleFontSize = scaleFontSize(20);
  const extraTextSpace = Math.max(0, (currentGenreFontSize - 14) + (currentTitleFontSize - 20));
  const adjustedHeight = base.H + Math.max(15, extraTextSpace * 1.5);
  
  return {
    W: scaleSize(base.W),
    H: scaleSize(adjustedHeight),
    IMAGE_H: scaleSize(base.IMAGE_H),
    GAP: scaleSize(base.GAP),
  };
};

/**
 * Font scaling properties for Text components
 * Provides consistent font scaling behavior across the app
 */
export const FONT_SCALING_PROPS = {
  // Allow font scaling but limit maximum scale to prevent layout breaks
  allowFontScaling: true,
  maxFontSizeMultiplier: 1.3, // Max 30% increase from accessibility settings
};

/**
 * Gets responsive typography styles with proper font scaling
 * Replaces the fixed typography system with responsive values
 */
export const getResponsiveTypography = () => ({
  heading1: {
    color: "#fff",
    fontSize: scaleFontSize(24),
    fontFamily: "Roboto_700Bold",
    ...FONT_SCALING_PROPS,
  },
  heading2: {
    color: "#fff", 
    fontSize: scaleFontSize(20),
    fontFamily: "Roboto_600SemiBold",
    ...FONT_SCALING_PROPS,
  },
  smallText: {
    color: "#fff",
    fontFamily: "Roboto_400Regular",
    fontSize: scaleFontSize(14),
    ...FONT_SCALING_PROPS,
  },
  bodyText: {
    color: "#fff",
    fontFamily: "Roboto_400Regular", 
    fontSize: scaleFontSize(16),
    ...FONT_SCALING_PROPS,
  },
  caption: {
    color: "#666",
    fontFamily: "Roboto_400Regular",
    fontSize: scaleFontSize(12),
    ...FONT_SCALING_PROPS,
  },
});

/**
 * Screen dimension utilities
 */
export const SCREEN_DIMENSIONS = {
  width: SCREEN_WIDTH,
  height: SCREEN_HEIGHT,
  isSmall: SCREEN_WIDTH < 375,
  isMedium: SCREEN_WIDTH >= 375 && SCREEN_WIDTH < 414,
  isLarge: SCREEN_WIDTH >= 414,
  isTablet: SCREEN_WIDTH >= 768,
};

/**
 * Responsive breakpoints for different screen sizes
 */
export const BREAKPOINTS = {
  small: 320,
  medium: 375,
  large: 414,
  tablet: 768,
};

/**
 * Gets responsive layout metrics based on screen size
 * Useful for adjusting number of columns, spacing, etc.
 */
export const getLayoutMetrics = () => {
  const { width } = SCREEN_DIMENSIONS;
  
  if (width >= BREAKPOINTS.tablet) {
    return {
      columns: 3,
      spacing: getResponsiveSpacing(16),
      cardWidth: (width - getResponsiveSpacing(48)) / 3, // 3 columns with spacing
    };
  } else if (width >= BREAKPOINTS.large) {
    return {
      columns: 2,
      spacing: getResponsiveSpacing(12),  
      cardWidth: (width - getResponsiveSpacing(36)) / 2, // 2 columns with spacing
    };
  } else {
    return {
      columns: 1,
      spacing: getResponsiveSpacing(16),
      cardWidth: width - getResponsiveSpacing(32), // Single column with margins
    };
  }
};