import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Pressable,
  Alert,
  Image,
} from "react-native";
import { typography } from "../theme/typography";
import RemoveIcon from "@assets/MyList/dustBin.svg";
import MenuIcon from "@assets/MyList/MultiselectIcon.svg";
import CircleTickIcon from "@assets/MyList/CircleTickIcon.svg";
import UnTickIcon from "@assets/MyList/CircleUncheckIcon.svg";
import { LinearGradient } from "expo-linear-gradient";
import {
  deleteReservedShows,
  getMyListEpisodes,
  getReservedShows,
  removeEpisodeFromMyList,
  getWatchHistory,
  deleteWatchHistory,
} from "api/mylist";
import { useNavigation } from "@react-navigation/native";
import RightArrowIcon from "@assets/videoPlayer/SettingsDrawerIcons/rightArrowIcon.svg";

type TabKey = "following" | "history" | "reserved";

type FollowingItem = {
  id: number; // SavedEpisode row id
  episode: {
    id: number;
    title: string;
    episode_number: number;
    show?: {
      id: number;
      title: string;
      thumbnail?: string | null;
      genre?: { name?: string } | null;
    } | null;
  };
  created_at: string;
};

type HistoryItem = {
  id: number; // VideoWatchHistory row id
  episode: {
    id: number;
    title: string;
    episode_number: number;
    show?: {
      id: number;
      title: string;
      thumbnail?: string | null;
      genre?: { name?: string } | null;
    } | null;
  };
  last_position: number;
  total_duration: number;
  watch_percentage: number;
  completed: boolean;
  watched_at: string;
};

type ReservationItem = {
  id: number; // reservation id
  show: {
    id: number;
    title: string;
    thumbnail?: string | null;
    genre?: { name?: string } | null;
    is_coming_soon?: boolean;
  };
  created_at: string;
};

export default function MyListScreen() {
  const [tab, setTab] = useState<TabKey>("following");

  // Following (episodes)
  const [following, setFollowing] = useState<FollowingItem[]>([]);
  const [loadingFollowing, setLoadingFollowing] = useState(false);

  // Reserved (shows)
  const [reserved, setReserved] = useState<ReservationItem[]>([]);
  const [loadingReserved, setLoadingReserved] = useState(false);

  // History (episodes)
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // choose mode
  const [isChoosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [showConfirm, setShowConfirm] = useState(false);

  const navigation = useNavigation<any>();
  const fetchFollowing = useCallback(async () => {
    setLoadingFollowing(true);
    try {
      const res = await getMyListEpisodes();
      setFollowing(res.data || []);
    } catch {
      Alert.alert("My List", "Failed to load your saved episodes.");
    } finally {
      setLoadingFollowing(false);
    }
  }, []);

  const fetchReserved = useCallback(async () => {
    setLoadingReserved(true);
    try {
      const res = await getReservedShows();
      setReserved(res.data || []);
    } catch {
      Alert.alert("Reserved", "Failed to load your reservations.");
    } finally {
      setLoadingReserved(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await getWatchHistory();
      setHistory(res.data?.history || []);
    } catch {
      Alert.alert("History", "Failed to load your history.");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "following") fetchFollowing();
    if (tab === "reserved") fetchReserved();
    if (tab === "history") fetchHistory();
  }, [tab, fetchFollowing, fetchReserved, fetchHistory]);

  const toggleSelect = (key: string) => {
    setSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const enterChoose = () => {
    setChoosing(true);
    setSelected({});
  };
  const exitChoose = () => {
    setChoosing(false);
    setSelected({});
  };

  const onRemoveConfirmed = async () => {
    const keys = Object.keys(selected).filter((k) => selected[k]);
    if (!keys.length) return;
    try {
      if (tab === "following") {
        await Promise.all(
          keys.map((k) => {
            const [, episodeIdStr] = k.split(":"); // episode:<id>
            const episode_id = Number(episodeIdStr);
            return removeEpisodeFromMyList(episode_id);
          })
        );
        await fetchFollowing();
        setShowConfirm(false);
        exitChoose();
      } else if (tab === "reserved") {
        const showIds = keys
          .filter((k) => k.startsWith("reservation:"))
          .map((k) => Number(k.split(":")[1]));

        // ONE request: DELETE /user_progress/reserve/?show_id=1&show_id=2...
        const res = await deleteReservedShows(showIds);
        await fetchReserved();
        setShowConfirm(false);
        exitChoose();
        return;
      } else if (tab === "history") {
        const episodeIds = keys
          .filter((k) => k.startsWith("history:"))
          .map((k) => Number(k.split(":")[1]));
        // Delete from watch history
        await deleteWatchHistory(episodeIds);

        await fetchHistory();
        setShowConfirm(false);
        exitChoose();
        return;
      }
    } catch {
      Alert.alert("Remove", "Failed to remove items.");
    }
  };

  const TABS: { key: TabKey; label: string }[] = [
    { key: "following", label: "Following" },
    { key: "history", label: "Watch History" },
    { key: "reserved", label: "Reserved" },
  ];

  const filtered = useMemo(() => {
    if (tab === "following") return following;
    if (tab === "reserved") return reserved;
    return history;
  }, [tab, following, reserved, history]);

  const renderHeader = () => {
    if (isChoosing) {
      return (
        <View style={styles.header}>
          <Text style={[typography.heading2, { textAlign: "center", flex: 1 }]}>
            Choose
          </Text>
          <TouchableOpacity
            style={{ position: "absolute", right: 16 }}
            onPress={exitChoose}
          >
            <Text style={typography.heading2}>Cancel</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.header}>
        <View style={{ flexDirection: "row", gap: 24, alignItems: "center" }}>
          {TABS.map(({ key, label }) => {
            const focused = key === tab;
            return (
              <TouchableOpacity key={key} onPress={() => setTab(key)}>
                <View style={styles.tabBtn}>
                  <Text
                    style={[
                      typography.heading2,
                      { opacity: focused ? 1 : 0.6 },
                    ]}
                  >
                    {label}
                  </Text>
                  {focused && <View style={styles.tabUnderline} />}
                </View>
              </TouchableOpacity>
            );
          })}
          {/* Allow multi-select removal on both Following and Reserved */}
          {(tab === "following" || tab === "reserved" || tab === "history") && (
            <MenuIcon
              style={{ marginRight: 12, marginTop: 7 }}
              onPress={enterChoose}
              height={22}
              width={22}
            />
          )}
        </View>
      </View>
    );
  };

  const renderFollowingItem = ({ item }: { item: FollowingItem }) => {
    const episode = item.episode;
    const key = `episode:${episode.id}`;
    const inChoose = isChoosing;
    const isChecked = !!selected[key];

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(key);
          } else {
            const showId = episode?.show?.id;
            if (showId) {
              navigation.navigate("VideoFeedScreen", {
                showId,
                episodeId: episode.id,
              });
            }
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(key)}>
            {isChecked ? (
              <CircleTickIcon width={22} height={22} />
            ) : (
              <UnTickIcon width={22} height={22} />
            )}
          </TouchableOpacity>
        )}

        <View style={styles.poster}>
          <Image
            source={{ uri: episode?.show?.thumbnail || "" }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyText]}>
            {episode?.show?.title ?? "Untitled Show"}
          </Text>
          <Text style={[typography.bodyText, styles.genre]}>
            {episode?.title
              ? `Ep.${episode.episode_number}: ${episode.title}`
              : `Ep.${episode.episode_number}`}
          </Text>
          <Text style={[typography.bodyText, styles.ep]}>
            {episode?.show?.genre?.name || "—"}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderHistoryItem = ({ item }: { item: HistoryItem }) => {
    const episode = item.episode;
    const key = `history:${episode.id}`;
    const inChoose = isChoosing;
    const isChecked = !!selected[key];

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(key);
          } else {
            const showId = episode?.show?.id;
            if (showId) {
              navigation.navigate("VideoFeedScreen", {
                showId,
                episodeId: episode.id,
              });
            }
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(key)}>
            {isChecked ? (
              <CircleTickIcon width={22} height={22} />
            ) : (
              <UnTickIcon width={22} height={22} />
            )}
          </TouchableOpacity>
        )}

        <View style={styles.poster}>
          <Image
            source={{ uri: episode?.show?.thumbnail || "" }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyText]}>
            {episode?.show?.title ?? "Untitled Show"}
          </Text>
          <Text style={[typography.bodyText, styles.genre]}>
            {episode?.title
              ? `Ep.${episode.episode_number}: ${episode.title}`
              : `Ep.${episode.episode_number}`}
          </Text>
          <Text style={[typography.bodyText, styles.ep]}>
            {episode?.show?.genre?.name || "—"}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderReservedItem = ({ item }: { item: ReservationItem }) => {
    const show = item.show;
    const key = `reservation:${item.id}`;
    const inChoose = isChoosing;
    const isChecked = !!selected[key];
    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(key);
          } else {
            if (show?.id && !show?.is_coming_soon) {
              navigation.navigate("VideoFeedScreen", { showId: show.id });
            }
          }
        }}
        activeOpacity={inChoose ? 0.8 : 0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(key)}>
            {isChecked ? (
              <CircleTickIcon width={22} height={22} />
            ) : (
              <UnTickIcon width={22} height={22} />
            )}
          </TouchableOpacity>
        )}

        <View style={styles.poster}>
          <Image
            source={{ uri: show?.thumbnail || "" }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[typography.bodyText]}>
            {show?.title ?? "Untitled Show"}
          </Text>
          <Text style={[typography.bodyText, styles.genre]}>
            {show?.genre?.name || "—"}
          </Text>
          {show?.is_coming_soon ? (
            <Text
              style={[typography.bodyText, { color: "#929596", marginTop: 10 }]}
            >
              Coming Soon
            </Text>
          ) : (
            <View
              style={[
                styles.onlineContainer,
                { flexDirection: "row", alignItems: "center" },
              ]}
            >
              <Text style={[typography.bodyText, { color: "#929596" }]}>
                Online • Watch Now
              </Text>
              <RightArrowIcon width={14} height={14} fill="#929596" />
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const removeDisabled =
    !isChoosing || Object.values(selected).every((v) => !v);

  return (
    <View style={styles.container}>
      {renderHeader()}

      <FlatList
        data={filtered}
        keyExtractor={(i: any) =>
          tab === "following"
            ? `episode:${i.episode.id}`
            : tab === "reserved"
            ? `reservation:${i.id}`
            : tab === "history"
            ? `history:${i.episode.id}`
            : String(i.id)
        }
        renderItem={
          tab === "following"
            ? renderFollowingItem
            : tab === "reserved"
            ? renderReservedItem
            : tab === "history"
            ? renderHistoryItem
            : ({ item }) => null
        }
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 80,
        }}
        ListFooterComponent={
          <View style={{ alignItems: "center", paddingVertical: 24 }}>
            <Text style={[typography.bodyText, { color: "#5C5C5C" }]}>
              {(tab === "following" && loadingFollowing) ||
              (tab === "reserved" && loadingReserved) ||
              (tab === "history" && loadingHistory)
                ? "Loading..."
                : "No more content"}
            </Text>
          </View>
        }
      />

      {/* Bottom Remove bar */}
      {isChoosing && (
        <View
          pointerEvents={removeDisabled ? "none" : "auto"}
          style={styles.removeBarWrap}
        >
          <TouchableOpacity
            style={[styles.removeBarBtn, removeDisabled && { opacity: 0.3 }]}
            onPress={() => setShowConfirm(true)}
          >
            <RemoveIcon width={24} height={20} fill="#fff" />
            <Text style={typography.bodyText}>Remove</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Confirm modal */}
      <Modal visible={showConfirm} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={[typography.heading2, styles.modalTitle]}>
              Remove Videos
            </Text>
            <Text style={[typography.bodyText, styles.modalBody]}>
              Are you sure you want to remove the selected content from the
              list?
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setShowConfirm(false)}
              >
                <Text style={[typography.bodyText, styles.cancelText]}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable onPress={onRemoveConfirmed}>
                <LinearGradient
                  colors={["#FF9500", "#CF2E4E"]}
                  start={{ x: 1.5, y: 0.5 }}
                  end={{ x: 0, y: 0 }}
                  style={styles.confirmBtn}
                >
                  <Text style={[typography.bodyText, styles.confirmText]}>
                    Remove
                  </Text>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "black" },
  header: {
    paddingTop: 12,
    paddingHorizontal: 10,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  tabBtn: { paddingVertical: 4 },
  tabUnderline: {
    height: 2,
    backgroundColor: "#CF2E4E",
    marginTop: 6,
    borderRadius: 2,
  },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  poster: {
    width: 58,
    height: 78,
    borderRadius: 8,
    backgroundColor: "#202020",
    alignItems: "center",
    justifyContent: "center",
  },
  genre: { color: "#929596", marginTop: 2 },
  ep: { color: "#929596", marginTop: 4 },

  removeBarWrap: { position: "absolute", right: 16, bottom: 20 },
  removeBarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderColor: "#2a2a2a",
  },
  onlineContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "#2D2D2D",
    borderRadius: 15,
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 4,
    marginTop: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    backgroundColor: "#151515",
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: "#2b2b2b",
  },
  modalTitle: { textAlign: "center" },
  modalBody: {
    color: "#929596",
    marginTop: 8,
    lineHeight: 20,
    textAlign: "center",
  },
  modalActions: {
    marginTop: 20,
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 22,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: "#CF2E4E",
    alignItems: "center",
  },
  confirmBtn: {
    paddingVertical: 10,
    paddingHorizontal: 22,
    borderRadius: 30,
    alignItems: "center",
  },
  cancelText: { color: "#CF2E4E" },
  confirmText: { color: "white" },
  image: { width: "100%", height: "100%", borderRadius: 8 },
});
