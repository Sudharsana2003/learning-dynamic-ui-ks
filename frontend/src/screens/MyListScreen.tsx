import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Pressable,
} from "react-native";
import { typography } from "theme/typography";
import RemoveIcon from "@assets/MyList/dustBin.svg";
import { Image } from "react-native";
import MenuIcon from "@assets/MyList/MultiselectIcon.svg";
import CircleTickIcon from "@assets/MyList/CircleTickIcon.svg";
import UnTickIcon from "@assets/MyList/CircleUncheckIcon.svg";
import { LinearGradient } from "expo-linear-gradient";

type Item = {
  id: string;
  title: string;
  genre: string;
  totalEpisodes: number;
  currentEpisode?: number;
  status?: "coming_soon" | "online";
  lists: Array<"following" | "history" | "reserved">;
};

const ACCENT = "#CF2E4E";

const INITIAL_CONTENT: Item[] = [
  {
    id: "1",
    title: "Public Prank Party",
    genre: "Comedy",
    totalEpisodes: 57,
    currentEpisode: 1,
    lists: ["following", "history"],
  },
  {
    id: "2",
    title: "Super Subbu’s Challenge",
    genre: "Comedy",
    totalEpisodes: 57,
    currentEpisode: 10,
    lists: ["following", "history"],
  },
  {
    id: "3",
    title: "Home Turf Hijinks",
    genre: "Comedy",
    totalEpisodes: 57,
    currentEpisode: 20,
    lists: ["history", "reserved"],
    status: "online",
  },
];

type TabKey = "following" | "history" | "reserved";

const TABS: { key: TabKey; label: string }[] = [
  { key: "following", label: "Following" },
  { key: "history", label: "Watch History" },
  { key: "reserved", label: "Reserved" },
];

export default function MyListScreen() {
  const [data, setData] = useState<Item[]>(INITIAL_CONTENT);
  const [tab, setTab] = useState<TabKey>("following");

  // choose mode works for ALL tabs now
  const [isChoosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [showConfirm, setShowConfirm] = useState(false);

  const filtered = useMemo(
    () => data.filter((d) => d.lists.includes(tab)),
    [data, tab]
  );

  const toggleSelect = (id: string) => {
    setSelected((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // ENTER/EXIT choose mode (works on current tab)
  const enterChoose = () => {
    setChoosing(true);
    setSelected({});
  };
  const exitChoose = () => {
    setChoosing(false);
    setSelected({});
  };

  // Remove from the ACTIVE tab’s list
  const onRemoveConfirmed = () => {
    const ids = Object.keys(selected).filter((k) => selected[k]);
    const next = data.map((item) =>
      ids.includes(item.id)
        ? { ...item, lists: item.lists.filter((l) => l !== tab) }
        : item
    );
    setData(next);
    setShowConfirm(false);
    exitChoose();
  };

  const renderHeader = () => {
    if (isChoosing) {
      return (
        <View style={styles.header}>
          {/* Centered title */}
          <Text style={[typography.heading2, { textAlign: "center", flex: 1 }]}>
            Choose
          </Text>

          {/* Cancel aligned right */}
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
        <View style={{ flexDirection: "row", gap: 24 }}>
          {TABS.map(({ key, label }) => {
            const focused = key === tab;
            return (
              <TouchableOpacity key={key} onPress={() => setTab(key)}>
                <View style={styles.tabBtn}>
                  <Text
                    style={[
                      typography.heading2,
                      { fontSize: 18, opacity: focused ? 1 : 0.6 }, // enforce 20px here
                    ]}
                  >
                    {label}
                  </Text>
                  {focused && <View style={styles.tabUnderline} />}
                </View>
              </TouchableOpacity>
            );
          })}
          <MenuIcon
            style={{ marginRight: 12, marginTop: 7 }}
            onPress={enterChoose}
            height={22}
            width={22}
          />
        </View>
      </View>
    );
  };

  const renderItem = ({ item }: { item: Item }) => {
    const inChoose = isChoosing;
    const isChecked = !!selected[item.id];

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) toggleSelect(item.id);
        }}
        activeOpacity={inChoose ? 0.8 : 1}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(item.id)}>
            {isChecked ? (
              <CircleTickIcon width={22} height={22} />
            ) : (
              <UnTickIcon width={22} height={22} />
            )}
          </TouchableOpacity>
        )}

        {/* Poster */}
        <View style={styles.poster}>
          <Image
            source={{
              uri: "http://192.168.0.70:8000/media/thumbnails/Gemini_Generated_Image_fijhqyfijhqyfijh.jpeg",
            }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        {/* Details */}
        <View style={{ flex: 1 }}>
          <Text style={[typography.heading2, styles.title]}>{item.title}</Text>
          <Text style={[typography.smallText, styles.genre]}>{item.genre}</Text>

          {tab !== "reserved" && (
            <Text style={[typography.smallText, styles.ep]}>
              {`EP.${item.currentEpisode ?? 1} / EP.${item.totalEpisodes}`}
            </Text>
          )}

          {tab === "reserved" && (
            <View style={{ marginTop: 6 }}>
              {item.status === "online" ? (
                <View style={styles.ctaPill}>
                  <Text style={styles.ctaText}>Online · Watch Now ›</Text>
                </View>
              ) : (
                <Text style={styles.comingSoon}>Coming soon</Text>
              )}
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
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 80,
        }}
        ListFooterComponent={
          <View style={{ alignItems: "center", paddingVertical: 24 }}>
            <Text style={[typography.bodyText, styles.noMore]}>
              No more content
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
            <Text style={[typography.bodyText, styles.removeText]}>Remove</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Confirm modal */}
      {/* Confirm modal */}
      <Modal visible={showConfirm} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={[typography.heading2, styles.modalTitle]}>
              Remove Videos
            </Text>

            <Text style={[typography.smallText, styles.modalBody]}>
              Are you sure you want to remove the selected content from the
              list?
            </Text>

            <View style={styles.modalActions}>
              {/* Cancel */}
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setShowConfirm(false)}
              >
                <Text style={[typography.bodyText, styles.cancelText]}>
                  Cancel
                </Text>
              </Pressable>

              {/* Remove with gradient */}
              <Pressable
                onPress={onRemoveConfirmed}
                // style={}
              >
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
  headerTitle: { color: "white", fontSize: 18, fontWeight: "600" },
  headerAction: { color: "#bbb", fontSize: 16, fontWeight: "600" },
  tabBtn: { paddingVertical: 4 },
  tabText: { color: "white", fontSize: 20, fontWeight: "600" },
  tabUnderline: {
    height: 2,
    backgroundColor: ACCENT,
    marginTop: 6,
    borderRadius: 2,
  },
  overflow: { color: "white", fontSize: 24 },
  row: { flexDirection: "row", gap: 12, alignItems: "center" },
  poster: {
    width: 58,
    height: 78,
    borderRadius: 8,
    backgroundColor: "#202020",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: "white", fontSize: 16 },
  genre: { color: "#5C5C5C", marginTop: 2, fontSize: 16 },
  ep: { color: "#929596", marginTop: 4, fontSize: 14 },
  ctaPill: {
    alignSelf: "flex-start",
    borderRadius: 20,
    backgroundColor: "#1f1f1f",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#2e2e2e",
  },
  ctaText: { color: "#ddd", fontWeight: "600" },
  comingSoon: { color: "#bbb" },
  noMore: { color: "#5C5C5C", fontSize: 16 },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#666",
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: ACCENT, backgroundColor: "#1a0f11" },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT },

  removeBarWrap: { position: "absolute", right: 16, bottom: 20 },
  removeBarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderColor: "#2a2a2a",
  },
  removeIcon: { fontSize: 16 },
  removeText: { color: "white", fontSize: 16 },

  modalBackdrop: {
  flex: 1,
  backgroundColor: "rgba(0,0,0,0.6)",
  alignItems: "center",
  justifyContent: "center", // ✅ centers modal vertically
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
modalTitle: {
  color: "white",
  fontSize: 20,
  textAlign: "center",
},
modalBody: {
  color: "#929596",
  marginTop: 8,
  lineHeight: 20,
  fontSize: 16,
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
cancelText: {
  color: "#CF2E4E",
  fontWeight: "600",
},
confirmText: {
  color: "white",
},
image: { width: "100%", height: "100%", borderRadius: 8, }
});
