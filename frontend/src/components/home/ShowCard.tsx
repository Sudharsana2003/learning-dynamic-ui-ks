import React from "react";
import { View, Text, StyleSheet, Image, Pressable } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Show } from "../../types/types";
import { typography } from "theme/typography";
import ReserveIcon from "@assets/homeScreen/ReserveButton.svg";

type Variant = "default" | "comingSoon" | "wide";

type Props = {
  show: Show;
  onPress?: () => void; // ignored for comingSoon
  variant?: Variant;
  onReservePress?: () => void;
};

const SIZES = {
  default: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  comingSoon: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  wide: { W: 208, H: 253, IMAGE_H: 130, GAP: 10 },
} as const;

export const cardMetrics = (variant: Variant = "default") => SIZES[variant];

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
      onPress={variant === "comingSoon" ? onReservePress : onPress}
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
              width={40}
              height={40}
              resizeMode="cover"
            />
          </View>
        )}
        {variant === "comingSoon" && (
          <Pressable
            onPress={onReservePress}
            style={[styles.reservePillContainer]}
          >
            <LinearGradient
              colors={["#C2C2C2", "#8C8C8CE5"]}
              style={styles.reservePill}
            >
              <ReserveIcon width={14} height={14} />
              <Text
                style={[typography.smallText, { fontSize: 12, marginLeft: 6 }]}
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
      <Text style={[typography.bodyText, styles.genre]} numberOfLines={1}>
        {show?.genre?.name}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { marginRight: 12 },
  imageWrap: { borderRadius: 12, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  title: { marginTop: 6, fontSize: 20 },
  genre: { marginTop: 3 },

  reservePillContainer: {
    position: "absolute",
    bottom: 8,
    left: "50%",
    transform: [{ translateX: -50 }],
    marginLeft: 15,
  },
  reservePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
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
