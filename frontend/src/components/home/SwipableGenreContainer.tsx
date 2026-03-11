import React, { useRef, useEffect, useCallback } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import PagerView from 'react-native-pager-view';
import { useElasticSwipe } from '@/hooks/useElasticSwipe';

interface SwipableGenreContainerProps {
  genres: string[];
  activeGenreIndex: number;
  onGenreChange: (genreIndex: number) => void;
  /** Called on every scroll frame with fractional page position (e.g. 1.35 = 35% between page 1→2) */
  onScrollPosition?: (position: number) => void;
  children: (genre: string, index: number) => React.ReactNode;
}

const SwipableGenreContainer: React.FC<SwipableGenreContainerProps> = ({
  genres,
  activeGenreIndex,
  onGenreChange,
  onScrollPosition,
  children,
}) => {
  const pagerRef = useRef<PagerView>(null);
  const validActiveIndex = Math.max(0, Math.min(activeGenreIndex, genres.length - 1));

  // Use elastic swipe hook for boundary feedback
  const { elasticTranslateX, handlePageScroll, panHandlers } = useElasticSwipe({
    totalItems: genres.length,
    pullDistance: 25,
    pullDuration: 180,
    springFriction: 9,
    springTension: 70,
    hapticIntensity: 'Light',
  });

  // Handle external genre changes (from tab clicks)
  useEffect(() => {
    pagerRef.current?.setPage(validActiveIndex);
  }, [validActiveIndex]);

  // Combined scroll handler: elastic feedback + scroll position for tab indicator
  const handleScroll = useCallback(
    (e: { nativeEvent: { position: number; offset: number } }) => {
      handlePageScroll(e);
      onScrollPosition?.(e.nativeEvent.position + e.nativeEvent.offset);
    },
    [handlePageScroll, onScrollPosition]
  );

  // Single or no genre: PagerView can't detect overscroll, so use PanResponder
  if (genres.length <= 1) {
    return (
      <Animated.View
        style={[styles.wrapper, { transform: [{ translateX: elasticTranslateX }] }]}
        {...panHandlers}
      >
        {genres[0] && <View style={styles.page}>{children(genres[0], 0)}</View>}
      </Animated.View>
    );
  }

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
        onPageScroll={handleScroll}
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
