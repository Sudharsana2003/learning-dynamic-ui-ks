import React, { useCallback, useState } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  ListRenderItemInfo,
  ActivityIndicator,
} from "react-native";
import GlobalText from '../common/GlobalText';
import ShowCard, { cardMetrics } from "./ShowCard";
import EnhancedShowCard, { enhancedCardMetrics } from "./EnhancedShowCard";
import { Show, PaginationInfo } from "../../types/types";
import ComingSoonLock from "@assets/homeScreen/ComingSoonLock.svg";
import { typography } from "theme/typography";
import { scaleSize, getResponsiveSpacing, scaleFontSize, isCompactDevice } from "../../utils/responsiveUtils";

type Variant = "default" | "comingSoon" | "wide" | "enhanced";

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
};

const Row = React.memo(function Row({
  title,
  data,
  onPressCard,
  variant = "default",
  reservedIds,
  onReservePress,
  pagination,
  onLoadMore,
  isLoading = false,
}: Props) {
  const metrics = variant === "enhanced" ? enhancedCardMetrics() : cardMetrics(variant as "default" | "comingSoon" | "wide");
  
  // Smart height calculation - minimal space for small text, adequate for large text
  const getRowHeight = () => {
    const currentFontSize = scaleFontSize(14); // Current genre font size
    const baseFontSize = 14; // Base genre font size
    
    // Only add buffer if text is actually scaled up
    const textBuffer = Math.max(0, (currentFontSize - baseFontSize) * 2);
    const minimalBuffer = scaleSize(5); // Very small base buffer
    
    return metrics.H + minimalBuffer + textBuffer;
  };

  const renderCard = useCallback(
    ({ item }: ListRenderItemInfo<Show>) => {
      // Use EnhancedShowCard for "enhanced" variant, regular ShowCard otherwise
      if (variant === "enhanced") {
        return (
          <EnhancedShowCard
            show={item}
            variant={variant}
            onPress={() => onPressCard(item)}
            onReservePress={onReservePress ? () => onReservePress(item) : undefined}
          />
        );
      }
      
      return (
        <ShowCard
          show={item}
          variant={variant}
          onPress={() => onPressCard(item)}
          onReservePress={onReservePress ? () => onReservePress(item) : undefined}
        />
      );
    },
    [onPressCard, onReservePress, reservedIds, variant]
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
        {variant === "comingSoon" ? (
          <View style={styles.lockRow}>
            <ComingSoonLock width={14} height={14} />
            <GlobalText style={typography.heading2}>{title}</GlobalText>
          </View>
        ) : (
          <GlobalText style={typography.heading2}>{title}</GlobalText>
        )}
      </View>

      <FlatList
        data={data}
        horizontal
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCard}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hList}
        style={{ minHeight: getRowHeight() }} // Dynamic height based on screen size and text scaling
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListFooterComponent={renderFooter}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  section: { marginTop: scaleSize(2) },
  header: {
    paddingHorizontal: getResponsiveSpacing(16),
    paddingVertical: getResponsiveSpacing(4), // Small vertical padding for better section title spacing
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  lockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(5),
    marginBottom: scaleSize(8), // Reduced from 15 to 8
  },
  hList: { 
    paddingHorizontal: getResponsiveSpacing(12),
    // Remove any height constraints that might clip the cards
  },
  footerLoader: {
    paddingHorizontal: getResponsiveSpacing(12),
    paddingVertical: scaleSize(8),
    alignItems: "center",
    justifyContent: "center",
  }
});

export default Row;
