import React, { useRef, useState, useCallback, useEffect } from 'react';
import {
  View,
  PanResponder,
  Animated,
  Dimensions,
  StyleSheet,
  PanResponderInstance,
} from 'react-native';

const { width: screenWidth } = Dimensions.get('window');

interface SwipableGenreContainerProps {
  genres: string[];
  activeGenreIndex: number;
  onGenreChange: (genreIndex: number) => void;
  children: (genre: string, index: number) => React.ReactNode;
}

const SwipableGenreContainer: React.FC<SwipableGenreContainerProps> = ({
  genres,
  activeGenreIndex,
  onGenreChange,
  children,
}) => {
  // Ensure we start with a valid index
  const validActiveIndex = Math.max(0, Math.min(activeGenreIndex, genres.length - 1));
  const translateX = useRef(new Animated.Value(-validActiveIndex * screenWidth)).current;
  const [currentIndex, setCurrentIndex] = useState(validActiveIndex);
  const [isAnimating, setIsAnimating] = useState(false);

  const animateToIndex = useCallback(
    (index: number, velocity: number = 0) => {
      const targetValue = -index * screenWidth;
      setIsAnimating(true);

      // Use spring animation with reduced bounce for smoother feel
      Animated.spring(translateX, {
        toValue: targetValue,
        velocity: velocity * 500, // Reduced velocity multiplier
        tension: 80, // Reduced tension for less bounce
        friction: 12, // Increased friction for more damping
        useNativeDriver: true,
      }).start(() => {
        setIsAnimating(false);
      });
    },
    [translateX]
  );

  // Handle external genre changes (from tab clicks)
  useEffect(() => {
    const validIndex = Math.max(0, Math.min(activeGenreIndex, genres.length - 1));
    if (validIndex !== currentIndex) {
      setCurrentIndex(validIndex);
      animateToIndex(validIndex);
    }
  }, [activeGenreIndex, currentIndex, animateToIndex, genres.length]);

  const handleSwipe = useCallback(
    (direction: 'left' | 'right', velocity: number = 0) => {
      if (isAnimating) return;

      const newIndex =
        direction === 'left'
          ? Math.min(currentIndex + 1, genres.length - 1)
          : Math.max(currentIndex - 1, 0);

      if (newIndex !== currentIndex) {
        setCurrentIndex(newIndex);
        animateToIndex(newIndex, velocity);
        // Call onGenreChange after a short delay to ensure state is updated
        setTimeout(() => {
          onGenreChange(newIndex);
        }, 50);
      }
    },
    [currentIndex, genres.length, isAnimating, animateToIndex, onGenreChange]
  );

  const panResponder: PanResponderInstance = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gestureState) => {
      // Only capture if CLEARLY horizontal (much stricter ratio)
      const isHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 2.5;
      const hasMinDistance = Math.abs(gestureState.dx) > 20;
      const notVertical = Math.abs(gestureState.dy) < 10; // Must not be vertical
      return isHorizontal && hasMinDistance && notVertical;
    },
    onPanResponderGrant: () => {
      translateX.stopAnimation();
    },
    onPanResponderMove: (_, gestureState) => {
      if (isAnimating) return;

      let dx = gestureState.dx;
      const basePosition = -currentIndex * screenWidth;

      // Add gentle resistance at boundaries for better UX
      const maxLeft = -(genres.length - 1) * screenWidth;
      const maxRight = 0;
      const targetPosition = basePosition + dx;

      if (targetPosition > maxRight) {
        // Gentle resistance when trying to go past first page
        dx = dx * 0.6; // Increased from 0.4 for less resistance
      } else if (targetPosition < maxLeft) {
        // Gentle resistance when trying to go past last page
        dx = dx * 0.6; // Increased from 0.4 for less resistance
      }

      const newValue = basePosition + dx;
      translateX.setValue(newValue);
    },
    onPanResponderRelease: (_, gestureState) => {
      const threshold = screenWidth * 0.25; // 25% of screen width
      const velocity = gestureState.vx;
      const distance = gestureState.dx;

      // Determine if we should change pages based on distance or velocity
      const shouldChangePage = Math.abs(distance) > threshold || Math.abs(velocity) > 0.6;

      if (shouldChangePage) {
        if ((distance > 0 || velocity > 0.6) && currentIndex > 0) {
          // Swipe right (go to previous genre)
          handleSwipe('right', velocity);
        } else if ((distance < 0 || velocity < -0.6) && currentIndex < genres.length - 1) {
          // Swipe left (go to next genre)
          handleSwipe('left', velocity);
        } else {
          // At boundary, snap back with bounce effect
          animateToIndex(currentIndex, velocity);
        }
      } else {
        // Gesture too small, snap back
        animateToIndex(currentIndex, velocity);
      }
    },
  });

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <Animated.View
        style={[
          styles.scrollContainer,
          {
            transform: [{ translateX }],
            width: genres.length * screenWidth,
          },
        ]}
      >
        {genres.map((genre, index) => (
          <View key={genre} style={styles.page}>
            {children(genre, index)}
          </View>
        ))}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  scrollContainer: {
    flexDirection: 'row',
    height: '100%',
  },
  page: {
    width: screenWidth,
    flex: 1,
  },
});

export default SwipableGenreContainer;
