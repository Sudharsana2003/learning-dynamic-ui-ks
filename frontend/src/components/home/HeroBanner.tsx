import React, { useRef } from 'react';
import { View, FlatList, Image, StyleSheet, Animated, Dimensions, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import GlobalText from '../common/GlobalText';
import { typography } from '../../theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Show } from '../../types/types';
import { scaleSize } from '../../utils/responsiveUtils';

const { width: screenWidth } = Dimensions.get('window');
const HERO_HEIGHT = screenWidth * 0.58;
const MAX_ITEMS = 5;

type Props = {
  data: Show[];
  onPress: (show: Show) => void;
};

const HeroBanner: React.FC<Props> = ({ data, onPress }) => {
  const { colors } = useTheme();
  const flatListRef = useRef<FlatList>(null);
  const scrollX = useRef(new Animated.Value(0)).current;

  const items = data.slice(0, MAX_ITEMS);

  if (items.length === 0) return null;

  return (
    <View>
      <Animated.FlatList
        ref={flatListRef}
        data={items}
        horizontal
        keyExtractor={(item: Show) => String(item.id)}
        showsHorizontalScrollIndicator={false}
        snapToInterval={screenWidth}
        decelerationRate="fast"
        pagingEnabled
        renderItem={({ item }: { item: Show }) => (
          <Pressable
            style={[styles.card, { width: screenWidth }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onPress(item);
            }}
          >
            <Image source={{ uri: item.thumbnail }} style={styles.image} resizeMode="cover" />
            <LinearGradient colors={['transparent', 'rgba(0,0,0,0.9)']} style={styles.gradient}>
              {item.genre?.name && (
                <View style={[styles.genrePill, { backgroundColor: colors.brand.primary }]}>
                  <GlobalText style={[typography.smallText, styles.genreText]}>
                    {item.genre.name}
                  </GlobalText>
                </View>
              )}
              <GlobalText style={[typography.heading1, styles.title]} numberOfLines={2}>
                {item.title}
              </GlobalText>
            </LinearGradient>
          </Pressable>
        )}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false,
        })}
        scrollEventThrottle={16}
      />
      {items.length > 1 && (
        <View style={styles.indicatorRow}>
          {items.map((_, i) => {
            const inputRange = [(i - 1) * screenWidth, i * screenWidth, (i + 1) * screenWidth];
            const width = scrollX.interpolate({
              inputRange,
              outputRange: [21, 42, 21],
              extrapolate: 'clamp',
            });
            const backgroundColor = scrollX.interpolate({
              inputRange,
              outputRange: ['#D9D9D9', colors.brand.primary, '#D9D9D9'],
              extrapolate: 'clamp',
            });
            return <Animated.View key={i} style={[styles.indicator, { width, backgroundColor }]} />;
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    height: HERO_HEIGHT,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  gradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: scaleSize(16),
    paddingBottom: scaleSize(16),
    paddingTop: scaleSize(60),
    justifyContent: 'flex-end',
  },
  genrePill: {
    borderRadius: 6,
    paddingHorizontal: scaleSize(8),
    paddingVertical: scaleSize(3),
    alignSelf: 'flex-start',
    marginBottom: scaleSize(8),
  },
  genreText: {
    color: '#fff',
  },
  title: {
    color: '#fff',
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: scaleSize(12),
    marginBottom: scaleSize(16),
    gap: scaleSize(6),
  },
  indicator: {
    height: 5,
    borderRadius: 16,
    backgroundColor: '#D9D9D9',
  },
});

export default HeroBanner;
