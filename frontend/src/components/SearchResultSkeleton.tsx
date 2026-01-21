import React, { useEffect, useRef, useMemo } from 'react';
import { View, StyleSheet, Animated, AccessibilityInfo } from 'react-native';
import { scaleSize } from '../utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';

interface SearchResultSkeletonProps {
  /** Number of skeleton items to show */
  count?: number;
}

const SearchResultSkeleton: React.FC<SearchResultSkeletonProps> = ({ count = 6 }) => {
  const { colors } = useTheme();
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let animation: Animated.CompositeAnimation;

    // Check for reduced motion preference (industry standard)
    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotionEnabled) => {
      if (reduceMotionEnabled) {
        // Static skeleton for users who prefer reduced motion
        return;
      }

      // Industry standard: continuous left-to-right shimmer effect
      animation = Animated.loop(
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1500, // Slightly slower for better UX
          useNativeDriver: true, // Better performance
        })
      );

      animation.start();
    });

    return () => {
      if (animation) {
        animation.stop();
      }
    };
  }, [shimmerAnim]);

  // Industry standard: translate shimmer effect (like YouTube, Netflix)
  const shimmerStyle = useMemo(
    () => ({
      transform: [
        {
          translateX: shimmerAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [-200, 200], // Left-to-right shimmer sweep
          }),
        },
      ],
    }),
    [shimmerAnim]
  );

  // Generate varied widths for more realistic skeleton (like major apps)
  const titleWidths = useMemo(
    () => Array.from({ length: count }, () => Math.random() * 30 + 60), // 60-90% width
    [count]
  );

  const subtitleWidths = useMemo(
    () => Array.from({ length: count }, () => Math.random() * 20 + 40), // 40-60% width
    [count]
  );

  return (
    <View style={styles.container}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[styles.skeletonCard, { backgroundColor: colors.background.card }]}
        >
          {/* Rank placeholder */}
          <View style={[styles.rankPlaceholder, { backgroundColor: colors.background.skeleton }]}>
            <Animated.View style={[styles.shimmerOverlay, shimmerStyle]} />
          </View>

          {/* Poster placeholder */}
          <View style={[styles.posterPlaceholder, { backgroundColor: colors.background.skeleton }]}>
            <Animated.View style={[styles.shimmerOverlay, shimmerStyle]} />
          </View>

          {/* Content placeholder */}
          <View style={styles.contentPlaceholder}>
            <View
              style={[
                styles.titlePlaceholder,
                { width: `${titleWidths[index]}%`, backgroundColor: colors.background.skeleton },
              ]}
            >
              <Animated.View style={[styles.shimmerOverlay, shimmerStyle]} />
            </View>
            <View
              style={[
                styles.subtitlePlaceholder,
                { width: `${subtitleWidths[index]}%`, backgroundColor: colors.background.skeleton },
              ]}
            >
              <Animated.View style={[styles.shimmerOverlay, shimmerStyle]} />
            </View>
          </View>

          {/* Views pill placeholder */}
          <View
            style={[styles.viewsPillPlaceholder, { backgroundColor: colors.background.skeleton }]}
          >
            <Animated.View style={[styles.shimmerOverlay, shimmerStyle]} />
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    paddingTop: scaleSize(8),
    paddingRight: scaleSize(16),
    paddingBottom: scaleSize(8),
    paddingLeft: scaleSize(16),
    marginBottom: scaleSize(24),
  },
  rankPlaceholder: {
    width: 30,
    height: 20,
    borderRadius: 4,
    marginRight: 10,
    overflow: 'hidden', // Important for shimmer effect
  },
  posterPlaceholder: {
    width: 49,
    height: 66,
    borderRadius: 6,
    marginRight: 10,
    overflow: 'hidden', // Important for shimmer effect
  },
  contentPlaceholder: {
    flex: 1,
    justifyContent: 'center',
  },
  titlePlaceholder: {
    height: 16,
    borderRadius: 4,
    marginBottom: 6,
    overflow: 'hidden', // Important for shimmer effect
  },
  subtitlePlaceholder: {
    height: 12,
    borderRadius: 4,
    overflow: 'hidden', // Important for shimmer effect
  },
  viewsPillPlaceholder: {
    width: 60,
    height: 20,
    borderRadius: 5,
    marginLeft: scaleSize(8),
    overflow: 'hidden', // Important for shimmer effect
  },
  // Industry standard shimmer overlay
  shimmerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    width: 200, // Width of the shimmer sweep
  },
});

export default SearchResultSkeleton;
