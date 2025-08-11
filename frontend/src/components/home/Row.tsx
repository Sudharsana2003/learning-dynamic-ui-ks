import React, { useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ListRenderItemInfo,
} from "react-native";
import ShowCard from "./ShowCard";
import { Show } from "../../types/types";

type Props = {
  title: string;
  data: Show[];
  onPressCard: (show: Show) => void;
  variant?: "default" | "comingSoon";
}

const Row = React.memo(function Row({
  title,
  data,
  onPressCard,
  variant = "default",
}: Props) {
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
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {/* {variant === 'comingSoon' && (
          <View style={styles.lockRow}>
            <Ionicons name="lock-closed" size={12} color="#9AA0A6" />
            <Text style={styles.lockText}>Coming Soon</Text>
          </View>
        )} */}
      </View>

      <FlatList
        data={data}
        horizontal
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCard}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hList}
        getItemLayout={(_, index) => ({
          length: CARD.W + CARD.GAP,
          offset: (CARD.W + CARD.GAP) * index,
          index,
        })}
      />
    </View>
  );
});

const CARD = { W: 150, H: 210, R: 12, GAP: 12 };

const styles = StyleSheet.create({
  section: { marginTop: 8 },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  hList: { paddingHorizontal: 12 },
});

export default Row;
