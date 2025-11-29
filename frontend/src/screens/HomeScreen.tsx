import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, StyleSheet, FlatList, ListRenderItemInfo } from "react-native";
import {
  getGenres,
  getPaginatedHomeData,
  loadMoreSectionData,
  reserveShowApi,
} from "../api/home";
import { Show, PaginationInfo, PaginatedHomeData } from "../types/types";
import Topbar from "../components/home/Topbar";
import GenreTabs from "../components/home/GenreTabs";
import SwipableGenreContainer from "../components/home/SwipableGenreContainer";
import Row from "../components/home/Row";
import ReserveDrawer from "../components/home/ReserveDrawer";
import StyledReservedPopup from "../components/StyledReservedPopup";
import ComingSoonCarousel from "../components/home/comingSoonCarousel";
import CoinPurchaseModal from "../components/home/CoinPurchaseModal";
import { useNavigation } from "@react-navigation/native";
import { usePurchaseToast } from "../hooks/usePurchaseToast";
import StyledPurchaseSuccessfulToast from "../components/common/StyledPurchaseSuccessfulToast";
import { useTranslation } from "react-i18next";
import {
  useScreenAnalytics,
  useEngagementAnalytics,
  useContentAnalytics,
} from "../hooks/useAnalytics";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import ErrorBoundary from "../components/ErrorBoundary";
import { ContinueWatchingSection } from "../components/ContinueWatchingSection";
import { WatchAgainSection } from "../components/WatchAgainSection";
import { getResponsiveSpacing } from "../utils/responsiveUtils";
import { trackScreenView } from "../services/posthog";

type Section = {
  key: string;
  title: string;
  data: Show[];
  variant?: "default" | "comingSoon" | "wide" | "enhanced";
  pagination?: PaginationInfo;
};

interface SectionLoadingState {
  [key: string]: boolean;
}

const HomeScreen = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } =
    usePurchaseToast();

  // Initialize analytics
  useScreenAnalytics("HomeScreen");
  const { logUserInteraction, logEngagementMetric } = useEngagementAnalytics();
  const { logContentInteraction } = useContentAnalytics();

  // Error handling
  const { handleError, executeWithErrorHandling, error, hasError, clearError } =
    useErrorHandling("HomeScreen");

  // Store home data for each genre separately
  const [homeDataByGenre, setHomeDataByGenre] = useState<{
    [genreIndex: number]: PaginatedHomeData;
  }>({});
  const [genres, setGenres] = useState<string[]>([]);
  const [activeGenreIndex, setActiveGenreIndex] = useState<number>(0);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Debug log for activeGenreIndex changes
  useEffect(() => {
    console.log(
      "activeGenreIndex changed to:",
      activeGenreIndex,
      "genres.length:",
      genres.length
    );
    if (activeGenreIndex < 0 || activeGenreIndex >= genres.length) {
      console.warn("Invalid activeGenreIndex detected:", activeGenreIndex);
      if (genres.length > 0) {
        setActiveGenreIndex(0); // Reset to first genre
      }
    }
  }, [activeGenreIndex, genres.length]);

  // Track screen view on mount
  useEffect(() => {
    const trackScreen = async () => {
      await trackScreenView("Home", {
        genre: currentGenreName,
      });
    };
    trackScreen();
  }, []);
  const [selectedShow, setSelectedShow] = useState<Show | null>(null);
  const [sectionLoading, setSectionLoading] = useState<SectionLoadingState>({});

  // Popup state
  const [popupVisible, setPopupVisible] = useState(false);
  const [popupConfig, setPopupConfig] = useState({
    title: "",
    message: "",
    confirmButtonText: "",
    cancelButtonText: "",
    onConfirm: () => {},
  });

  // Helper to get current genre name
  const currentGenreName = useMemo(
    () => genres[activeGenreIndex] || t("home_screen.new_genre"),
    [genres, activeGenreIndex, t]
  );

  // Helper to get current home data
  const currentHomeData = useMemo(() => {
    const data = homeDataByGenre[activeGenreIndex];
    console.log(
      "Current home data for index",
      activeGenreIndex,
      ":",
      data ? "exists" : "missing"
    );
    return (
      data || {
        continue_watching: {
          items: [],
          pagination: {
            has_next_page: false,
            total_count: 0,
            current_page: 1,
            items_per_page: 10,
          },
        },
        latest_releases: {
          items: [],
          pagination: {
            has_next_page: false,
            total_count: 0,
            current_page: 1,
            items_per_page: 10,
          },
        },
        coming_soon: {
          items: [],
          pagination: {
            has_next_page: false,
            total_count: 0,
            current_page: 1,
            items_per_page: 10,
          },
        },
        you_might_like: {
          items: [],
          pagination: {
            has_next_page: false,
            total_count: 0,
            current_page: 1,
            items_per_page: 10,
          },
        },
      }
    );
  }, [homeDataByGenre, activeGenreIndex]);

  // Helper to check if current genre is "New"
  const isNewGenreSelected = useMemo(
    () => currentGenreName === t("home_screen.new_genre"),
    [currentGenreName, t]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const genreRes = await getGenres();
        if (mounted && Array.isArray(genreRes.data)) {
          const allGenres = [
            t("home_screen.new_genre"),
            ...genreRes.data.map((g: any) => g.name),
          ];
          console.log("Loaded genres:", allGenres);
          setGenres(allGenres);
        }
      } catch (e) {
        console.error("Failed to load genres:", e);
        // Graceful degradation: Use default translated "New" genre if fetch fails
        if (mounted) {
          const fallbackGenres = [t("home_screen.new_genre")];
          console.log("Using fallback genres:", fallbackGenres);
          setGenres(fallbackGenres);
          handleError(e, "fetchGenres", { showAlert: false });
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [handleError, t]); // Add 't' dependency to reload genres when language changes

  // Load home data for the current genre
  const loadHomeDataForGenre = useCallback(
    async (genreIndex: number) => {
      console.log(
        "Loading data for genre index:",
        genreIndex,
        "Genre name:",
        genres[genreIndex]
      );

      if (homeDataByGenre[genreIndex]) {
        console.log("Data already exists for genre index:", genreIndex);
        return; // Data already loaded for this genre
      }

      try {
        const genreName = genres[genreIndex];
        const genreParam =
          genreName && genreName !== t("home_screen.new_genre")
            ? genreName
            : undefined;
        console.log("Making API call with genre param:", genreParam);

        const res = await getPaginatedHomeData(1, 10, genreParam);

        setHomeDataByGenre((prev) => ({
          ...prev,
          [genreIndex]: res.data,
        }));

        console.log("Successfully loaded data for genre index:", genreIndex);
      } catch (e) {
        console.error(`Failed to load home data for genre ${genreIndex}:`, e);
        handleError(e, "fetchHomeData", {
          showAlert: true,
          fallbackMessage:
            "Unable to load content. Please check your connection and try again.",
          retryCallback: () => loadHomeDataForGenre(genreIndex),
        });
      }
    },
    [genres, homeDataByGenre, handleError, t]
  );

  // Refresh function for pull-to-refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Clear existing data for current genre to force refetch
      setHomeDataByGenre((prev) => {
        const newData = { ...prev };
        delete newData[activeGenreIndex];
        return newData;
      });

      // Reload genre data
      await loadHomeDataForGenre(activeGenreIndex);

      // If on "New" tab, refresh Continue Watching (Watch Again will refresh itself)
      if (isNewGenreSelected) {
        // Note: ContinueWatchingSection and WatchAgainSection have their own refresh mechanisms
      }
    } catch (error) {
      console.error("Error during refresh:", error);
      handleError(error, "refresh", { showAlert: false });
    } finally {
      setRefreshing(false);
    }
  }, [activeGenreIndex, loadHomeDataForGenre, isNewGenreSelected, handleError]);

  // Load initial data when genres are available
  useEffect(() => {
    if (genres.length > 0) {
      console.log(
        "Loading initial data for activeGenreIndex:",
        activeGenreIndex
      );
      loadHomeDataForGenre(activeGenreIndex);
    }
  }, [genres, activeGenreIndex, loadHomeDataForGenre]);

  // Debug log for state changes
  useEffect(() => {
    console.log(
      "State change - activeGenreIndex:",
      activeGenreIndex,
      "currentGenreName:",
      currentGenreName
    );
  }, [activeGenreIndex, currentGenreName]);

  // Load more items for a specific section
  const loadMoreForSection = useCallback(
    async (sectionKey: string) => {
      const sectionMap: { [key: string]: keyof PaginatedHomeData } = {
        latest: "latest_releases",
        soon: "coming_soon",
        like: "you_might_like",
      };

      const sectionName = sectionMap[sectionKey];
      const currentData = currentHomeData[sectionName];
      if (!sectionName || !currentData.pagination.has_next_page) return;

      setSectionLoading((prev) => ({ ...prev, [sectionKey]: true }));

      try {
        const nextPage = currentData.pagination.current_page + 1;
        const genreParam =
          currentGenreName !== t("home_screen.new_genre")
            ? currentGenreName
            : undefined;

        const res = await loadMoreSectionData(
          sectionName,
          nextPage,
          10,
          genreParam
        );

        setHomeDataByGenre((prev) => ({
          ...prev,
          [activeGenreIndex]: {
            ...prev[activeGenreIndex],
            [sectionName]: {
              items: [...currentData.items, ...res.data.items],
              pagination: res.data.pagination,
            },
          },
        }));
      } catch (e) {
        console.error(`Failed to load more for ${sectionKey}:`, e);
        // Silent failure for pagination - keep existing content
        handleError(e, "loadMoreForSection", { showAlert: false });
      } finally {
        setSectionLoading((prev) => ({ ...prev, [sectionKey]: false }));
      }
    },
    [activeGenreIndex, currentGenreName, currentHomeData, handleError, t]
  );

  // Filter coming soon data for the active genre
  const genreBasedData = useMemo(() => {
    try {
      if (isNewGenreSelected) return []; // Don't show carousel for "New" tab

      if (!currentHomeData?.coming_soon) return [];
      if (!currentGenreName) return [];

      return currentHomeData.coming_soon.items.filter(
        (show: Show) =>
          show?.genre?.name?.toLowerCase() === currentGenreName.toLowerCase()
      );
    } catch (error) {
      console.error("Error filtering genre-based data:", error);
      return [];
    }
  }, [
    currentHomeData.coming_soon.items,
    currentGenreName,
    isNewGenreSelected,
    t,
  ]);

  // carousel data - only for specific genre
  const comingSoonCarouselData = useMemo(
    () =>
      genreBasedData.map((show: Show) => {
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
          key: "latest",
          title: t("home_screen.latest_releases"),
          data: currentHomeData.latest_releases.items,
          pagination: currentHomeData.latest_releases.pagination,
          variant: "enhanced" as const, // Enhanced card style with gradient and play icon
        },
        // Coming Soon section - now available in all genres with enhanced popularity scoring
        {
          key: "soon",
          title: t("home_screen.coming_soon"),
          data: currentHomeData.coming_soon.items,
          pagination: currentHomeData.coming_soon.pagination,
          variant: "comingSoon" as const,
        },
        {
          key: "like",
          title: t("home_screen.you_might_like"),
          data: currentHomeData.you_might_like.items,
          pagination: currentHomeData.you_might_like.pagination,
          variant: "wide" as const,
        },
      ].filter((section) => section.data && section.data.length > 0),
    [currentHomeData, t]
  );

  const goToSearch = useCallback(() => {
    logUserInteraction("tap", "search_button", "button");
    navigation.navigate("Search");
  }, [navigation]);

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

  // Helper function to show popup
  const showPopup = useCallback((config: typeof popupConfig) => {
    setPopupConfig(config);
    setPopupVisible(true);
  }, []);

  // Helper function to hide popup
  const hidePopup = useCallback(() => {
    setPopupVisible(false);
  }, []);

  // Reserve API call from drawer
  const reserveShow = useCallback(async () => {
    if (!selectedShow) return;
    try {
      await reserveShowApi(selectedShow.id);
      setDrawerVisible(false);
      showPopup({
        title: t("home_screen.reserved_alert_title"),
        message: t("home_screen.reserved_alert_message"),
        confirmButtonText: t("common.ok"),
        cancelButtonText: "",
        onConfirm: hidePopup,
      });
    } catch (e) {
      showPopup({
        title: t("home_screen.reserve_failed_alert_title"),
        message: t("home_screen.reserve_failed_alert_message"),
        confirmButtonText: t("common.ok"),
        cancelButtonText: "",
        onConfirm: hidePopup,
      });
    }
  }, [selectedShow, t, showPopup, hidePopup]);

  const handleWatchTrailer = useCallback(() => {
    // Implement trailer navigation if available
    if (selectedShow) {
      // Example: navigation.navigate('TrailerScreen', { showId: selectedShow.id });
      showPopup({
        title: t("home_screen.watch_trailer_alert_title"),
        message: t("home_screen.watch_trailer_alert_message"),
        confirmButtonText: t("common.ok"),
        cancelButtonText: "",
        onConfirm: hidePopup,
      });
    }
  }, [selectedShow, t, showPopup, hidePopup]);

  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<Section>) => (
      <Row
        title={item.title}
        data={item.data}
        variant={item.variant}
        pagination={item.pagination}
        onLoadMore={() => loadMoreForSection(item.key)}
        isLoading={sectionLoading[item.key] || false}
        onPressCard={(show) => {
          // Track engagement analytics for show card interaction
          logUserInteraction("tap", `show_card_${show.id}`, "card", {
            show_id: show.id,
            show_title: show.title,
            section: item.key,
            section_title: item.title,
          });

          logContentInteraction(
            "show_click_from_home",
            show.id.toString(),
            "show",
            {
              section: item.key,
              section_title: item.title,
            }
          );

          // Navigate with first episode if available (for immediate player display)
          const firstEpisodeId = show.episodes?.[0]?.id;
          navigation.navigate("VideoFeedScreen", {
            showId: show.id,
            ...(firstEpisodeId && { episodeId: firstEpisodeId }),
          });
        }}
        onReservePress={handleReservePress}
      />
    ),
    [
      navigation,
      handleReservePress,
      loadMoreForSection,
      sectionLoading,
      isNewGenreSelected,
    ]
  );

  const renderListHeader = useCallback(() => {
    return (
      <View>
        {/* Continue Watching Section - available in all genres */}
        <ContinueWatchingSection
          key="home-continue-watching"
          onSeriesPress={(showId, episodeId) => {
            // Navigate to video feed screen for the resume episode
            navigation.navigate("VideoFeedScreen", {
              showId,
              episodeId,
            });
          }}
          displayMode="carousel"
          limit={6}
          genreFilter={!isNewGenreSelected ? currentGenreName : undefined}
        />

        {/* Watch it Again Section - available in all genres */}
        <WatchAgainSection
          key="home-watch-again"
          onSeriesPress={(showId: number, episodeId: number) => {
            // Navigate to video feed screen to restart the series
            navigation.navigate("VideoFeedScreen", {
              showId,
              episodeId,
            });
          }}
          displayMode="carousel"
          limit={6}
          genreFilter={!isNewGenreSelected ? currentGenreName : undefined}
        />

        {/* Coming Soon Carousel - only show for specific genres */}
        {comingSoonCarouselData.length > 0 && !isNewGenreSelected && (
          <ComingSoonCarousel
            data={comingSoonCarouselData}
            onReservePress={handleReservePress}
          />
        )}
      </View>
    );
  }, [
    comingSoonCarouselData,
    isNewGenreSelected,
    handleReservePress,
    navigation,
  ]);

  // Show error fallback if critical data failed to load
  if (hasError && error && sections.length === 0) {
    return (
      <View style={styles.container}>
        <Topbar
          onPressSearch={goToSearch}
          onPressCoinPurchase={handleCoinPurchase}
        />
        <NetworkErrorFallback
          error={error}
          onRetry={() => {
            clearError();
            // Trigger re-fetch by reloading current genre data
            loadHomeDataForGenre(activeGenreIndex);
          }}
          isRetrying={false}
        />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <Topbar
          onPressSearch={goToSearch}
          onPressCoinPurchase={handleCoinPurchase}
        />
        <GenreTabs
          genres={genres}
          active={currentGenreName}
          onChange={(newGenre) => {
            console.log("Tab clicked - newGenre:", newGenre);
            const newIndex = genres.indexOf(newGenre);
            console.log("Tab clicked - newIndex:", newIndex);
            if (newIndex !== -1) {
              setActiveGenreIndex(newIndex);
            }
          }}
        />
        <SwipableGenreContainer
          genres={genres}
          activeGenreIndex={activeGenreIndex}
          onGenreChange={(genreIndex) => {
            console.log(
              "HomeScreen onGenreChange called with index:",
              genreIndex,
              "Genre:",
              genres[genreIndex]
            );
            setActiveGenreIndex(genreIndex);
            loadHomeDataForGenre(genreIndex);
          }}
        >
          {(genre, index) => (
            <FlatList
              key={`genre-${index}`}
              data={index === activeGenreIndex ? sections : []}
              renderItem={renderRow}
              keyExtractor={(s) => `${index}-${s.key}`}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                index === activeGenreIndex ? renderListHeader : null
              }
              scrollEnabled={index === activeGenreIndex}
              style={{ flex: 1 }}
              directionalLockEnabled={true}
              horizontal={false}
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
          )}
        </SwipableGenreContainer>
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
              t("home_screen.purchase_successful_toast_message"),
              t("home_screen.purchase_successful_toast_sub_message", {
                coinAmount,
                currencySymbol,
                price,
              })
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

        {/* Styled Popup for Reservations */}
        <StyledReservedPopup
          isVisible={popupVisible}
          title={popupConfig.title}
          message={popupConfig.message}
          confirmButtonText={popupConfig.confirmButtonText}
          cancelButtonText={popupConfig.cancelButtonText}
          onConfirm={popupConfig.onConfirm}
          onCancel={hidePopup}
        />
      </View>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { paddingBottom: 24 },
});

export default HomeScreen;
