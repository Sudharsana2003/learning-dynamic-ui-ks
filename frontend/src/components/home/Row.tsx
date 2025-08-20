import React, { useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ListRenderItemInfo,
} from "react-native";
import ShowCard, { cardMetrics } from "./ShowCard";
import { Show } from "../../types/types";
import ComingSoonLock from "@assets/homeScreen/ComingSoonLock.svg";
import { typography } from "theme/typography";

type Variant = "default" | "comingSoon" | "wide";

type Props = {
  title: string;
  data: Show[];
  onPressCard: (show: Show) => void;
  variant?: Variant;
};

const Row = React.memo(function Row({
  title,
  data,
  onPressCard,
  variant = "default",
}: Props) {
  const metrics = cardMetrics(variant);

  const renderCard = useCallback(
    ({ item }: ListRenderItemInfo<Show>) => (
      <ShowCard
        show={item}
        onPress={() => onPressCard(item)}
        variant={variant}
      />
    ),
    [onPressCard, variant]
  );

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        {variant === "comingSoon" ? (
          <View style={styles.lockRow}>
            <ComingSoonLock width={14} height={14} />
            <Text style={[typography.heading2, styles.headerTitle]}>
              {title}
            </Text>
          </View>
        ) : (
          <Text style={[typography.heading2, styles.headerTitle]}>{title}</Text>
        )}
      </View>

      <FlatList
        data={data}
        horizontal
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCard}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hList}
        getItemLayout={(_, index) => ({
          length: metrics.W + metrics.GAP,
          offset: (metrics.W + metrics.GAP) * index,
          index,
        })}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  section: { marginTop: 8 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: { color: "#fff", fontSize: 20},
  lockRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom:15},
  hList: { paddingHorizontal: 12 },
});

export default Row;
