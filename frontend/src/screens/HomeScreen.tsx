import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Image,
  Pressable,
  ListRenderItemInfo,
} from "react-native";
import apiClient from "../api/apiClient";
import { HomeData, Show } from "../types/types";
import { ScrollView } from "react-native";
import Topbar from "../components/home/Topbar";
import GenreTabs from "../components/home/GenreTabs";
import Row from "../components/home/Row";

type Section = {
  key: string;
  title: string;
  data: Show[];
  variant?: "default" | "comingSoon" | "wide";
};

const GENRES = [
  "New",
  "Comedy",
  "Thriller",
  "Slice of Life",
  "Romance",
] as const;

const HomeScreen = ({ navigation }: { navigation: any }) => {
  const [home, setHome] = useState<HomeData>({
    continue_watching: [],
    latest_releases: [],
    coming_soon: [],
    you_might_like: [],
  });

  console.log("====================================");
  console.log(home);
  console.log("====================================");

  const [activeGenre, setActiveGenre] =
    useState<(typeof GENRES)[number]>("New");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await apiClient.get("contents/home/");
        if (mounted) {
          setHome(res.data);
        }
      } catch (e) {
        console.error("Failed to load home:", e);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Filter by active genre (except “New”, which shows everything)
  const applyGenre = useCallback(
    (list: Show[]) =>
      activeGenre === "New"
        ? list
        : list.filter(
            (s) =>
              // support either `genre` string or `genres: string[]` on Show
              (Array.isArray((s as any).genres) &&
                ((s as any).genres as string[]).some((g) =>
                  equalsIgnoreCase(g, activeGenre)
                )) ||
              (typeof (s as any).genre === "string" &&
                equalsIgnoreCase((s as any).genre, activeGenre))
          ),
    [activeGenre]
  );

  const sections: Section[] = useMemo(
    () => [
      {
        key: "continue",
        title: "Continue Watching",
        data: applyGenre(home.continue_watching),
      },
      {
        key: "latest",
        title: "Latest Releases",
        data: applyGenre(home.latest_releases),
      },
      {
        key: "soon",
        title: "Coming Soon",
        data: applyGenre(home.coming_soon),
        variant: "comingSoon",
      },
      {
        key: "like",
        title: "You Might Like",
        data: applyGenre(home.latest_releases),
        variant: "wide",
      },
    ],
    [home, applyGenre]
  );

  const goToSearch = useCallback(
    () => navigation.navigate("Search"),
    [navigation]
  );

  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<Section>) => (
      <Row
        title={item.title}
        data={item.data}
        variant={item.variant}
        onPressCard={(show) => navigation.navigate("Details", { id: show.id })}
      />
    ),
    [navigation]
  );

  return (
    <View style={styles.container}>
      <Topbar onPressSearch={goToSearch} />
      <GenreTabs active={activeGenre} onChange={setActiveGenre} />
      <FlatList
        data={sections}
        renderItem={renderRow}
        keyExtractor={(s) => s.key}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      />
    </View>
  );
};

/* --------------------------------- Styles ---------------------------------- */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  content: { paddingBottom: 24 },
});

/* --------------------------------- Utils ----------------------------------- */

function equalsIgnoreCase(a: string, b: string) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

export default HomeScreen;
