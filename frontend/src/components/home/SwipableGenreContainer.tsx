import React, { useRef, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import PagerView from 'react-native-pager-view';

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

  // Handle external genre changes (from tab clicks)
  useEffect(() => {
    pagerRef.current?.setPage(validActiveIndex);
  }, [validActiveIndex]);

  return (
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
      // iOS-specific optimization for nested horizontal scrolls
      overScrollMode="never"
      offscreenPageLimit={1}
    >
      {genres.map((genre, index) => (
        <View key={`page-${genre}-${index}`} style={styles.page}>
          {children(genre, index)}
        </View>
      ))}
    </PagerView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
});

export default SwipableGenreContainer;
