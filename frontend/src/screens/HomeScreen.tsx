import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  ListRenderItemInfo,
  Alert,
} from "react-native";
import apiClient from "../api/apiClient";
import { HomeData, Show } from "../types/types";
import Topbar from "../components/home/Topbar";
import GenreTabs from "../components/home/GenreTabs";
import Row from "../components/home/Row";
import ReserveDrawer from "../components/home/ReserveDrawer";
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
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [selectedShow, setSelectedShow] = useState<Show | null>(null);

  console.log(selectedShow);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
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
        const params =
          activeGenre && activeGenre !== "New" ? { genre: activeGenre } : {};
        const res = await apiClient.get("/user_progress/home/", { params });
        if (mounted) setHome(res.data);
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
      { key: "continue", title: "Continue Watching", data: home.continue_watching },
      { key: "latest", title: "Latest Releases", data: home.latest_releases },
      { key: "soon", title: "Coming Soon", data: home.coming_soon, variant: "comingSoon" },
      { key: "like", title: "You Might Like", data: home.you_might_like, variant: "wide" },
    ],
    [home]
  );

  const goToSearch = useCallback(
    () => navigation.navigate("Search"),
    [navigation]
  );

  // Open drawer instead of reserving directly
  const handleReservePress = useCallback((show: Show) => {
    setSelectedShow(show);
    setDrawerVisible(true);
  }, []);

  // Reserve API call from drawer
  const reserveShow = useCallback(
    async () => {
      if (!selectedShow) return;
      try {
        await apiClient.post("/user_progress/reserve/", { show_id: selectedShow.id });
        setDrawerVisible(false);
        Alert.alert("Reserved", "Show reserved successfully!");
      } catch (e) {
        Alert.alert("Reserve", "Failed to reserve this show.");
      }
    },
    [selectedShow]
  );

  const handleWatchTrailer = useCallback(() => {
    // Implement trailer navigation if available
    if (selectedShow) {
      // Example: navigation.navigate('TrailerScreen', { showId: selectedShow.id });
      Alert.alert("Watch Trailer", "Trailer feature coming soon!");
    }
  }, [selectedShow]);

  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<Section>) => (
      <Row
        title={item.title}
        data={item.data}
        variant={item.variant}
        onPressCard={(show) => navigation.navigate("VideoFeedScreen", { showId: show.id })}
        onReservePress={handleReservePress}
      />
    ),
    [navigation, handleReservePress]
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
      <ReserveDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        onReserve={reserveShow}
        onWatchTrailer={handleWatchTrailer}
        show={selectedShow ? {
          title: selectedShow.title,
          genre: selectedShow.genre?.name || "",
          posterUrl: selectedShow.thumbnail,
          description: selectedShow.description,
          episodesCount: selectedShow.episode_count || 0,
          reservedCount: selectedShow.reserved_count || 0,
        } : {
          title: '', genre: '', posterUrl: '', description: '', episodesCount: 0, reservedCount: 0
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  content: { paddingBottom: 24 },
});

export default HomeScreen;
