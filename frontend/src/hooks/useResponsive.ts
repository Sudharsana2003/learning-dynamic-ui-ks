import { useState, useEffect } from 'react';
import { Dimensions, ScaledSize } from 'react-native';
import {
  SCREEN_DIMENSIONS,
  isCompactDevice,
  isLargeScreen,
  getLayoutMetrics,
  scaleFontSize,
  scaleSize,
} from '../utils/responsiveUtils';

/**
 * Hook for responsive design and font scaling
 *
 * Provides responsive utilities and handles screen dimension changes.
 * Automatically updates when device orientation changes.
 */
export const useResponsive = () => {
  const [screenData, setScreenData] = useState(() => ({
    ...SCREEN_DIMENSIONS,
    ...getLayoutMetrics(),
    isCompact: isCompactDevice(),
    isLarge: isLargeScreen(),
  }));

  useEffect(() => {
    const subscription = Dimensions.addEventListener(
      'change',
      ({ window }: { window: ScaledSize }) => {
        const newLayoutMetrics = getLayoutMetrics();
        setScreenData({
          width: window.width,
          height: window.height,
          isSmall: window.width < 375,
          isMedium: window.width >= 375 && window.width < 414,
          isLarge: window.width >= 414,
          isTablet: window.width >= 768,
          columns: newLayoutMetrics.columns,
          spacing: newLayoutMetrics.spacing,
          cardWidth: newLayoutMetrics.cardWidth,
          isCompact: isCompactDevice(),
        });
      }
    );

    return () => subscription?.remove();
  }, []);

  return {
    // Screen dimensions
    ...screenData,

    // Utility functions
    scaleFontSize,
    scaleSize,

    // Responsive helpers
    getResponsiveTextSize: (baseSize: number) => scaleFontSize(baseSize),
    getResponsiveSpacing: (baseSpacing: number) => scaleSize(baseSpacing),

    // Layout helpers
    getCardWidth: (numColumns: number = 2, spacing: number = 16) => {
      const totalSpacing = spacing * (numColumns + 1);
      return (screenData.width - totalSpacing) / numColumns;
    },

    // Font scaling helpers
    getAccessibilityScale: () => {
      // Could be extended to check system font scale setting
      return 1; // Default scale
    },
  };
};

/**
 * Hook specifically for text scaling and typography
 */
export const useResponsiveText = () => {
  const { scaleFontSize } = useResponsive();

  return {
    heading1: (baseSize: number = 24) => scaleFontSize(baseSize),
    heading2: (baseSize: number = 20) => scaleFontSize(baseSize),
    body: (baseSize: number = 16) => scaleFontSize(baseSize),
    small: (baseSize: number = 14) => scaleFontSize(baseSize),
    caption: (baseSize: number = 12) => scaleFontSize(baseSize),
  };
};

export default useResponsive;
