import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
} from "react-native";

import { Show } from "../../types/types";

type Props = {
  show: Show;
  onPress: () => void;
  variant: "default" | "comingSoon";
}

const CARD = { W: 150, H: 210, R: 12, GAP: 12 };

const ShowCard = React.memo(function ShowCard({
  show,
  onPress,
  variant,
}: Props) {
  const poster =
    (show as any).poster || (show as any).thumbnail || (show as any).image;

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardImageWrap}>
        {/* {poster ? ( */}
        <Image
          source={{ uri: poster }}
          style={styles.cardImage}
          resizeMode="cover"
        />
        {/* ) : (
          <View style={[styles.cardImage, styles.cardPlaceholder]}>
            <Ionicons name="image" size={22} color="#888" />
          </View>
        )} */}

        {/* Top-left badges */}
        <View style={styles.badgeRow}>
          {(show as any).is_new ? <Badge text="New" /> : null}
          {variant === "comingSoon" ? <Badge text="Reserve" subtle /> : null}
        </View>
      </View>

      <Text style={styles.cardTitle} numberOfLines={2}>
        {show.title}
      </Text>
      <Text style={styles.cardMeta} numberOfLines={1}>
        {(show as any).genre || ((show as any).genres || [])[0] || ""}
      </Text>
    </Pressable>
  );
});

const Badge = ({
  text,
  subtle = false,
}: {
  text: string;
  subtle?: boolean;
}) => (
  <View style={[styles.badge, subtle && styles.badgeSubtle]}>
    <Text style={[styles.badgeText, subtle && styles.badgeTextSubtle]}>
      {text}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  card: { width: 135, marginRight: 12, height: 191 },
  cardImageWrap: { borderRadius: 12, overflow: "hidden" },
  cardImage: { width: "100%", height: "100%" },
  cardPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#202124",
  },
  badgeRow: {
    position: "absolute",
    top: 8,
    left: 8,
    flexDirection: "row",
    gap: 6,
  },
  badge: {
    backgroundColor: "#ff453a",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  badgeSubtle: { backgroundColor: "#e0e0e0" },
  badgeTextSubtle: { color: "#000" },

  cardTitle: { color: "#fff", marginTop: 8, fontSize: 14, fontWeight: "700" },
  cardMeta: { color: "#9AA0A6", fontSize: 12 },
});

export default ShowCard;
