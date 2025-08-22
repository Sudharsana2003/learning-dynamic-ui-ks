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
import { useNavigation } from "@react-navigation/native";

type Section = {
  key: string;
  title: string;
  data: Show[];
  variant?: "default" | "comingSoon" | "wide";
};

const HomeScreen = () => {
  const navigation = useNavigation<any>();
  const [home, setHome] = useState<HomeData>({
    continue_watching: [],
    latest_releases: [],
    coming_soon: [],
    you_might_like: [],
  });
  const [genres, setGenres] = useState<string[]>([]);
  const [activeGenre, setActiveGenre] = useState<string>("New");

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        // Fetch genres from API
        const genreRes = await apiClient.get("/contents/genres/");
        if (mounted && Array.isArray(genreRes.data)) {
          setGenres(["New", ...genreRes.data.map((g: any) => g.name)]);
        }
      } catch (e) {
        console.error("Failed to load genres:", e);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        // Pass genre as query param if not "New"
        const params =
          activeGenre && activeGenre !== "New"
            ? { genre: activeGenre }
            : {};
        const res = await apiClient.get("/user_progress/home/", { params });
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
  }, [activeGenre]);

  const sections: Section[] = useMemo(
    () => [
      {
        key: "continue",
        title: "Continue Watching",
        data: home.continue_watching,
      },
      {
        key: "latest",
        title: "Latest Releases",
        data: home.latest_releases,
      },
      {
        key: "soon",
        title: "Coming Soon",
        data: home.coming_soon,
        variant: "comingSoon",
      },
      {
        key: "like",
        title: "You Might Like",
        data: home.you_might_like,
        variant: "wide",
      },
    ],
    [home]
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
        onPressCard={(show) => navigation.navigate("VideoFeedScreen", { showId: show.id })}
      />
    ),
    [navigation]
  );

  return (
    <View style={styles.container}>
      <Topbar onPressSearch={goToSearch} />
      <GenreTabs
        genres={genres}
        active={activeGenre}
        onChange={setActiveGenre}
      />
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
