import React from 'react';
import { Text as RNText, TextProps as RNTextProps } from 'react-native';

interface GlobalTextProps extends RNTextProps {
  /** Convenience flag: set scalable to true to allow user font scaling */
  scalable?: boolean;
  /** Override max size multiplier when scaling is enabled */
  maxFontSizeMultiplier?: number;
}

/**
 * GlobalText centralizes text rendering rules:
 * - Font scaling disabled by default for layout consistency
 * - Enable scaling easily via `scalable` or explicit `allowFontScaling`
 * - Caps size with maxFontSizeMultiplier=1 when scaling is off
 */
const GlobalText: React.FC<GlobalTextProps> = ({
  scalable = false,
  allowFontScaling,
  maxFontSizeMultiplier,
  ...props
}) => {
  // If caller provided allowFontScaling explicitly, honor that over scalable flag.
  const finalAllow = allowFontScaling !== undefined ? allowFontScaling : scalable;
  const finalMaxMultiplier = finalAllow
    ? maxFontSizeMultiplier
    : (maxFontSizeMultiplier !== undefined ? maxFontSizeMultiplier : 1);

  return (
    <RNText
      allowFontScaling={finalAllow}
      maxFontSizeMultiplier={finalMaxMultiplier}
      {...props}
    />
  );
};

export { GlobalText };
export default GlobalText;