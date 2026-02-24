/**
 * Animated Card Wrapper for Horizontal Carousels
 *
 * Provides scale animation for carousel cards based on scroll position.
 * Cards scale up when active (centered) and scale down when inactive.
 *
 * Usage:
 * ```tsx
 * const constants = getCarouselConstants(itemWidth);
 * const scrollX = useSharedValue(0);
 * const isScrollActive = useSharedValue(0);
 *
 * <AnimatedCardWrapper
 *   index={0}
 *   scrollX={scrollX}
 *   isScrollActive={isScrollActive}
 *   snapInterval={constants.SNAP_INTERVAL}
 *   shouldAnimate={items.length > 2}
 * >
 *   <YourCard />
 * </AnimatedCardWrapper>
 * ```
 */

import React from 'react';
import Animated, {
  useAnimatedStyle,
  interpolate,
  Extrapolation,
  SharedValue,
  withTiming,
} from 'react-native-reanimated';

// --- Default animation constants ---
export const CAROUSEL_ANIMATION_CONSTANTS = {
  ACTIVE_SCALE: 1.0,
  INACTIVE_SCALE: 0.92,
  CARD_GAP: 8, // marginHorizontal: 4 on each side
  SCALE_ANIMATION_DURATION: 300,
} as const;

/**
 * Calculate carousel constants based on item width
 * @param itemWidth - Width of a single carousel item
 * @param cardGap - Gap between cards (default: 8)
 * @returns Object with SNAP_INTERVAL and other constants
 */
export const getCarouselConstants = (
  itemWidth: number,
  cardGap: number = CAROUSEL_ANIMATION_CONSTANTS.CARD_GAP
) => {
  return {
    ...CAROUSEL_ANIMATION_CONSTANTS,
    CARD_GAP: cardGap,
    SNAP_INTERVAL: itemWidth + cardGap,
  };
};

export type AnimatedCardWrapperProps = {
  index: number;
  scrollX: SharedValue<number>;
  children: React.ReactNode;
  isScrollActive: SharedValue<number>;
  shouldAnimate: boolean; // Disable animation for 2 or fewer cards
  snapInterval: number; // SNAP_INTERVAL from getCarouselConstants
  activeScale?: number; // Optional override for ACTIVE_SCALE
  inactiveScale?: number; // Optional override for INACTIVE_SCALE
  animationDuration?: number; // Optional override for animation duration
};

/**
 * Animated wrapper for carousel cards with scale animation
 *
 * Automatically scales cards up when centered (active) and down when not (inactive).
 * Animation is disabled when shouldAnimate is false (e.g., for 2 or fewer cards).
 */
export const AnimatedCardWrapper = React.memo(function AnimatedCardWrapper({
  index,
  scrollX,
  children,
  isScrollActive,
  shouldAnimate,
  snapInterval,
  activeScale = CAROUSEL_ANIMATION_CONSTANTS.ACTIVE_SCALE,
  inactiveScale = CAROUSEL_ANIMATION_CONSTANTS.INACTIVE_SCALE,
  animationDuration = CAROUSEL_ANIMATION_CONSTANTS.SCALE_ANIMATION_DURATION,
}: AnimatedCardWrapperProps) {
  const animatedStyle = useAnimatedStyle(() => {
    // Keep all cards same size if animation is disabled (2 or fewer cards)
    if (!shouldAnimate) {
      return {
        transform: [{ scale: activeScale }],
      };
    }

    // When scroll is not active, all cards are same size
    if (isScrollActive.value === 0) {
      return {
        transform: [{ scale: withTiming(activeScale, { duration: animationDuration }) }],
      };
    }

    // When scroll is active, use position-based scaling
    const scale = interpolate(
      scrollX.value,
      [(index - 1) * snapInterval, index * snapInterval, (index + 1) * snapInterval],
      [inactiveScale, activeScale, inactiveScale],
      Extrapolation.CLAMP
    );

    return {
      transform: [{ scale }],
    };
  });

  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
});
