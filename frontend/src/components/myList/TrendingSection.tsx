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
  const metrics = cardMetrics("default");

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

  if (!data || data.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <GlobalText style={styles.title}>{title}</GlobalText>
      <View style={styles.gridContainer}>
        {Array.from({ length: Math.min(3, Math.ceil(data.length / 3)) }).map(
          (_, rowIndex) => {
            const itemsPerRow = 3; // 3 cards per row as requested
            const startIndex = rowIndex * itemsPerRow;
            const endIndex = Math.min(startIndex + itemsPerRow, data.length);
            const rowData = data.slice(startIndex, endIndex);

            return (
              <View key={rowIndex} style={styles.row}>
                {rowData.map((show) => {
                  const convertedShow = convertToShow(show);
                  return (
                    <View key={show.id} style={styles.cardContainer}>
                      <View style={styles.scaledCard}>
                        <ShowCard
                          show={convertedShow}
                          variant="default"
                          onPress={() => onPressCard(show)}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          }
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#0F0F0F",
    paddingHorizontal: scaleSize(16),
    gap: scaleSize(24),
  },
  title: {
    ...cardTypography.showTitle,
    color: "white",
    fontWeight: "bold",
    fontSize: scaleFontSize(18),
  },
  gridContainer: {
    gap: scaleSize(24),
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
  cardContainer: {
    width: "30%", 
    height: scaleSize(260),
    alignItems: "center",
  },
  scaledCard: {
    transform: [{ scale: 0.85 }],
  }
});

export default TrendingSection;
