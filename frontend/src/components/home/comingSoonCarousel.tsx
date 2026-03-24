import React, { useRef, useState } from 'react';
import {
  View,
  FlatList,
  Image,
  StyleSheet,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Dimensions,
  Pressable,
} from 'react-native';
import GlobalText from '../common/GlobalText';
import ComingSoonLock from '@assets/homeScreen/ComingSoonLock.svg';
import { typography, cardTypography } from '../../theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

const { width: screenWidth } = Dimensions.get('window');
const CARD_WIDTH = screenWidth - 24;
const CARD_HEIGHT = 191;
const MAX_INDICATORS = 4;

type Genre = {
  name: string;
  image_url?: string;
};

type ComingSoonShow = {
  id: number;
  title: string;
  thumbnail_url: string;
  genre: Genre;
};

type Props = {
  data: ComingSoonShow[];
  onReservePress?: (show: any) => void;
};

const ComingSoonCarousel: React.FC<Props> = ({ data, onReservePress }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef<FlatList>(null);

  // Track visible item for indicator using onMomentumScrollEnd
  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const index = Math.round(offsetX / screenWidth);
    setActiveIndex(Math.max(0, index));
  };

  // Only show up to MAX_INDICATORS pills
  const indicatorsCount = Math.min(data.length, MAX_INDICATORS);

  return (
    <View>
      <FlatList
        ref={flatListRef}
        data={data}
        horizontal
        keyExtractor={(item) => String(item.id)}
        showsHorizontalScrollIndicator={false}
        snapToInterval={screenWidth}
        decelerationRate="fast"
        pagingEnabled={true}
        contentContainerStyle={{ paddingLeft: 10 }}
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() =>
              onReservePress?.({
                id: item.id,
                title: item.title,
                thumbnail: item.thumbnail_url,
                genre: item.genre.name,
                episode_count: item.episode_count,
                reserved_count: item.reserved_count,
                description: item.description,
              })
            }
          >
            {/* Thumbnail from coming soon PNG/URL */}
            <Image source={{ uri: item.thumbnail_url }} style={styles.image} resizeMode="cover" />
            {/* Top-left genre tag (dynamic PNG/URL from backend) */}
            {item.genre.tag_image && (
              <View style={styles.genreTag}>
                <Image
                  source={{ uri: item.genre.tag_image }}
                  style={styles.genreImage}
                  resizeMode="cover"
                />
              </View>
            )}
            {/* Top-right Coming Soon badge (fixed) */}
            <View style={[styles.comingSoonBadge, { backgroundColor: colors.background.card }]}>
              <View style={styles.lockRow}>
                <ComingSoonLock width={16} height={16} color={colors.text.primary} />
                <GlobalText style={[typography.smallText, { color: colors.text.primary }]}>
                  {t('coming_soon_carousel.coming_soon')}
                </GlobalText>
              </View>
            </View>
            {/* Bottom gradient bar */}
            <View style={[styles.gradientBar, { backgroundColor: `${colors.background.card}90` }]}>
              {/* Bottom content over gradient */}
              <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
                {item.title}
              </GlobalText>
              <View style={[styles.genrePill, { backgroundColor: colors.status.error }]}>
                <GlobalText style={[typography.smallText, { color: colors.text.inverse }]}>
                  {item.genre.name}
                </GlobalText>
              </View>
            </View>
          </Pressable>
        )}
        onMomentumScrollEnd={onMomentumScrollEnd}
        scrollEventThrottle={16}
      />
      {/* Pills/Indicators */}
      <View style={styles.indicatorRow}>
        {Array.from({ length: indicatorsCount }).map((_, idx) => (
          <View
            key={idx}
            style={[
              styles.indicator,
              idx === Math.min(activeIndex, indicatorsCount - 1) && [
                styles.indicatorActive,
                { backgroundColor: colors.brand.primary },
              ],
            ]}
          />
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    marginRight: 24, // Right margin same as left padding for symmetry
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  genreTag: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10,
    overflow: 'hidden',
  },
  genreImage: {
    width: 90,
    height: 90,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  comingSoonBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    zIndex: 10,
  },
  gradientBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    width: '100%',
  },
  genrePill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
    gap: 6,
  },
  indicator: {
    width: 21,
    height: 5,
    borderRadius: 16,
    backgroundColor: '#D9D9D9',
  },
  indicatorActive: {
    width: 21,
    height: 5,
    borderRadius: 16,
  },
  nextEpisodeText: {
    ...cardTypography.showTitle,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  seriesTitle: {
    ...cardTypography.showTitle,
    fontSize: 16,
    fontWeight: '700' as const,
    marginBottom: 4,
  },
  genrePillText: {
    ...cardTypography.episodeTitle,
  },
});

export default ComingSoonCarousel;
