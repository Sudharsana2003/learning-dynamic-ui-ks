import { useRef, useCallback, useEffect } from 'react';
import { Animated, Easing } from 'react-native';
import * as Haptics from 'expo-haptics';

export interface ElasticSwipeConfig {
  /** Total number of items in the swipeable container */
  totalItems: number;
  /** Distance in pixels for the elastic pull effect (default: 10) */
  pullDistance?: number;
  /** Duration of the pull animation in ms (default: 200) */
  pullDuration?: number;
  /** Spring friction for bounce-back (default: 10) */
  springFriction?: number;
  /** Spring tension for bounce-back (default: 60) */
  springTension?: number;
  /** Haptic feedback intensity (default: 'Light') */
  hapticIntensity?: 'Light' | 'Medium' | 'Heavy';
  /** Threshold for detecting first boundary (default: 0.05) */
  firstBoundaryThreshold?: number;
  /** Threshold for detecting last boundary (default: 0.95) */
  lastBoundaryThreshold?: number;
  /** Disable haptic feedback on first boundary (default: false) */
  disableFirstBoundaryHaptic?: boolean;
}

export interface ElasticSwipeResult {
  /** Animated value for translateX transform */
  elasticTranslateX: Animated.Value;
  /** Handler for scroll events - pass to onPageScroll */
  handlePageScroll: (e: { nativeEvent: { position: number; offset: number } }) => void;
}

/**
 * Custom hook for implementing elastic swiping behavior with haptic feedback.
 *
 * Provides smooth elastic stretch effect when users attempt to swipe beyond
 * the first or last item in a horizontal swipeable container (PagerView, carousel, etc.).
 *
 * Features:
 * - Ultra-smooth easing curves (cubic easing)
 * - Spring physics for natural bounce-back
 * - Configurable haptic feedback at boundaries
 * - Direction-aware pull (right on first, left on last)
 * - Prevents multiple haptic triggers
 * - Option to disable haptic on first boundary for iOS-like smooth bounce
 *
 * @example
 * ```tsx
 * const { elasticTranslateX, handlePageScroll } = useElasticSwipe({
 *   totalItems: genres.length,
 *   pullDistance: 10,
 *   hapticIntensity: 'Light',
 *   disableFirstBoundaryHaptic: true, // iOS-like smooth bounce on first page
 * });
 *
 * return (
 *   <Animated.View style={{ transform: [{ translateX: elasticTranslateX }] }}>
 *     <PagerView onPageScroll={handlePageScroll}>
 *       {items.map((item) => <View>{item}</View>)}
 *     </PagerView>
 *   </Animated.View>
 * );
 * ```
 */
export const useElasticSwipe = (config: ElasticSwipeConfig): ElasticSwipeResult => {
  const {
    totalItems,
    pullDistance = 10,
    pullDuration = 200,
    springFriction = 10,
    springTension = 60,
    hapticIntensity = 'Light',
    firstBoundaryThreshold = 0.05,
    lastBoundaryThreshold = 0.95,
    disableFirstBoundaryHaptic = false,
  } = config;

  // Animated value for horizontal elastic stretch effect
  const elasticTranslateX = useRef(new Animated.Value(0)).current;

  // Track if haptic has already fired for the current boundary visit.
  // Resets when the user moves away from the boundary (position/offset conditions below).
  const boundaryHapticTriggered = useRef({ start: false, end: false });

  // Track if an animation is currently in progress for each boundary.
  // Resets when the animation completes, allowing re-trigger on next drag.
  const boundaryAnimationInProgress = useRef({ start: false, end: false });

  // Track if component is still initializing to prevent elastic effect on mount
  const isInitialized = useRef(false);
  const initializationTimer = useRef<NodeJS.Timeout | null>(null);

  // Initialize after a short delay to avoid triggering on mount
  useEffect(() => {
    initializationTimer.current = setTimeout(() => {
      isInitialized.current = true;
    }, 500); // Wait 500ms before enabling elastic effect

    return () => {
      if (initializationTimer.current) {
        clearTimeout(initializationTimer.current);
      }
    };
  }, []);

  // Get haptic intensity enum
  const getHapticStyle = () => {
    switch (hapticIntensity) {
      case 'Heavy':
        return Haptics.ImpactFeedbackStyle.Heavy;
      case 'Medium':
        return Haptics.ImpactFeedbackStyle.Medium;
      case 'Light':
      default:
        return Haptics.ImpactFeedbackStyle.Light;
    }
  };

  // Trigger elastic animation in specified direction.
  // withHaptic controls whether haptic fires — false on repeated drags at same boundary.
  const triggerElasticFeedback = useCallback(
    (direction: 'left' | 'right', withHaptic: boolean) => {
      const pullValue = direction === 'right' ? pullDistance : -pullDistance;

      if (withHaptic) {
        Haptics.impactAsync(getHapticStyle()).catch(() => {});
      }

      // Ultra-smooth elastic stretch animation
      Animated.sequence([
        Animated.timing(elasticTranslateX, {
          toValue: pullValue,
          duration: pullDuration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(elasticTranslateX, {
          toValue: 0,
          friction: springFriction,
          tension: springTension,
          useNativeDriver: true,
        }),
      ]).start((finished) => {
        // Reset in-progress flag so the next drag attempt can animate again.
        // Haptic flag is intentionally NOT reset here — it resets only when the
        // user moves away from the boundary (see position/offset checks below).
        if (finished) {
          if (direction === 'right') {
            boundaryAnimationInProgress.current.start = false;
          } else {
            boundaryAnimationInProgress.current.end = false;
          }
        }
      });
    },
    [elasticTranslateX, pullDistance, pullDuration, springFriction, springTension]
  );

  // Handle scroll events to detect boundary attempts
  const handlePageScroll = useCallback(
    (e: { nativeEvent: { position: number; offset: number } }) => {
      // Skip if still initializing to prevent triggering on mount/reload
      if (!isInitialized.current) {
        return;
      }

      const { position, offset } = e.nativeEvent;
      const lastIndex = totalItems - 1;

      // Detect when user tries to scroll before first item
      if (position === 0 && offset < firstBoundaryThreshold) {
        if (!boundaryAnimationInProgress.current.start) {
          // If disableFirstBoundaryHaptic is true, always pass false for haptic
          // This keeps the smooth bounce effect but removes haptic feedback
          const withHaptic = disableFirstBoundaryHaptic
            ? false
            : !boundaryHapticTriggered.current.start;
          boundaryHapticTriggered.current.start = true;
          boundaryAnimationInProgress.current.start = true;
          triggerElasticFeedback('right', withHaptic);
        }
      }

      // Detect when user tries to scroll past last item
      if (position >= lastIndex - 1 && position <= lastIndex) {
        const isAtLastBoundary =
          (position === lastIndex && offset < firstBoundaryThreshold) ||
          (position === lastIndex - 1 && offset > lastBoundaryThreshold);

        if (isAtLastBoundary && !boundaryAnimationInProgress.current.end) {
          const withHaptic = !boundaryHapticTriggered.current.end;
          boundaryHapticTriggered.current.end = true;
          boundaryAnimationInProgress.current.end = true;
          triggerElasticFeedback('left', withHaptic);
        }
      }

      // Reset haptic flags when user moves away from boundaries
      if (position > 0 || offset > 0.1) {
        boundaryHapticTriggered.current.start = false;
      }
      if (position < lastIndex - 1 || (position === lastIndex - 1 && offset < 0.85)) {
        boundaryHapticTriggered.current.end = false;
      }
    },
    [totalItems, firstBoundaryThreshold, lastBoundaryThreshold, triggerElasticFeedback]
  );

  return {
    elasticTranslateX,
    handlePageScroll,
  };
};
