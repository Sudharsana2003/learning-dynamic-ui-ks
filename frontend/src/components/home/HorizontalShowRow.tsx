import React, { useCallback, useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  FlatListProps,
  ListRenderItemInfo,
  ActivityIndicator,
} from 'react-native';
import Animated, { useSharedValue, useAnimatedScrollHandler } from 'react-native-reanimated';

const AnimatedFlatList = Animated.createAnimatedComponent(
  FlatList
) as unknown as React.ComponentType<FlatListProps<Show>>;
import GlobalText from '../common/GlobalText';
import { AnimatedCardWrapper } from '../common/AnimatedCardWrapper';
import ShowCard, { cardMetrics } from './ShowCard';
import EnhancedShowCard, { enhancedCardMetrics } from './EnhancedShowCard';
import { Show, PaginationInfo } from '../../types/types';
import ComingSoonLock from '@assets/homeScreen/ComingSoonLock.svg';
import { typography } from 'theme/typography';
import { scaleSize, getResponsiveSpacing, scaleFontSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

const CARD_GAP = scaleSize(12); // matches marginRight in ShowCard & EnhancedShowCard

type Variant = 'default' | 'comingSoon' | 'wide' | 'enhanced';

type Props = {
  title: string;
  data: Show[];
  onPressCard: (show: Show) => void;
  variant?: Variant;

  // Show reservation functionality
  reservedIds?: Set<number>;
  onReservePress?: (show: Show) => void;

  // Infinite scroll pagination support
  pagination?: PaginationInfo;
  onLoadMore?: () => void;
  isLoading?: boolean;

  // Visibility tracking for smooth reset
  isVisible?: boolean;
};

const HorizontalShowRow = React.memo(function HorizontalShowRow({
  title,
  data,
  onPressCard,
  variant = 'default',
  reservedIds,
  onReservePress,
  pagination,
  onLoadMore,
  isLoading = false,
  isVisible = true,
}: Props) {
  const { colors } = useTheme();
  const metrics =
    variant === 'enhanced'
      ? enhancedCardMetrics()
      : cardMetrics(variant as 'default' | 'comingSoon' | 'wide');

  const scrollX = useSharedValue(0);
  const isScrollActive = useSharedValue(0); // 0 = all cards same size, 1 = animation active
  const itemWidth = metrics.W + CARD_GAP;
  const shouldAnimate = data.length > 2; // Only animate if more than 2 cards

  // Reset cards to same size when row goes out of view (off-screen)
  useEffect(() => {
    if (!isVisible) {
      // Row is off-screen, reset cards smoothly
      isScrollActive.value = 0;
    }
  }, [isVisible]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
    onBeginDrag: () => {
      // Enable animation when user starts scrolling horizontally
      isScrollActive.value = 1;
    },
  });

  // Smart height calculation - minimal space for small text, adequate for large text
  const getRowHeight = () => {
    if (variant === 'wide') {
      const titleLineH = scaleFontSize(14) * 1.0;
      return scaleSize(130) + scaleSize(6 + 2 + 2) + titleLineH * 2 + titleLineH;
    }
    const currentFontSize = scaleFontSize(14); // Current genre font size
    const baseFontSize = 14; // Base genre font size

    // Only add buffer if text is actually scaled up
    const textBuffer = Math.max(0, (currentFontSize - baseFontSize) * 2);
    const minimalBuffer = scaleSize(5); // Very small base buffer

    return metrics.H + minimalBuffer + textBuffer;
  };

  const renderCard = useCallback(
    ({ item, index }: ListRenderItemInfo<Show>) => {
      // Use EnhancedShowCard for "enhanced" and "comingSoon" variants
      const card =
        variant === 'enhanced' || variant === 'comingSoon' ? (
          <EnhancedShowCard
            show={item}
            variant={variant}
            onPress={() => onPressCard(item)}
            onReservePress={onReservePress ? () => onReservePress(item) : undefined}
          />
        ) : (
          <ShowCard
            show={item}
            variant={variant}
            onPress={() => onPressCard(item)}
            onReservePress={onReservePress ? () => onReservePress(item) : undefined}
          />
        );

      return (
        <AnimatedCardWrapper
          index={index}
          scrollX={scrollX}
          snapInterval={itemWidth}
          isScrollActive={isScrollActive}
          shouldAnimate={shouldAnimate}
        >
          {card}
        </AnimatedCardWrapper>
      );
    },
    [
      onPressCard,
      onReservePress,
      reservedIds,
      variant,
      scrollX,
      itemWidth,
      isScrollActive,
      shouldAnimate,
    ]
  );

  const handleEndReached = useCallback(() => {
    if (pagination?.has_next_page && onLoadMore && !isLoading) {
      onLoadMore();
    }
  }, [pagination?.has_next_page, onLoadMore, isLoading]);

  const renderFooter = () => {
    if (!isLoading || !pagination?.has_next_page) return null;

    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color="#007AFF" />
      </View>
    );
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        {variant === 'comingSoon' ? (
          <View style={styles.lockRow}>
            <ComingSoonLock width={14} height={14} color={colors.text.primary} />
            <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
              {title}
            </GlobalText>
          </View>
        ) : (
          <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
            {title}
          </GlobalText>
        )}
      </View>

      <AnimatedFlatList
        data={data}
        horizontal
        keyExtractor={(item: Show) => String(item.id)}
        renderItem={renderCard}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hList}
        style={{ height: getRowHeight() }}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        snapToInterval={itemWidth}
        decelerationRate="fast"
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListFooterComponent={renderFooter}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  section: {
    marginBottom: scaleSize(8),
  },
  header: {
    paddingHorizontal: scaleSize(12),
    paddingTop: scaleSize(12),
    paddingBottom: scaleSize(24),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(5),
  },
  hList: {
    paddingHorizontal: getResponsiveSpacing(12),
    // Remove any height constraints that might clip the cards
  },
  footerLoader: {
    paddingHorizontal: getResponsiveSpacing(12),
    paddingVertical: scaleSize(8),
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default HorizontalShowRow;
