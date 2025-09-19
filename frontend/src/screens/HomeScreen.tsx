import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  ListRenderItemInfo,
  Alert,
} from "react-native";
import { getGenres, getHomeData, reserveShowApi } from "../api/home";
import { HomeData, Show } from "../types/types";
import Topbar from "../components/home/Topbar";
import GenreTabs from "../components/home/GenreTabs";
import Row from "../components/home/Row";
import ReserveDrawer from "../components/home/ReserveDrawer";
import ComingSoonCarousel from "../components/home/comingSoonCarousel";
import CoinPurchaseModal from "../components/home/CoinPurchaseModal";
import { useNavigation } from "@react-navigation/native";
import { usePurchaseToast } from "../hooks/usePurchaseToast";
import StyledPurchaseSuccessfulToast from "../components/common/StyledPurchaseSuccessfulToast";

type Section = {
  key: string;
  title: string;
  data: Show[];
  variant?: "default" | "comingSoon" | "wide";
};

const HomeScreen = () => {
  const navigation = useNavigation<any>();

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } =
    usePurchaseToast();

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
        const genreRes = await getGenres();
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
        const genreParam =
          activeGenre && activeGenre !== "New" ? activeGenre : undefined;
        const res = await getHomeData(genreParam);
        if (mounted) setHome(res.data);
      } catch (e) {
        console.error("Failed to load home:", e);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activeGenre]);

  // Filter coming soon data for the active genre
  const genreBasedData = useMemo(() => {
    if (activeGenre === "New") return []; // Don't show carousel for "New" tab

    return home.coming_soon.filter(
      (show) => show.genre?.name?.toLowerCase() === activeGenre.toLowerCase()
    );
  }, [home.coming_soon, activeGenre]);

  // carousel data - only for specific genre
  const comingSoonCarouselData = useMemo(
    () =>
      genreBasedData.map((show) => {
        return {
          id: show.id,
          title: show.title,
          thumbnail_url: show.thumbnail,
          genre: {
            name: show.genre?.name || "Comedy",
            tag_image: show.genre?.tag_image,
          },
          episode_count: show.episode_count,
          reserved_count: show.reserved_count,
          description: show.description,
        };
      }),
    [genreBasedData]
  );

  const sections: Section[] = useMemo(
    () =>
      [
        {
          key: "continue",
          title: "Continue Watching",
          data: home.continue_watching,
        },
        { key: "latest", title: "Latest Releases", data: home.latest_releases },
        // Only include Coming Soon section for "New" tab
        ...(activeGenre === "New"
          ? [
              {
                key: "soon",
                title: "Coming Soon",
                data: home.coming_soon,
                variant: "comingSoon" as const,
              },
            ]
          : []),
        {
          key: "like",
          title: "You Might Like",
          data: home.you_might_like,
          variant: "wide" as const,
        },
      ].filter((section) => section.data && section.data.length > 0),
    [home, activeGenre]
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

  // State for modal visibility
  const [modalVisible, setModalVisible] = useState(false);

  // Function to open the modal
  const openModal = useCallback(() => {
    setModalVisible(true);
  }, []);

  // Function to close the modal
  const closeModal = useCallback(() => {
    setModalVisible(false);
  }, []);

  const handleCoinPurchase = openModal;

  // Reserve API call from drawer
  const reserveShow = useCallback(async () => {
    if (!selectedShow) return;
    try {
      await reserveShowApi(selectedShow.id);
      setDrawerVisible(false);
      Alert.alert("Reserved", "Show reserved successfully!");
    } catch (e) {
      Alert.alert("Reserve", "Failed to reserve this show.");
    }
  }, [selectedShow]);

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
        onPressCard={(show) =>
          navigation.navigate("VideoFeedScreen", { showId: show.id })
        }
        onReservePress={handleReservePress}
      />
    ),
    [navigation, handleReservePress]
  );

  return (
    <View style={styles.container}>
      <Topbar
        onPressSearch={goToSearch}
        onPressCoinPurchase={handleCoinPurchase}
      />
      <GenreTabs
        genres={genres}
        active={activeGenre}
        onChange={setActiveGenre}
      />
      {/* Coming Soon Carousel - only show for specific genres with data */}
      {comingSoonCarouselData.length > 0 && activeGenre !== "New" && (
        <ComingSoonCarousel
          data={comingSoonCarouselData}
          onReservePress={handleReservePress}
        />
      )}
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
        show={
          selectedShow
            ? {
                title: selectedShow.title,
                genre: selectedShow.genre?.name || "",
                posterUrl: selectedShow.thumbnail,
                description: selectedShow.description,
                episodesCount: selectedShow.episode_count || 0,
                reservedCount: selectedShow.reserved_count || 0,
              }
            : {
                title: "",
                genre: "",
                posterUrl: "",
                description: "",
                episodesCount: 0,
                reservedCount: 0,
              }
        }
      />

      <CoinPurchaseModal
        isVisible={modalVisible}
        onClose={closeModal}
        fetchCallback={() => {}}
        onPurchaseSuccess={(coinAmount, price, currency) => {
          console.log("HomeScreen: Purchase success triggered:", {
            coinAmount,
            price,
            currency,
          });

          // Show success toast
          const currencySymbol = currency === "INR" ? "₹" : "$";
          showToast(
            "Purchase Successful!",
            `You've successfully purchased ${coinAmount} coins for ${currencySymbol}${price}`
          );

          // Close modal
          console.log("HomeScreen: Closing modal");
          setModalVisible(false);
        }}
      />

      {/* Purchase Success Toast */}
      {toastMessage && (
        <StyledPurchaseSuccessfulToast
          opacity={toastOpacity}
          message={toastMessage}
          subMessage={toastSubMessage}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  content: { paddingBottom: 24 },
});

export default HomeScreen;
