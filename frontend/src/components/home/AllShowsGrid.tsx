import React, { useCallback } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from '../../theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Show } from '../../types/types';
import { scaleSize } from '../../utils/responsiveUtils';
import ShowCard from './ShowCard';

type Props = {
  title: string;
  data: Show[];
  onPressCard: (show: Show) => void;
  onReservePress?: (show: Show) => void;
};

const AllShowsGrid: React.FC<Props> = ({ title, data, onPressCard, onReservePress }) => {
  const { colors } = useTheme();

  const renderItem = useCallback(
    ({ item, index }: { item: Show; index: number }) => {
      const isLastOdd = data.length % 2 !== 0 && index === data.length - 1;
      return (
        <View style={[styles.gridItem, isLastOdd && styles.gridItemLeft]}>
          <ShowCard
            show={item}
            variant="default"
            onPress={() => onPressCard(item)}
            onReservePress={onReservePress ? () => onReservePress(item) : undefined}
            containerStyle={styles.cardContainer}
          />
        </View>
      );
    },
    [onPressCard, onReservePress, data.length]
  );

  if (!data || data.length === 0) return null;

  return (
    <View style={styles.container}>
      <GlobalText style={[typography.heading2, { color: colors.text.primary }, styles.header]}>
        {title}
      </GlobalText>
      <FlatList
        data={data}
        numColumns={2}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        scrollEnabled={false}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.grid}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {},
  header: {
    paddingHorizontal: scaleSize(12),
    paddingTop: scaleSize(12),
    paddingBottom: scaleSize(24),
  },
  grid: {
    paddingHorizontal: scaleSize(12),
    paddingBottom: scaleSize(8),
  },
  row: {
    marginBottom: scaleSize(1),
  },
  gridItem: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: scaleSize(4),
  },
  cardContainer: {
    marginRight: 0,
  },
  gridItemLeft: {
    maxWidth: '50%',
  },
});

export default AllShowsGrid;
