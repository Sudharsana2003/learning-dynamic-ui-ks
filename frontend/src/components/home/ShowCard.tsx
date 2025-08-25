import React from "react";
import { View, Text, StyleSheet, Image, Pressable } from "react-native";
import { Show } from "../../types/types";
import { typography } from "theme/typography";
import ReserveIcon from "@assets/homeScreen/ReserveButton.svg";

type Variant = "default" | "comingSoon" | "wide";

type Props = {
  show: Show;
  onPress?: () => void;              // ignored for comingSoon
  variant?: Variant;
  onReservePress?: () => void;
};

const SIZES = {
  default:     { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  comingSoon:  { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  wide:        { W: 208, H: 253, IMAGE_H: 130, GAP: 10 },
} as const;

export const cardMetrics = (variant: Variant = "default") => SIZES[variant];

const ShowCard = React.memo(function ShowCard({
  show,
  onPress,
  variant = "default",
  onReservePress,
}: Props) {
  const { W, H, IMAGE_H } = cardMetrics(variant);

  const CardContainer: React.ComponentType<any> =
    variant === "comingSoon" ? View : Pressable;

  return (
    <CardContainer
      style={[styles.card, { width: W, height: H }]}
      {...(variant !== "comingSoon" ? { onPress } : {})} // disable card tap for Coming Soon
    >
      <View style={[styles.imageWrap, { height: IMAGE_H }]}>
        <Image
          source={{ uri: show.thumbnail }}
          style={styles.image}
          resizeMode="cover"
        />

        {variant === "comingSoon" && (
          <Pressable
            onPress={onReservePress}
            style={[
              styles.reservePill
            ]}
          >
            <ReserveIcon width={14} height={14} />
            <Text style={styles.reserveText}>
              {"Reserve "}
            </Text>
          </Pressable>
        )}
      </View>

      <Text style={[typography.heading2, styles.title]} numberOfLines={2}>
        {show?.title}
      </Text>
      <Text style={[typography.smallText, styles.genre]} numberOfLines={1}>
        {show?.genre?.name}
      </Text>
    </CardContainer>
  );
});

const styles = StyleSheet.create({
  card: { marginRight: 12 },
  imageWrap: { borderRadius: 12, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  title: { color: "#fff", marginTop: 6, fontSize: 20 },
  genre: { color: "#fff", marginTop: 3, fontSize: 16 },

  // centered-ish translucent pill
  reservePill: {
    position: "absolute",
    bottom: 8,
    left: "50%",
    transform: [{ translateX: -50 }],
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.25)",
    marginLeft: 15,
  },
  reserveText: { color: "#fff", fontSize: 12, marginLeft: 6 },
});

export default ShowCard;
