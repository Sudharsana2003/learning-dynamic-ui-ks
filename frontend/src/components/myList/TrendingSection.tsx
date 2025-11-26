import React from "react";
import { View, StyleSheet } from "react-native";
import GlobalText from "../common/GlobalText";
import ShowCard, { cardMetrics } from "../home/ShowCard";
import { Show } from "../../types/types";
import { typography, cardTypography } from "theme/typography";
import { scaleSize, scaleFontSize } from "../../utils/responsiveUtils";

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

const TrendingSection = React.memo(function TrendingSection({
  title,
  data,
  onPressCard,
}: Props) {
  const convertToShow = (trendingShow: TrendingShow): Show => ({
    id: trendingShow.id,
    title: trendingShow.title,
    thumbnail: trendingShow.thumbnail || "",
    genre: {
      id: 0,
      name: trendingShow.genre?.name || "",
      is_active: true,
      display_order: 0,
    },
    is_coming_soon: trendingShow.is_coming_soon || false,
    description: "",
    episode_count: 0,
    reserved_count: 0,
    created_at: "",
    tags: "",
    episodes: [],
  });

  const renderGridItems = () => {
    const itemsPerRow = 3;
    const rows = Math.ceil(data.length / itemsPerRow);

    return Array.from({ length: rows }).map((_, rowIndex) => {
      const startIndex = rowIndex * itemsPerRow;
      const rowItems = data.slice(startIndex, startIndex + itemsPerRow);

      return (
        <View key={`row-${rowIndex}`} style={styles.row}>
          {rowItems.map((item) => {
            const convertedShow = convertToShow(item);
            return (
              <View key={item.id} style={styles.cardContainer}>
                <View style={styles.scaledCard}>
                  <ShowCard
                    show={convertedShow}
                    variant="default"
                    onPress={() => onPressCard(item)}
                  />
                </View>
              </View>
            );
          })}
          {/* Natural empty space - no filler views needed */}
        </View>
      );
    });
  };

  if (!data || data.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <GlobalText style={styles.title}>{title}</GlobalText>
      <View style={styles.gridContainer}>{renderGridItems()}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#0F0F0F",
    paddingHorizontal: scaleSize(16),
  },
  title: {
    ...cardTypography.showTitle,
    color: "white",
    fontWeight: "bold",
    fontSize: scaleFontSize(18),
    marginBottom: scaleSize(16),
  },
  gridContainer: {
    paddingBottom: scaleSize(8),
  },
  row: {
    flexDirection: "row",
    marginBottom: scaleSize(16),
    justifyContent: "flex-start",
  },
  cardContainer: {
    width: "33.33%",
    paddingRight: scaleSize(8),
  },
  scaledCard: {
    transform: [{ scale: 0.85 }],
  },
});

export default TrendingSection;
