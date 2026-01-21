import {
  getResponsiveTypography,
  scaleFontSize,
  FONT_SCALING_PROPS,
} from '../utils/responsiveUtils';

// Legacy fixed typography (kept for backward compatibility)
export const fixedTypography = {
  heading1: {
    fontSize: 24,
    fontFamily: 'Roboto_700Bold',
  },
  heading2: {
    fontSize: 20,
    fontFamily: 'Roboto_600SemiBold',
  },
  smallText: {
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
  },
  bodyText: {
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
// NOTE: Colors removed - components MUST override with theme colors via useTheme()
// Color mapping guide:
//   sectionTitle, showTitle, badgeText, overlayText → use colors.text.primary
//   episodeTitle, genreText, emptyText, emptySubtext → use colors.text.secondary
export const cardTypography = {
  // Section headers (e.g., "Continue Watching", "Latest Releases")
  // MUST override color with: { color: colors.text.primary }
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold' as const,
  },

  // Show/Series title on cards
  // MUST override color with: { color: colors.text.primary }
  showTitle: {
    fontSize: 14,
    fontWeight: '600' as const,
  },

  // Episode title or secondary text
  // MUST override color with: { color: colors.text.secondary }
  episodeTitle: {
    fontSize: 12,
    fontWeight: '400' as const,
  },

  // Genre or tertiary text
  // MUST override color with: { color: colors.text.secondary }
  genreText: {
    fontSize: 12,
    fontWeight: '400' as const,
  },

  // Badge text (episode count, etc.)
  // MUST override color with: { color: colors.text.primary }
  badgeText: {
    fontSize: 10,
    fontWeight: '600' as const,
  },

  // Small overlay text
  // MUST override color with: { color: colors.text.primary }
  overlayText: {
    fontSize: 12,
    fontWeight: '600' as const,
  },

  // Empty state text
  // MUST override color with: { color: colors.text.secondary }
  emptyText: {
    fontSize: 18,
    fontWeight: '400' as const,
  },

  // Empty state subtext
  // MUST override color with: { color: colors.text.secondary }
  emptySubtext: {
    fontSize: 14,
    fontWeight: '400' as const,
  },
};
