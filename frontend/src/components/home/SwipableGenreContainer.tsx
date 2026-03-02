import React, { useRef, useEffect } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useElasticSwipe } from '@/hooks/useElasticSwipe';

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
  const pagerRef = useRef<PagerView>(null);
  const validActiveIndex = Math.max(0, Math.min(activeGenreIndex, genres.length - 1));

  // Use elastic swipe hook for boundary feedback
  const { elasticTranslateX, handlePageScroll } = useElasticSwipe({
    totalItems: genres.length,
    pullDistance: 25, // Increased for more visible stretch
    pullDuration: 180, // Slower pull for smoother visual effect
    springFriction: 9, // Smoother, less abrupt bounce back
    springTension: 70, // Gentle spring tension for fluid motion
    hapticIntensity: 'Light',
    // Haptic enabled on both first and last boundaries for genre switching
  });

  // Handle external genre changes (from tab clicks)
  useEffect(() => {
    pagerRef.current?.setPage(validActiveIndex);
  }, [validActiveIndex]);

  return (
    <Animated.View style={[styles.wrapper, { transform: [{ translateX: elasticTranslateX }] }]}>
      <PagerView
        ref={pagerRef}
        style={styles.container}
        initialPage={validActiveIndex}
        onPageSelected={(e) => {
          const newIndex = e.nativeEvent.position;
          if (newIndex !== activeGenreIndex) {
            onGenreChange(newIndex);
          }
        }}
        onPageScroll={handlePageScroll}
        overScrollMode="never"
        offscreenPageLimit={1}
      >
        {genres.map((genre, index) => (
          <View key={`page-${index}`} style={styles.page}>
            {children(genre, index)}
          </View>
        ))}
      </PagerView>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
});

export default SwipableGenreContainer;
