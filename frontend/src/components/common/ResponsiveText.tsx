import React from 'react';
import { Text as RNText, TextProps as RNTextProps, TextStyle } from 'react-native';
import { FONT_SCALING_PROPS } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

/**
 * Responsive Text Component
 *
 * Wraps React Native's Text component with consistent font scaling behavior.
 * Automatically applies accessibility font scaling with reasonable limits.
 */

export interface ResponsiveTextProps extends RNTextProps {
  /**
   * Override allowFontScaling (default: true)
   * Set to false for UI elements that shouldn't scale with system font size
   */
  allowFontScaling?: boolean;

  /**
   * Override maxFontSizeMultiplier (default: 1.3)
   * Maximum scale factor for font size accessibility
   */
  maxFontSizeMultiplier?: number;

  /**
   * Typography variant - applies predefined responsive styles
   */
  variant?: 'heading1' | 'heading2' | 'body' | 'small' | 'caption';
}

/**
 * ResponsiveText component that handles font scaling properly
 *
 * Usage:
 * <ResponsiveText variant="heading1">Main Title</ResponsiveText>
 * <ResponsiveText style={{fontSize: 16}} allowFontScaling={false}>Fixed Size</ResponsiveText>
 */
export const ResponsiveText: React.FC<ResponsiveTextProps> = ({
  allowFontScaling = FONT_SCALING_PROPS.allowFontScaling,
  maxFontSizeMultiplier = FONT_SCALING_PROPS.maxFontSizeMultiplier,
  variant,
  style,
  ...props
}) => {
  const { colors } = useTheme();

  // Get variant styles if specified
  const getVariantStyle = (): TextStyle => {
    switch (variant) {
      case 'heading1':
        return {
          fontSize: 24,
          fontFamily: 'Roboto_700Bold',
          color: colors.text.primary,
        };
      case 'heading2':
        return {
          fontSize: 20,
          fontFamily: 'Roboto_600SemiBold',
          color: colors.text.primary,
        };
      case 'body':
        return {
          fontSize: 16,
          fontFamily: 'Roboto_400Regular',
          color: colors.text.primary,
        };
      case 'small':
        return {
          fontSize: 14,
          fontFamily: 'Roboto_400Regular',
          color: colors.text.secondary,
        };
      case 'caption':
        return {
          fontSize: 12,
          fontFamily: 'Roboto_400Regular',
          color: colors.text.secondary,
        };
      default:
        return {};
    }
  };

  const variantStyle = variant ? getVariantStyle() : {};
  const combinedStyle = [variantStyle, style];

  return (
    <RNText
      {...props}
      style={combinedStyle}
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
    />
  );
};

export default ResponsiveText;
