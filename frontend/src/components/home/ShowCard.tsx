import React from "react";
import { View, Text, StyleSheet, Image, Pressable } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { Show } from "../../types/types";
import { typography, createResponsiveTextStyle } from "theme/typography";
import { getResponsiveCardDimensions, scaleSize } from "../../utils/responsiveUtils";
import ReserveIcon from "@assets/homeScreen/ReserveButton.svg";

type Variant = "default" | "comingSoon" | "wide";

type Props = {
  show: Show;
  onPress?: () => void; // ignored for comingSoon
  variant?: Variant;
  onReservePress?: () => void;
};

// Legacy fixed sizes (kept for compatibility)
const LEGACY_SIZES = {
  default: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  comingSoon: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  wide: { W: 208, H: 253, IMAGE_H: 130, GAP: 10 },
} as const;

// New responsive card metrics - automatically scales with screen size
export const cardMetrics = (variant: Variant = "default") => getResponsiveCardDimensions(variant);

const ShowCard = React.memo(function ShowCard({
  show,
  onPress,
  variant = "default",
  onReservePress,
}: Props) {
  const { W, H, IMAGE_H } = cardMetrics(variant);

  return (
    <Pressable
      style={[styles.card, { width: W, height: H }]}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const handler = variant === "comingSoon" ? onReservePress : onPress;
        handler?.();
      }}
    >
      <View style={[styles.imageWrap, { height: IMAGE_H }]}>
        <Image
          source={{ uri: show.thumbnail }}
          style={styles.image}
          resizeMode="cover"
        />
        {/* Top-left genre tag*/}
        {show.genre.tag_image && (
          <View style={styles.genreTag}>
            <Image
              source={{ uri: show.genre.tag_image }}
              width={scaleSize(40)}
              height={scaleSize(40)}
              resizeMode="cover"
            />
          </View>
        )}
        {variant === "comingSoon" && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onReservePress?.();
            }}
            style={[styles.reservePillContainer]}
          >
            <LinearGradient
              colors={["#C2C2C2", "#8C8C8CE5"]}
              style={styles.reservePill}
            >
              <ReserveIcon width={scaleSize(14)} height={scaleSize(14)} />
              <Text
                style={[
                  createResponsiveTextStyle(12),
                  { marginLeft: scaleSize(6) }
                ]}
              >
                Reserve
              </Text>
            </LinearGradient>
          </Pressable>
        )}
      </View>

      <Text style={[typography.heading2, styles.title]} numberOfLines={2}>
        {show?.title}
      </Text>
      <Text 
        style={[
          createResponsiveTextStyle(14, {
            fontFamily: "Roboto_400Regular"
          }),
          styles.genre
        ]} 
        numberOfLines={1}
        allowFontScaling={true}
        maxFontSizeMultiplier={1.3}
      >
        {show?.genre?.name}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { marginRight: scaleSize(12) },
  imageWrap: { borderRadius: scaleSize(12), overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  title: { 
    marginTop: scaleSize(6),
    // Remove fixed fontSize - handled by responsive typography
  },
  genre: { 
    marginTop: scaleSize(3),
    // Removed debug background - genre text is now visible
    paddingVertical: scaleSize(4), // Increased padding for better visibility
    minHeight: scaleSize(22), // Increased minimum height for text visibility
  },

  reservePillContainer: {
    position: "absolute",
    bottom: scaleSize(8),
    left: "50%",
    transform: [{ translateX: -50 }], // Center the button properly
  },
  reservePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(4),
    borderRadius: scaleSize(12),
  },
  genreTag: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 10,
    overflow: "hidden",
  },
});

export default ShowCard;
