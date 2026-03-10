import { useRef, useCallback, useEffect, useMemo } from 'react';
import { Animated, Easing, PanResponder, GestureResponderHandlers } from 'react-native';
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
  /** Threshold for detecting boundary (default: 0.05) */
  boundaryThreshold?: number;
  /** Threshold for detecting last boundary offset (default: 0.95) */
  lastBoundaryThreshold?: number;
  /** Disable haptic feedback on first boundary (default: false) */
  disableFirstBoundaryHaptic?: boolean;
  /** Minimum drag distance in px before haptic fires in single-item mode (default: 15) */
  hapticDragThreshold?: number;
}

export interface ElasticSwipeResult {
  /** Animated value for translateX transform */
  elasticTranslateX: Animated.Value;
  /** Handler for PagerView scroll events - pass to onPageScroll */
  handlePageScroll: (e: { nativeEvent: { position: number; offset: number } }) => void;
  /** Pan gesture handlers for single-item elastic feedback - spread onto wrapper View */
  panHandlers: GestureResponderHandlers;
}

const getHapticStyle = (intensity: 'Light' | 'Medium' | 'Heavy') => {
  switch (intensity) {
    case 'Heavy':
      return Haptics.ImpactFeedbackStyle.Heavy;
    case 'Medium':
      return Haptics.ImpactFeedbackStyle.Medium;
    case 'Light':
    default:
      return Haptics.ImpactFeedbackStyle.Light;
  }
};

/**
 * Custom hook for implementing elastic swiping behavior with haptic feedback.
 *
 * Provides smooth elastic stretch effect when users attempt to swipe beyond
 * the first or last item in a horizontal swipeable container (PagerView, carousel, etc.).
 *
 * For containers with 0 or 1 items, uses PanResponder-based rubber-band dragging
 * so the user still gets tactile elastic feedback in both directions.
 *
 * Features:
 * - Ultra-smooth easing curves (cubic easing)
 * - Spring physics for natural bounce-back
 * - Rubber-band drag resistance for single-item containers
 * - Configurable haptic feedback at boundaries
 * - Direction-aware pull (right on first, left on last)
 * - Prevents multiple haptic triggers
 *
 * @example
 * ```tsx
 * const { elasticTranslateX, handlePageScroll, panHandlers } = useElasticSwipe({
 *   totalItems: items.length,
 *   pullDistance: 25,
 *   hapticIntensity: 'Light',
 * });
 *
 * // Single item: use panHandlers on wrapper
 * if (items.length <= 1) {
 *   return (
 *     <Animated.View style={{ transform: [{ translateX: elasticTranslateX }] }} {...panHandlers}>
 *       {items[0] && <View>{items[0]}</View>}
 *     </Animated.View>
 *   );
 * }
 *
 * // Multiple items: use PagerView with onPageScroll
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
    boundaryThreshold = 0.05,
    lastBoundaryThreshold = 0.95,
    disableFirstBoundaryHaptic = false,
    hapticDragThreshold = 15,
  } = config;

  // Animated value for horizontal elastic stretch effect
  const elasticTranslateX = useRef(new Animated.Value(0)).current;

  // Track if haptic has already fired for the current boundary visit.
  const boundaryHapticTriggered = useRef({ start: false, end: false });

  // Timestamp of last elastic trigger per boundary — used as a lightweight cooldown
  // to avoid firing on every scroll frame while still allowing rapid re-triggers.
  const lastTriggerTime = useRef({ start: 0, end: 0 });

  // Track if component is still initializing to prevent elastic effect on mount
  const isInitialized = useRef(false);
  const initializationTimer = useRef<NodeJS.Timeout | null>(null);

  // Track haptic state for PanResponder gesture
  const hapticFiredForGesture = useRef(false);

  const hapticStyle = getHapticStyle(hapticIntensity);

  // Initialize after a short delay to avoid triggering on mount
  useEffect(() => {
    initializationTimer.current = setTimeout(() => {
      isInitialized.current = true;
    }, 500);

    return () => {
      if (initializationTimer.current) {
        clearTimeout(initializationTimer.current);
      }
    };
  }, []);

  // Trigger elastic animation in specified direction.
  const triggerElasticFeedback = useCallback(
    (direction: 'left' | 'right', withHaptic: boolean) => {
      const pullValue = direction === 'right' ? pullDistance : -pullDistance;

      // Stop any in-progress animation to prevent conflicts
      elasticTranslateX.stopAnimation();

      if (withHaptic) {
        Haptics.impactAsync(hapticStyle).catch(() => {});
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
      ]).start();
    },
    [elasticTranslateX, pullDistance, pullDuration, springFriction, springTension, hapticStyle]
  );

  // Handle PagerView scroll events to detect boundary attempts (multi-item only)
  const handlePageScroll = useCallback(
    (e: { nativeEvent: { position: number; offset: number } }) => {
      // Skip during initialization or when using PanResponder mode
      if (!isInitialized.current || totalItems <= 1) {
        return;
      }

      const { position, offset } = e.nativeEvent;
      const lastIndex = totalItems - 1;

      const now = Date.now();
      // Cooldown: pull duration + a small buffer for the spring to settle visually.
      // Short enough that rapid swipes feel instant, long enough to avoid per-frame spam.
      const cooldown = pullDuration + 120;

      // Detect when user tries to scroll before first item
      if (position === 0 && offset < boundaryThreshold) {
        if (now - lastTriggerTime.current.start > cooldown) {
          const withHaptic = disableFirstBoundaryHaptic
            ? false
            : !boundaryHapticTriggered.current.start;
          boundaryHapticTriggered.current.start = true;
          lastTriggerTime.current.start = now;
          triggerElasticFeedback('right', withHaptic);
        }
      }

      // Detect when user tries to scroll past last item
      if (position >= lastIndex - 1 && position <= lastIndex) {
        const isAtLastBoundary =
          (position === lastIndex && offset < boundaryThreshold) ||
          (position === lastIndex - 1 && offset > lastBoundaryThreshold);

        if (isAtLastBoundary && now - lastTriggerTime.current.end > cooldown) {
          const withHaptic = !boundaryHapticTriggered.current.end;
          boundaryHapticTriggered.current.end = true;
          lastTriggerTime.current.end = now;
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
    [
      totalItems,
      boundaryThreshold,
      lastBoundaryThreshold,
      pullDuration,
      triggerElasticFeedback,
      disableFirstBoundaryHaptic,
    ]
  );

  // PanResponder for single/zero item elastic feedback.
  // PagerView can't report overscroll when there's nowhere to scroll,
  // so we use direct gesture detection with rubber-band resistance instead.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => {
          // Only intercept gestures when PagerView can't handle them
          if (totalItems > 1) return false;
          // Require primarily horizontal movement to avoid blocking vertical scroll
          return (
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && Math.abs(gestureState.dx) > 5
          );
        },
        onPanResponderGrant: () => {
          hapticFiredForGesture.current = false;
          elasticTranslateX.stopAnimation();
        },
        onPanResponderMove: (_, gestureState) => {
          // Rubber-band formula: output approaches pullDistance asymptotically.
          // Gives natural iOS-like diminishing resistance as the user drags further.
          const dx = gestureState.dx;
          const dampened = (dx * pullDistance) / (Math.abs(dx) + pullDistance * 2);
          elasticTranslateX.setValue(dampened);

          // Fire haptic once when drag exceeds threshold
          if (!hapticFiredForGesture.current && Math.abs(dx) > hapticDragThreshold) {
            hapticFiredForGesture.current = true;
            Haptics.impactAsync(hapticStyle).catch(() => {});
          }
        },
        onPanResponderRelease: () => {
          // Spring back to resting position
          Animated.spring(elasticTranslateX, {
            toValue: 0,
            friction: springFriction,
            tension: springTension,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          // Also spring back if gesture is interrupted (e.g. by system gesture)
          Animated.spring(elasticTranslateX, {
            toValue: 0,
            friction: springFriction,
            tension: springTension,
            useNativeDriver: true,
          }).start();
        },
      }),
    [
      totalItems,
      pullDistance,
      springFriction,
      springTension,
      hapticStyle,
      hapticDragThreshold,
      elasticTranslateX,
    ]
  );

  return {
    elasticTranslateX,
    handlePageScroll,
    panHandlers: panResponder.panHandlers,
  };
};
