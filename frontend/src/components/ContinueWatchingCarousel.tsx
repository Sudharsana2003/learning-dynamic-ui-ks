/**
 * Continue Watching Carousel Component
 *
 * Displays a horizontal scrolling carousel of series with resume progress.
 * Shows thumbnail, progress bar, and series title for quick resume access.
 */

import React from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  Dimensions,
} from "react-native";
import GlobalText from "./common/GlobalText";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { ContinueWatchingSeries } from "../api/continueWatching";
import { cardTypography } from "../theme/typography";

interface ContinueWatchingCarouselProps {
  series: ContinueWatchingSeries[];
  onSeriesPress: (seriesId: number, episodeId: number) => void;
  isLoading?: boolean;
}

const { width: screenWidth } = Dimensions.get("window");
const ITEM_WIDTH = screenWidth * 0.4;
const ITEM_HEIGHT = ITEM_WIDTH * 1.2;

export const ContinueWatchingCarousel: React.FC<
  ContinueWatchingCarouselProps
> = ({ series, onSeriesPress, isLoading = false }) => {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <View style={styles.container}>
        <GlobalText style={styles.sectionTitle}>
          {t("home_screen.continue_watching")}
        </GlobalText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContainer}
        >
          {[1, 2, 3].map((index) => (
            <View key={index} style={[styles.seriesCard, styles.loadingCard]} />
          ))}
        </ScrollView>
      </View>
    );
  }

  if (!series.length) return null;

  return (
    <View style={styles.container}>
      <GlobalText style={styles.sectionTitle}>
        {t("home_screen.continue_watching")}
      </GlobalText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContainer}
      >
        {series.map((item, index) => (
          <TouchableOpacity
            key={`continue-watching-${item.show_id}-${index}`}
            style={styles.seriesCard}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onSeriesPress(item.show_id, item.next_episode.episode_id);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.thumbnailContainer}>
              <Image
                source={{
                  uri:
                    item.show_thumbnail ||
                    "https://via.placeholder.com/300x400?text=No+Image",
                }}
                style={styles.thumbnail}
                resizeMode="cover"
              />

              {/* Gradient Overlay */}
              <LinearGradient
                colors={["transparent", "rgba(0,0,0,0.8)"]}
                style={styles.gradientOverlay}
              />

              {/* Episode Info */}
              <View style={styles.episodeOverlay}>
                <GlobalText style={styles.nextEpisodeText}>
                  Next: Episode {item.next_episode.episode_number}
                </GlobalText>
              </View>
            </View>

            <View style={styles.seriesInfo}>
              <GlobalText style={styles.seriesTitle} numberOfLines={2}>
                {item.show_title}
              </GlobalText>
              <GlobalText style={styles.episodeInfo} numberOfLines={1}>
                {item.next_episode.episode_title}
              </GlobalText>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 16,
  },
  sectionTitle: {
    ...cardTypography.sectionTitle,
    marginBottom: 12,
    marginHorizontal: 16,
  },
  scrollContainer: {
    paddingHorizontal: 12,
  },
  seriesCard: {
    width: ITEM_WIDTH,
    marginHorizontal: 4,
  },
  loadingCard: {
    height: ITEM_HEIGHT + 60,
    backgroundColor: "#2A2A2A",
    borderRadius: 8,
  },
  thumbnailContainer: {
    position: "relative",
    height: ITEM_HEIGHT,
    borderRadius: 8,
    overflow: "hidden",
  },
  thumbnail: {
    width: "100%",
    height: "100%",
  },
  gradientOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "50%",
  },
  episodeOverlay: {
    position: "absolute",
    bottom: 12,
    left: 12,
    right: 12,
  },
  nextEpisodeText: {
    ...cardTypography.overlayText,
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  seriesInfo: {
    marginTop: 8,
  },
  seriesTitle: {
    ...cardTypography.showTitle,
    marginBottom: 2,
  },
  episodeInfo: {
    ...cardTypography.episodeTitle,
  },
});
