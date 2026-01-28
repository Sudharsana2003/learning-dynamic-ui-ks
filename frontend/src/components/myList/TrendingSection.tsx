import React from 'react';
import { View, StyleSheet } from 'react-native';
import GlobalText from '../common/GlobalText';
import ShowCard from '../home/ShowCard';
import { Show } from '../../types/types';
import { TrendingShow } from '../../types/myList';
import { typography } from '../../theme/typography';
import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';
import ComingSoonLock from '@assets/homeScreen/ComingSoonLock.svg';

type Props = {
  title: string;
  data: TrendingShow[];
  onPressCard: (show: TrendingShow) => void;
  showLockIcon?: boolean;
};

const TrendingSection = React.memo(function TrendingSection({
  title,
  data,
  onPressCard,
  showLockIcon = false,
}: Props) {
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
      <View style={styles.titleContainer}>
        {showLockIcon && (
          <ComingSoonLock
            width={scaleSize(16)}
            height={scaleSize(16)}
            color={colors.text.primary}
          />
        )}
        <GlobalText style={[styles.title, { color: colors.text.primary }]}>{title}</GlobalText>
      </View>
      <View style={styles.gridContainer}>
        {data.map((item) => {
          const convertedShow = convertToShow(item);
          const handlePress = () => onPressCard(item);
          return (
            <View key={item.id} style={styles.cardWrapper}>
              <ShowCard
                show={convertedShow}
                variant="small"
                onPress={handlePress}
                onReservePress={handlePress}
                showReserveButton={item.is_coming_soon}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: scaleSize(8),
    paddingHorizontal: scaleSize(16),
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(8),
    marginBottom: scaleSize(16),
  },
  title: {
    ...typography.bodyText,
    fontSize: scaleFontSize(18),
    fontWeight: '600',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    columnGap: 8,
    rowGap: 8,
  },
  cardWrapper: {
    width: '31.5%',
    marginRight: 0,
  },
});

export default TrendingSection;
