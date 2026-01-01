import {
  getResponsiveTypography,
  scaleFontSize,
  FONT_SCALING_PROPS,
} from '../utils/responsiveUtils';

// Legacy fixed typography (kept for backward compatibility)
export const fixedTypography = {
  heading1: {
    color: '#fff',
    fontSize: 24,
    fontFamily: 'Roboto_700Bold',
  },
  heading2: {
    color: '#fff',
    fontSize: 20,
    fontFamily: 'Roboto_600SemiBold',
  },
  smallText: {
    color: '#fff',
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
  },
  bodyText: {
    color: '#fff',
    fontFamily: 'Roboto_400Regular',
    fontSize: 16,
  },
};

// New responsive typography system - auto-scales based on screen size and accessibility settings
export const typography = getResponsiveTypography();

// Utility function to create custom responsive text styles
export const createResponsiveTextStyle = (
  baseFontSize: number,
  options?: {
    color?: string;
    fontFamily?: string;
    allowFontScaling?: boolean;
    maxFontSizeMultiplier?: number;
  }
) => ({
  fontSize: scaleFontSize(baseFontSize),
  color: options?.color || '#fff',
  fontFamily: options?.fontFamily || 'Roboto_400Regular',
  allowFontScaling: options?.allowFontScaling ?? FONT_SCALING_PROPS.allowFontScaling,
  maxFontSizeMultiplier: options?.maxFontSizeMultiplier ?? FONT_SCALING_PROPS.maxFontSizeMultiplier,
});

// Standardized card typography styles for consistent UI across all components
export const cardTypography = {
  // Section headers (e.g., "Continue Watching", "Latest Releases")
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold' as const,
    color: '#FFFFFF',
  },

  // Show/Series title on cards
  showTitle: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: '#FFFFFF',
  },

  // Episode title or secondary text
  episodeTitle: {
    fontSize: 12,
    fontWeight: '400' as const,
    color: '#CCCCCC',
  },

  // Genre or tertiary text
  genreText: {
    fontSize: 12,
    fontWeight: '400' as const,
    color: '#CCCCCC',
  },

  // Badge text (episode count, etc.)
  badgeText: {
    fontSize: 10,
    fontWeight: '600' as const,
    color: '#FFFFFF',
  },

  // Small overlay text
  overlayText: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: '#FFFFFF',
  },

  // Empty state text
  emptyText: {
    fontSize: 18,
    fontWeight: '400' as const,
    color: '#CCCCCC',
  },

  emptySubtext: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: '#999999',
  },
};
