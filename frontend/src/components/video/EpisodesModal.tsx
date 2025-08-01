import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
  FlatList,
  Image
} from "react-native";

import CoinIcon from "@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg";
import DurationIcon from "@assets/videoPlayer/episodeDrawerIcons/Duration-icon.svg";
import LockIcon from "@assets/videoPlayer/episodeDrawerIcons/Lock-icon.svg";

type Episode = {
  id: number;
  title: string;
  duration?: string;
  locked?: boolean;
  thumbnail: any;
  coinsRequired?: number;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  episodes: Episode[];
  onEpisodePress: (episode: Episode) => void;
  showTitle: string;
  category: string;
};

const EpisodesModal: React.FC<Props> = ({
  visible,
  onClose,
  episodes,
  onEpisodePress,
  showTitle,
  category
}) => (
  <Modal visible={visible} animationType="slide" transparent={true}>
    <TouchableWithoutFeedback onPress={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }} />
    </TouchableWithoutFeedback>

    <View
      style={{
        backgroundColor: "#111",
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 16,
        paddingBottom: 30,
        position: "absolute",
        bottom: 0,
        width: "100%"
      }}
    >
      {/* Drag indicator */}
      <View
        style={{
          alignSelf: "center",
          width: 40,
          height: 4,
          borderRadius: 2,
          backgroundColor: "#444",
          marginBottom: 10
        }}
      />

      {/* Title + Category + Episode count */}
      <Text style={{ color: "#fff", fontSize: 18, fontWeight: "bold" }}>
        {showTitle}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 15, marginTop: 4 }}>
        <Text style={{ color: "#bbb", fontSize: 14, marginRight: 10 }}>
          {category}
        </Text>
        <View
          style={{
            backgroundColor: "#333",
            borderRadius: 12,
            paddingHorizontal: 8,
            paddingVertical: 2
          }}
        >
          <Text style={{ color: "#fff", fontSize: 12 }}>
            All {episodes.length} episodes
          </Text>
        </View>
      </View>

      {/* Episode list */}
      <FlatList
        data={episodes}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 12
            }}
            onPress={() => onEpisodePress(item)}
            disabled={item.locked}
          >
            {/* Thumbnail */}
            <Image
              source={item.thumbnail}
              style={{
                width: 60,
                height: 60,
                borderRadius: 6,
                marginRight: 12
              }}
            />

            {/* Title & Info */}
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#fff", fontSize: 15, fontWeight: "500" }}>
                {item.title}
              </Text>

              {/* Duration or lock info */}
              {item.locked ? (
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
                  <CoinIcon width={12} height={12} style={{ marginRight: 4 }} />
                  <Text style={{ color: "#bbb", fontSize: 12 }}>
                    {item.coinsRequired} coins to unlock now
                  </Text>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
                  <DurationIcon width={14} height={14} style={{ marginRight: 4 }} />
                  <Text style={{ color: "#bbb", fontSize: 12 }}>{item.duration}</Text>
                </View>
              )}
            </View>

            {/* Lock icon */}
            {item.locked && <LockIcon width={18} height={18} />}
          </TouchableOpacity>
        )}
      />
    </View>
  </Modal>
);

export default EpisodesModal;
