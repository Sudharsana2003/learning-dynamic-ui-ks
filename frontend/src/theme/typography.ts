import { getResponsiveTypography, scaleFontSize, FONT_SCALING_PROPS } from '../utils/responsiveUtils';

// Legacy fixed typography (kept for backward compatibility)
export const fixedTypography = {
  heading1: {
    color: "#fff",
    fontSize: 24,
    fontFamily: "Roboto_700Bold",
  },
  heading2: {
    color: "#fff",
    fontSize: 20,
    fontFamily: "Roboto_600SemiBold",
  },
  smallText: {
    color: "#fff",
    fontFamily: "Roboto_400Regular",
    fontSize: 14,
  },
  bodyText: {
    color: "#fff",
    fontFamily: "Roboto_400Regular",
    fontSize: 16,
  },
};

// New responsive typography system - auto-scales based on screen size and accessibility settings
export const typography = getResponsiveTypography();

// Utility function to create custom responsive text styles
export const createResponsiveTextStyle = (baseFontSize: number, options?: {
  color?: string;
  fontFamily?: string;
  allowFontScaling?: boolean;
  maxFontSizeMultiplier?: number;
}) => ({
  fontSize: scaleFontSize(baseFontSize),
  color: options?.color || "#fff",
  fontFamily: options?.fontFamily || "Roboto_400Regular",
  allowFontScaling: options?.allowFontScaling ?? FONT_SCALING_PROPS.allowFontScaling,
  maxFontSizeMultiplier: options?.maxFontSizeMultiplier ?? FONT_SCALING_PROPS.maxFontSizeMultiplier,
});
