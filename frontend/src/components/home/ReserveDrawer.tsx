import React from "react";
import { View, Image, StyleSheet } from "react-native";
import GlobalText from '../common/GlobalText';
import Modal from "react-native-modal";
import StyledSolidButton from "../StyledSolidButton";
import { typography } from "../../theme/typography";
import LockIcon from "@assets/homeScreen/ComingSoonLock.svg";
import TeamIcon from "@assets/homeScreen/Team.svg";
import { useTranslation } from "react-i18next";

interface ReserveDrawerProps {
  visible: boolean;
  onClose: () => void;
  onReserve: () => void;
  onWatchTrailer: () => void;
  show: {
    title: string;
    genre: string;
    posterUrl: string;
    description: string;
    episodesCount: number;
    reservedCount: number;
  };
}

const ReserveDrawer: React.FC<ReserveDrawerProps> = ({
  visible,
  onClose,
  onReserve,
  onWatchTrailer,
  show,
}) => {
  const { t } = useTranslation();
  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      onSwipeComplete={onClose}
      swipeDirection={["down"]}
      backdropOpacity={0.5}
      animationInTiming={500}
      animationOutTiming={500}
      style={{ justifyContent: "flex-end", margin: 0 }}
      accessibilityLabel={t("reserve_drawer.accessibility_label")}
    >
      <View style={styles.drawer}>
        {/* Drag indicator */}
        <View style={styles.dragIndicator} />
        <View style={{ flexDirection: "row" }}>
          <Image
            source={{ uri: show.posterUrl }}
            style={styles.poster}
            resizeMode="cover"
          />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <GlobalText style={typography.heading2}>{show.title}</GlobalText>
            <GlobalText style={[typography.smallText, { marginTop: 2 }]}> 
              {show.genre}
            </GlobalText>
            <View style={styles.episodesBadge}>
              <GlobalText style={[typography.smallText, { color: "#999" }]}> 
                {t("reserve_drawer.episodes", { count: show.episodesCount })}
              </GlobalText>
            </View>
          </View>
        </View>
        <View style={styles.row}>
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
            <LockIcon height={16} width={16} />
            <GlobalText style={typography.bodyText}>
              {t("reserve_drawer.coming_soon")}
            </GlobalText>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <TeamIcon height={20} width={20} />
            <GlobalText style={typography.bodyText}>
              {t("reserve_drawer.reserved", { count: show.reservedCount })}
            </GlobalText>
          </View>
        </View>
        <View style={styles.buttonRow}>
          <StyledSolidButton
            title={t("reserve_drawer.watch_trailer_button")}
            onPress={onWatchTrailer}
            style={{
              flex: 1,
              marginRight: 8,
              backgroundColor: "#6f6a6aff",
              width: "50%",
            }}
          />
          <StyledSolidButton
            title={t("reserve_drawer.reserve_button")}
            onPress={onReserve}
            style={{ flex: 1, width: "50%" }}
          />
        </View>
  <GlobalText style={[typography.smallText, { marginTop: 16 }]}> 
          {show.description}
  </GlobalText>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  drawer: {
    backgroundColor: "#181818",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    minHeight: 340,
    width: "100%",
  },
  dragIndicator: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#444",
    marginBottom: 10,
  },
  poster: {
    width: 80,
    height: 110,
    borderRadius: 8,
    backgroundColor: "#333",
  },
  episodesBadge: {
    marginTop: 8,
    backgroundColor: "#222",
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 18,
  },
  buttonRow: {
    flexDirection: "row",
    marginTop: 18,
  },
});

export default ReserveDrawer;
