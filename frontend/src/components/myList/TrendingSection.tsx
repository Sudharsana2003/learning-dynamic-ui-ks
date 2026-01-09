import React from 'react';
import { View, StyleSheet, Dimensions } from 'react-native';
import GlobalText from '../common/GlobalText';
import ShowCard, { cardMetrics } from '../home/ShowCard';
import { Show } from '../../types/types';
import { cardTypography } from 'theme/typography';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import EnhancedShowCard from '../home/EnhancedShowCard';
import { useTheme } from '../../contexts/ThemeContext';

type TrendingShow = {
  id: number;
  title: string;
  thumbnail?: string | null;
  genre?: { name?: string } | null;
  is_coming_soon?: boolean;
};

type Props = {
  title: string;
  data: TrendingShow[];
  onPressCard: (show: TrendingShow) => void;
};

const TrendingSection = React.memo(function TrendingSection({ title, data, onPressCard }: Props) {
  const { colors } = useTheme();

  const convertToShow = (trendingShow: TrendingShow): Show => ({
    id: trendingShow.id,
    title: trendingShow.title,
    thumbnail: trendingShow.thumbnail || '',
    genre: {
      id: 0,
      name: trendingShow.genre?.name || '',
      is_active: true,
      display_order: 0,
    },
    is_coming_soon: trendingShow.is_coming_soon || false,
    description: '',
    episode_count: 0,
    reserved_count: 0,
    created_at: '',
    tags: '',
    episodes: [],
  });

  if (!data || data.length === 0) {
    return null;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <GlobalText style={[styles.title, { color: colors.text.primary }]}>{title}</GlobalText>
      <View style={styles.gridContainer}>
        {data.map((item) => {
          const convertedShow = convertToShow(item);
          return (
            <View key={item.id} style={styles.cardWrapper}>
              <ShowCard show={convertedShow} variant="small" onPress={() => onPressCard(item)} />
            </View>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: scaleSize(16),
    marginTop: scaleSize(8),
  },
  title: {
    ...cardTypography.showTitle,
    fontWeight: 'bold',
    fontSize: scaleFontSize(18),
    marginBottom: scaleSize(16),
    textAlign: 'left',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: scaleSize(12),
    justifyContent: 'flex-start',
    paddingBottom: scaleSize(8),
  },
  cardWrapper: {
    width: '31%',
    marginBottom: scaleSize(8),
  },
});

export default TrendingSection;
