/**
 * Continue Watching List Component
 *
 * Displays a vertical list of partially watched episodes.
 * Optimized for detailed episode information and resume functionality.
 */

import React from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
} from "react-native";
import { useTranslation } from "react-i18next";
import { ContinueWatchingEpisode } from "../api/continueWatching";
import { cardTypography } from "../theme/typography";

interface ContinueWatchingListProps {
  episodes: ContinueWatchingEpisode[];
  onEpisodePress: (episodeId: number) => void;
  isLoading?: boolean;
}

export const ContinueWatchingList: React.FC<ContinueWatchingListProps> = ({
  episodes,
  onEpisodePress,
  isLoading = false,
}) => {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <View style={styles.container}>
        <Text style={styles.sectionTitle}>
          {t("home_screen.continue_watching")}
        </Text>
        <FlatList
          data={[1, 2, 3, 4]}
          renderItem={() => (
            <View style={[styles.episodeCard, styles.loadingCard]} />
          )}
          keyExtractor={(item) => item.toString()}
          showsVerticalScrollIndicator={false}
        />
      </View>
    );
  }

  if (!episodes.length) {
    return (
      <View style={styles.container}>
        <Text style={styles.sectionTitle}>
          {t("home_screen.continue_watching")}
        </Text>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>
            {t("my_list_screen.empty_state_title")}
          </Text>
          <Text style={styles.emptySubtext}>
            {t("my_list_screen.explore_more_button")}
          </Text>
        </View>
      </View>
    );
  }

  const renderEpisodeItem = ({ item }: { item: ContinueWatchingEpisode }) => (
    <TouchableOpacity
      style={styles.episodeCard}
      onPress={() => onEpisodePress(item.episode_id)}
      activeOpacity={0.8}
    >
      <View style={styles.thumbnailContainer}>
        <Image
          source={{
            uri:
              item.thumbnail_url ||
              "https://via.placeholder.com/120x90?text=No+Image",
          }}
          style={styles.thumbnail}
          resizeMode="cover"
        />
      </View>

      <View style={styles.episodeInfo}>
        <Text style={styles.showTitle} numberOfLines={1}>
          {item.show_title}
        </Text>
        <Text style={styles.episodeTitle} numberOfLines={2}>
          Episode {item.episode_number}: {item.episode_title}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>
        {t("home_screen.continue_watching")}
      </Text>
      <FlatList
        data={episodes}
        renderItem={renderEpisodeItem}
        keyExtractor={(item) => item.episode_id.toString()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContainer}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#1A1A1A",
  },
  sectionTitle: {
    ...cardTypography.sectionTitle,
    marginBottom: 16,
    marginHorizontal: 16,
    marginTop: 16,
  },
  listContainer: {
    paddingHorizontal: 16,
  },
  episodeCard: {
    flexDirection: "row",
    backgroundColor: "#2A2A2A",
    borderRadius: 8,
    marginBottom: 12,
    overflow: "hidden",
  },
  loadingCard: {
    height: 90,
    backgroundColor: "#2A2A2A",
    borderRadius: 8,
    marginBottom: 12,
  },
  thumbnailContainer: {
    position: "relative",
    width: 120,
    height: 90,
  },
  thumbnail: {
    width: "100%",
    height: "100%",
  },
  progressOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 8,
  },
  progressBarBackground: {
    height: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    borderRadius: 1,
  },
  progressBar: {
    height: "100%",
    backgroundColor: "#FF6B6B",
    borderRadius: 1,
  },
  episodeInfo: {
    flex: 1,
    padding: 12,
    justifyContent: "space-between",
  },
  showTitle: {
    ...cardTypography.episodeTitle,
    marginBottom: 2,
  },
  episodeTitle: {
    ...cardTypography.showTitle,
    marginBottom: 8,
  },
  progressInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  progressText: {
    fontSize: 12,
    color: "#FF6B6B",
    fontWeight: "500",
  },
  timeText: {
    fontSize: 12,
    color: "#CCCCCC",
  },
  lastWatched: {
    fontSize: 11,
    color: "#999999",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  emptyText: {
    ...cardTypography.emptyText,
    textAlign: "center",
    marginBottom: 8,
  },
  emptySubtext: {
    ...cardTypography.emptySubtext,
    textAlign: "center",
  },
});
