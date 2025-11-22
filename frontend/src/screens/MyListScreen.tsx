import React, { useEffect, useMemo, useState, useCallback } from "react";

import {
  View,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Pressable,
  Image,
  BackHandler,
  Platform,
  ScrollView,
  RefreshControl,
} from "react-native";

import GlobalText from "../components/common/GlobalText";

import * as Haptics from "expo-haptics";

import { typography } from "../theme/typography";

import RemoveIcon from "@assets/MyList/dustBin.svg";

import MenuIcon from "@assets/MyList/MultiselectIcon.svg";

import CircleTickIcon from "@assets/MyList/CircleTickIcon.svg";

import UnTickIcon from "@assets/MyList/CircleUncheckIcon.svg";

import RightArrowIcon from "@assets/videoPlayer/RightFullArrowIcon.svg";

import WatchHistoryEmptyIcon from "@assets/MyList/watchHistory.svg";

import ReservedEmptyIcon from "@assets/MyList/ReservedEmpty.svg";

import FollowingIllustration from "@assets/emptyStates/followingIllustration.svg";

import { LinearGradient } from "expo-linear-gradient";

import {
  deleteReservedShows,
  getMyListEpisodes,
  getReservedShows,
  removeEpisodesFromMyList,
  getWatchHistory,
  deleteWatchHistory,
} from "api/mylist";

import { useNavigation } from "@react-navigation/native";

import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";

import { useTranslation } from "react-i18next";

import { useErrorHandling } from "../hooks/useErrorHandling";

import {
  scaleSize,
  scaleFontSize,
  getResponsiveSpacing,
} from "../utils/responsiveUtils";

import { trackEvent, trackScreenView } from "@/services/posthog";
import TrendingSection from "../components/myList/TrendingSection";

type TabKey = "following" | "history" | "reserved";

type FollowingItem = {
  id: number;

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
  id: number;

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
  id: number;

  show: {
    id: number;

    title: string;

    thumbnail?: string | null;

    genre?: { name?: string } | null;

    is_coming_soon?: boolean;
  };

  created_at: string;
};

type TrendingShow = {
  id: number;

  title: string;

  thumbnail?: string | null;

  genre?: { name?: string } | null;

  is_coming_soon?: boolean;
};

const Tab = createMaterialTopTabNavigator<{
  following: undefined;

  history: undefined;

  reserved: undefined;
}>();

const SkeletonItem = () => (
  <View style={styles.row}>
    <View style={[styles.poster, styles.skeletonPoster]} />
    <View style={{ flex: 1 }}>
      <View style={[styles.skeletonLine, { width: "70%" }]} />
      <View
        style={[styles.skeletonLine, { width: "50%", marginTop: scaleSize(8) }]}
      />
      <View
        style={[styles.skeletonLine, { width: "40%", marginTop: scaleSize(4) }]}
      />
    </View>
  </View>
);

const SkeletonLoader = ({ count = 5 }: { count?: number }) => (
  <View
    style={{
      paddingHorizontal: scaleSize(16),
      paddingTop: scaleSize(8),
      backgroundColor: "#0F0F0F",
      flex: 1,
    }}
  >
    {Array.from({ length: count }).map((_, index) => (
      <View key={index}>
        <SkeletonItem />
        {index < count - 1 && <View style={{ height: scaleSize(35) }} />}
      </View>
    ))}
  </View>
);

const EmptyState = ({
  icon: IconComponent,
  title,
  onDiscoverMore,
  emptyStateType,
}: {
  icon: React.ComponentType<any>;
  title: string;
  onDiscoverMore: () => void;
  emptyStateType: TabKey;
}) => {
  const handleDiscoverMore = async () => {
    try {
      await trackEvent("discover_more_clicked", {
        source: "my_list_empty_state",
        empty_state_type: emptyStateType,
        platform: Platform.OS,
      });
      onDiscoverMore();
    } catch (error) {
      console.error("Failed to track discover more click:", error);
      onDiscoverMore(); // Still navigate even if tracking fails
    }
  };

  return (
    <View style={styles.emptyStateContainer}>
      <View style={styles.emptyStateIcon}>
        <IconComponent width={scaleSize(150)} height={scaleSize(150)} />
      </View>
      <GlobalText style={styles.emptyStateTitle}>{title}</GlobalText>
      <TouchableOpacity
        style={styles.discoverMoreButton}
        onPress={handleDiscoverMore}
        activeOpacity={0.7}
      >
        <LinearGradient
          colors={["#CF2E4E", "#FF6B35"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.discoverMoreGradient}
        >
          <GlobalText style={styles.discoverMoreText}>Discover More</GlobalText>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

export default function MyListScreen() {
  const navigation = useNavigation<any>();

  const { t } = useTranslation();

  const { handleError } = useErrorHandling("MyListScreen");

  const [tabKey, setTabKey] = useState<TabKey>("following");

  const [following, setFollowing] = useState<FollowingItem[]>([]);

  const [loadingFollowing, setLoadingFollowing] = useState(false);

  const [trending, setTrending] = useState<TrendingShow[]>([]);

  const [reserved, setReserved] = useState<ReservationItem[]>([]);

  const [loadingReserved, setLoadingReserved] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [loadingHistory, setLoadingHistory] = useState(false);

  const [historyPage, setHistoryPage] = useState(1);

  const [historyHasNext, setHistoryHasNext] = useState(false);

  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);

  const [isChoosing, setChoosing] = useState(false);

  const [selectedEpisodes, setSelectedEpisodes] = useState<number[]>([]);

  const [selectedShows, setSelectedShows] = useState<number[]>([]);

  const [selectedHistory, setSelectedHistory] = useState<number[]>([]);

  const [showConfirm, setShowConfirm] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  // Track measured widths of tab labels to size underline exactly to text
  const [tabLabelWidths, setTabLabelWidths] = useState<{
    [key: string]: number;
  }>({});

  useEffect(() => {
    trackScreenView("MyList", {
      active_tab: tabKey,

      following_count: following.length,

      history_count: history.length,

      reserved_count: reserved.length,

      trending_count: trending.length,

      platform: Platform.OS,
    });
  }, [
    tabKey,
    following.length,
    history.length,
    reserved.length,
    trending.length,
  ]);

  const fetchFollowing = useCallback(async () => {
    setLoadingFollowing(true);

    try {
      const res = await getMyListEpisodes();

      // Handle new API response structure with following and trending
      if (res.data && typeof res.data === "object") {
        setFollowing(res.data.following || []);
        setTrending(res.data.trending || []);
      } else {
        // Fallback for old API response structure
        setFollowing(res.data || []);
        setTrending([]);
      }
    } catch (error) {
      handleError(error, "fetchFollowing", {
        showAlert: true,

        fallbackMessage: t("my_list_screen.failed_to_load_saved_episodes"),
      });
    } finally {
      setLoadingFollowing(false);
    }
  }, [handleError, t]);

  const fetchReserved = useCallback(async () => {
    setLoadingReserved(true);

    try {
      const res = await getReservedShows();

      setReserved(res.data || []);
    } catch (error) {
      handleError(error, "fetchReserved", {
        showAlert: true,

        fallbackMessage: t("my_list_screen.failed_to_load_reservations"),
      });
    } finally {
      setLoadingReserved(false);
    }
  }, [handleError, t]);

  const fetchHistory = useCallback(
    async (page: number = 1) => {
      if (page === 1) {
        setLoadingHistory(true);

        setHistory([]);

        setHistoryPage(1);
      } else {
        setLoadingMoreHistory(true);
      }

      try {
        const res = await getWatchHistory(page);

        const newHistory = res.data?.history || [];

        const pagination = res.data?.pagination;

        if (page === 1) {
          setHistory(newHistory);
        } else {
          setHistory((prev) => [...prev, ...newHistory]);
        }

        setHistoryHasNext(!!pagination?.has_next);

        setHistoryPage(page);
      } catch (error) {
        handleError(error, "fetchHistory", {
          showAlert: page === 1,

          fallbackMessage: t("my_list_screen.failed_to_load_history"),

          retryCallback: page === 1 ? () => fetchHistory(1) : undefined,
        });

        if (page === 1) {
          setHistory([]);
        }
      } finally {
        setLoadingHistory(false);

        setLoadingMoreHistory(false);
      }
    },

    [handleError, t]
  );

  const loadMoreHistory = useCallback(() => {
    if (!loadingMoreHistory && !loadingHistory && historyHasNext) {
      fetchHistory(historyPage + 1);
    }
  }, [
    historyPage,
    historyHasNext,
    loadingMoreHistory,
    loadingHistory,
    fetchHistory,
  ]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);

    try {
      if (tabKey === "following") {
        await fetchFollowing();
      } else if (tabKey === "reserved") {
        await fetchReserved();
      } else {
        await fetchHistory(1);
      }
    } catch {
      // no extra handling, each fetch handles errors
    } finally {
      setRefreshing(false);
    }
  }, [tabKey, fetchFollowing, fetchReserved, fetchHistory]);

  useEffect(() => {
    if (tabKey === "following") {
      fetchFollowing();
    } else if (tabKey === "reserved") {
      fetchReserved();
    } else {
      fetchHistory(1);
    }
  }, [tabKey, fetchFollowing, fetchReserved, fetchHistory]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",

      () => {
        if (isChoosing) {
          exitChoose();

          return true;
        }

        return false;
      }
    );

    return () => backHandler.remove();
  }, [isChoosing]);

  const toggleSelect = (id: number) => {
    if (tabKey === "following") {
      setSelectedEpisodes((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else if (tabKey === "reserved") {
      setSelectedShows((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else {
      setSelectedHistory((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  };

  const enterChoose = () => {
    setChoosing(true);

    setSelectedEpisodes([]);

    setSelectedShows([]);

    setSelectedHistory([]);

    navigation.setOptions({
      tabBarStyle: { display: "none" },
    });
  };

  const exitChoose = () => {
    setChoosing(false);

    setSelectedEpisodes([]);

    setSelectedShows([]);

    setSelectedHistory([]);

    navigation.setOptions({
      tabBarStyle: {
        height: scaleSize(70),

        paddingBottom: getResponsiveSpacing(8),

        paddingTop: getResponsiveSpacing(4),

        backgroundColor: "black",

        borderBlockStartColor: "black",

        display: "flex",
      },
    });
  };

  const onRemoveConfirmed = async () => {
    try {
      if (tabKey === "following") {
        if (!selectedEpisodes.length) return;

        await removeEpisodesFromMyList(selectedEpisodes);

        await trackEvent("episodes_removed_from_mylist", {
          count: selectedEpisodes.length,

          episode_ids: selectedEpisodes,

          platform: Platform.OS,
        });

        await fetchFollowing();
      } else if (tabKey === "reserved") {
        if (!selectedShows.length) return;

        await deleteReservedShows(selectedShows);

        await trackEvent("shows_removed_from_reserved", {
          count: selectedShows.length,

          show_ids: selectedShows,

          platform: Platform.OS,
        });

        await fetchReserved();
      } else {
        if (!selectedHistory.length) return;

        await deleteWatchHistory(selectedHistory);

        await trackEvent("watch_history_deleted", {
          count: selectedHistory.length,

          platform: Platform.OS,
        });

        await fetchHistory(1);
      }

      setShowConfirm(false);

      exitChoose();
    } catch (error) {
      handleError(error, "removeItems", {
        showAlert: true,

        fallbackMessage:
          t("my_list_screen.failed_to_remove_items") ||
          "Failed to remove items",

        retryCallback: onRemoveConfirmed,
      });
    }
  };

  const removeDisabled = () => {
    if (!isChoosing) return true;

    if (tabKey === "following") {
      return selectedEpisodes.length === 0;
    } else if (tabKey === "reserved") {
      return selectedShows.length === 0;
    } else {
      return selectedHistory.length === 0;
    }
  };

  const navigateToHome = () => {
    // Track empty state interaction
    trackEvent("my_list_empty_explore_clicked", {
      tab: "following",
      trending_count: trending.length,
    }).catch(console.error);

    navigation.navigate("Home");
  };

  const renderFollowingItem = ({ item }: { item: FollowingItem }) => {
    const ep = item.episode;

    const inChoose = isChoosing;

    const isChecked = selectedEpisodes.includes(ep.id);

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(ep.id);
          } else {
            const showId = ep.show?.id;

            if (showId) {
              navigation.navigate("VideoFeedScreen", {
                showId,

                episodeId: ep.id,
              });
            }
          }
        }}
        onLongPress={() => {
          if (!inChoose) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

            enterChoose();

            setTimeout(() => {
              toggleSelect(ep.id);
            }, 100);
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(ep.id)}>
            {isChecked ? (
              <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            ) : (
              <UnTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            )}
          </TouchableOpacity>
        )}

        <View style={styles.poster}>
          <Image
            source={{ uri: ep.show?.thumbnail || "" }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1 }}>
          <GlobalText style={[typography.bodyText]}>
            {ep.show?.title ?? t("my_list_screen.untitled_show")}
          </GlobalText>

          <GlobalText style={[typography.bodyText, styles.genre]}>
            {ep.title
              ? `${t("my_list_screen.ep_prefix")}${ep.episode_number}: ${
                  ep.title
                }`
              : `${t("my_list_screen.ep_prefix")}${ep.episode_number}`}
          </GlobalText>

          <GlobalText style={[typography.bodyText, styles.ep]}>
            {ep.show?.genre?.name || "—"}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderHistoryItem = ({ item }: { item: HistoryItem }) => {
    const ep = item.episode;

    const inChoose = isChoosing;

    const isChecked = selectedHistory.includes(item.id);

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(item.id);
          } else {
            const showId = ep.show?.id;

            if (showId) {
              navigation.navigate("VideoFeedScreen", {
                showId,

                episodeId: ep.id,
              });
            }
          }
        }}
        onLongPress={() => {
          if (!inChoose) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

            enterChoose();

            setTimeout(() => {
              toggleSelect(item.id);
            }, 100);
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(item.id)}>
            {isChecked ? (
              <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            ) : (
              <UnTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            )}
          </TouchableOpacity>
        )}

        <View style={styles.poster}>
          <Image
            source={{ uri: ep.show?.thumbnail || "" }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={{ flex: 1 }}>
          <GlobalText style={[typography.bodyText]}>
            {ep.show?.title ?? t("my_list_screen.untitled_show")}
          </GlobalText>

          <GlobalText style={[typography.bodyText, styles.genre]}>
            {ep.title
              ? `${t("my_list_screen.ep_prefix")}${ep.episode_number}: ${
                  ep.title
                }`
              : `${t("my_list_screen.ep_prefix")}${ep.episode_number}`}
          </GlobalText>

          <GlobalText style={[typography.bodyText, styles.ep]}>
            {ep.show?.genre?.name || "—"}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderReservedItem = ({ item }: { item: ReservationItem }) => {
    const show = item.show;

    const inChoose = isChoosing;

    const isChecked = selectedShows.includes(item.id);

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(item.id);
          } else {
            if (show?.id && !show.is_coming_soon) {
              navigation.navigate("VideoFeedScreen", { showId: show.id });
            }
          }
        }}
        onLongPress={() => {
          if (!inChoose) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

            enterChoose();

            setTimeout(() => {
              toggleSelect(item.id);
            }, 100);
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(item.id)}>
            {isChecked ? (
              <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            ) : (
              <UnTickIcon width={scaleSize(22)} height={scaleSize(22)} />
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
          <GlobalText style={[typography.bodyText]}>
            {show?.title ?? t("my_list_screen.untitled_show")}
          </GlobalText>

          <GlobalText style={[typography.bodyText, styles.genre]}>
            {show?.genre?.name || "—"}
          </GlobalText>

          {show?.is_coming_soon ? (
            <GlobalText
              style={[
                typography.bodyText,
                { color: "#929596", marginTop: scaleSize(10) },
              ]}
            >
              {t("my_list_screen.coming_soon")}
            </GlobalText>
          ) : (
            <View
              style={[
                styles.onlineContainer,
                { flexDirection: "row", alignItems: "center" },
              ]}
            >
              <GlobalText style={[typography.bodyText, { color: "#929596" }]}>
                {t("my_list_screen.online_watch_now")}
              </GlobalText>

              <RightArrowIcon
                width={scaleSize(14)}
                height={scaleSize(14)}
                fill="#929596"
              />
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const FollowingTab = () => {
    // Initial load skeleton (no data yet)
    if (loadingFollowing && following.length === 0) {
      return <SkeletonLoader count={6} />;
    }

    // Refresh state skeleton (hide existing items while refreshing)
    if (refreshing && tabKey === "following") {
      return (
        <SkeletonLoader count={Math.min(Math.max(following.length, 3), 6)} />
      );
    }

    // Empty state with trending shows
    if (following.length === 0) {
      // Track empty state view
      React.useEffect(() => {
        trackEvent("my_list_empty_state_shown", {
          tab: "following",
          trending_count: trending.length,
        }).catch(console.error);
      }, []);

      return (
        <ScrollView
          style={{ backgroundColor: "#0F0F0F", flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <View style={styles.emptyStateContainer}>
            <FollowingIllustration
              width={scaleSize(150)}
              height={scaleSize(150)}
            />
            <GlobalText style={styles.emptyStateTitle}>
              {t("my_list_screen.empty_state_title")}
            </GlobalText>
            <TouchableOpacity
              style={styles.exploreButtonContainer}
              onPress={navigateToHome}
            >
              <LinearGradient
                colors={["#CF2E4E", "#FF6B35"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.exploreButton}
              >
                <GlobalText style={styles.exploreButtonText}>
                  {t("my_list_screen.explore_more_button")}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {trending.length > 0 && (
            <TrendingSection
              title={t("my_list_screen.most_trending_title")}
              data={trending}
              onPressCard={(show) => {
                trackEvent("trending_show_clicked", {
                  show_id: show.id,
                  show_title: show.title,
                  genre: show.genre?.name || "Unknown",
                  from_screen: "my_list_following_empty_state",
                }).catch(console.error);

                navigation.navigate("VideoFeedScreen", { showId: show.id });
              }}
            />
          )}
        </ScrollView>
      );
    }

    return (
      <FlatList
        data={following}
        keyExtractor={(i) => `episode:${i.episode.id}`}
        renderItem={renderFollowingItem}
        ItemSeparatorComponent={() => (
          <View style={{ height: scaleSize(35) }} />
        )}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: "#0F0F0F" }}
        refreshing={false} // we replace list during refresh, so disable spinner
        onRefresh={onRefresh}
        ListFooterComponent={
          <View
            style={{ alignItems: "center", paddingVertical: scaleSize(24) }}
          >
            <GlobalText style={[typography.bodyText, { color: "#5C5C5C" }]}>
              {t("my_list_screen.no_more_content")}
            </GlobalText>
          </View>
        }
      />
    );
  };

  const HistoryTab = () => {
    if (loadingHistory && history.length === 0) {
      return <SkeletonLoader count={6} />;
    }

    if (refreshing && tabKey === "history") {
      return (
        <SkeletonLoader count={Math.min(Math.max(history.length, 3), 6)} />
      );
    }

    // Empty state
    if (!loadingHistory && history.length === 0) {
      // Track empty state view
      React.useEffect(() => {
        (async () => {
          try {
            await trackEvent("empty_state_viewed", {
              screen: "MyList",
              tab: "history",
              platform: Platform.OS,
            });
          } catch (error) {
            console.error("Failed to track empty state view:", error);
          }
        })();
      }, []);

      return (
        <ScrollView
          style={{ backgroundColor: "#0F0F0F", flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <View style={styles.emptyStateContainer}>
            <WatchHistoryEmptyIcon
              width={scaleSize(150)}
              height={scaleSize(150)}
            />
            <GlobalText style={styles.emptyStateTitle}>
              No watch history found
            </GlobalText>
            <TouchableOpacity
              style={styles.exploreButtonContainer}
              onPress={() => navigation.navigate("Home")}
            >
              <LinearGradient
                colors={["#CF2E4E", "#FF6B35"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.exploreButton}
              >
                <GlobalText style={styles.exploreButtonText}>
                  {t("my_list_screen.explore_more_button")}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        data={history}
        keyExtractor={(i) => `history:${i.id}-${i.watched_at}`}
        renderItem={renderHistoryItem}
        ItemSeparatorComponent={() => (
          <View style={{ height: scaleSize(35) }} />
        )}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: "#0F0F0F" }}
        refreshing={false}
        onRefresh={onRefresh}
        onEndReached={loadMoreHistory}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          <View
            style={{ alignItems: "center", paddingVertical: scaleSize(24) }}
          >
            <GlobalText style={[typography.bodyText, { color: "#5C5C5C" }]}>
              {t("my_list_screen.no_more_content")}
            </GlobalText>
          </View>
        }
      />
    );
  };

  const ReservedTab = () => {
    if (loadingReserved && reserved.length === 0) {
      return <SkeletonLoader count={6} />;
    }

    if (refreshing && tabKey === "reserved") {
      return (
        <SkeletonLoader count={Math.min(Math.max(reserved.length, 3), 6)} />
      );
    }

    // Empty state
    if (!loadingReserved && reserved.length === 0) {
      // Track empty state view
      React.useEffect(() => {
        (async () => {
          try {
            await trackEvent("empty_state_viewed", {
              screen: "MyList",
              tab: "reserved",
              platform: Platform.OS,
            });
          } catch (error) {
            console.error("Failed to track empty state view:", error);
          }
        })();
      }, []);

      return (
        <ScrollView
          style={{ backgroundColor: "#0F0F0F", flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <View style={styles.emptyStateContainer}>
            <ReservedEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
            <GlobalText style={styles.emptyStateTitle}>
              No upcoming videos reserved
            </GlobalText>
            <TouchableOpacity
              style={styles.exploreButtonContainer}
              onPress={() => navigation.navigate("Home")}
            >
              <LinearGradient
                colors={["#CF2E4E", "#FF6B35"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.exploreButton}
              >
                <GlobalText style={styles.exploreButtonText}>
                  {t("my_list_screen.explore_more_button")}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        data={reserved}
        keyExtractor={(i) => `reservation:${i.id}`}
        renderItem={renderReservedItem}
        ItemSeparatorComponent={() => (
          <View style={{ height: scaleSize(35) }} />
        )}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: "#0F0F0F" }}
        refreshing={false}
        onRefresh={onRefresh}
        ListFooterComponent={
          <View
            style={{ alignItems: "center", paddingVertical: scaleSize(24) }}
          >
            <GlobalText style={[typography.bodyText, { color: "#5C5C5C" }]}>
              {t("my_list_screen.no_more_content")}
            </GlobalText>
          </View>
        }
      />
    );
  };

  const renderHeader = () => {
    if (isChoosing) {
      return (
        <View style={styles.header}>
          <GlobalText
            style={[typography.heading2, { textAlign: "center", flex: 1 }]}
          >
            {t("my_list_screen.choose_header")}
          </GlobalText>

          <TouchableOpacity
            style={{ position: "absolute", right: 16 }}
            onPress={exitChoose}
          >
            <GlobalText style={typography.heading2}>
              {t("my_list_screen.cancel_button")}
            </GlobalText>
          </TouchableOpacity>
        </View>
      );
    }

    return null;
  };

  return (
    <View style={styles.container}>
      {renderHeader()}

      <Tab.Navigator
        initialRouteName="following"
        screenOptions={{
          swipeEnabled: !isChoosing,

          tabBarIndicatorStyle: {
            backgroundColor: "#CF2E4E",
            height: 3,
            borderRadius: 1.5,
          },

          tabBarStyle: {
            backgroundColor: "#0F0F0F",
            paddingRight: scaleSize(16),
          },

          tabBarLabelStyle: {
            fontSize: scaleFontSize(14),
            color: "#fff",
            textTransform: "none",
          },

          tabBarItemStyle: {
            width: "auto",
          },
        }}
        tabBar={(props) => (
          <View
            style={{
              backgroundColor: "#0F0F0F",
              flexDirection: "row",
              alignItems: "flex-start",
              marginBottom: scaleSize(24),
              display: isChoosing ? "none" : "flex",
            }}
          >
            <View style={{ flex: 1 }}>
              {/* Default tab bar */}
              <View
                style={{
                  flexDirection: "row",
                  backgroundColor: "#0f0f0f",
                  paddingBottom: scaleSize(4),
                }}
              >
                {props.state.routes.map((route, index) => {
                  const isFocused = props.state.index === index;
                  const onPress = () => {
                    const event = props.navigation.emit({
                      type: "tabPress",
                      target: route.key,
                      canPreventDefault: true,
                    });

                    if (!isFocused && !event.defaultPrevented) {
                      props.navigation.navigate(route.name);
                    }
                  };

                  let label;
                  if (route.name === "following") {
                    label = t("my_list_screen.following_tab");
                  } else if (route.name === "history") {
                    label = t("my_list_screen.watch_history_tab");
                  } else {
                    label = t("my_list_screen.reserved_tab");
                  }

                  return (
                    <TouchableOpacity
                      key={route.key}
                      onPress={onPress}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        paddingVertical: scaleSize(12),
                        paddingHorizontal: scaleSize(8),
                      }}
                    >
                      <GlobalText
                        style={{
                          fontSize: scaleFontSize(14),
                          fontWeight: "600",
                          color: isFocused ? "#fff" : "#929596",
                          textTransform: "none",
                          textAlign: "center",
                        }}
                        numberOfLines={1}
                        minimumFontScale={0.5}
                        onLayout={(e) => {
                          const w = e.nativeEvent.layout.width;
                          // Store width keyed by route.key; update only if different to avoid loops
                          setTabLabelWidths((prev) =>
                            prev[route.key] === w
                              ? prev
                              : { ...prev, [route.key]: w }
                          );
                        }}
                      >
                        {label}
                      </GlobalText>
                      {isFocused && (
                        <View
                          style={{
                            position: "absolute",
                            bottom: 0,
                            height: 3,
                            backgroundColor: "#CF2E4E",
                            borderRadius: 1.5,
                            // Use measured text width; fallback to 0 until measured
                            width: tabLabelWidths[route.key] || 0,
                          }}
                        />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Menu button inline with tabs */}
            <TouchableOpacity
              style={{
                padding: scaleSize(12),
                justifyContent: "center",
                alignItems: "center",
              }}
              onPress={enterChoose}
              activeOpacity={0.7}
            >
              <MenuIcon height={scaleSize(22)} width={scaleSize(22)} />
            </TouchableOpacity>
          </View>
        )}
        screenListeners={{
          state: (e) => {
            const route = e.data.state.routes[e.data.state.index];

            const newKey = route.name as TabKey;

            if (newKey !== tabKey) {
              setTabKey(newKey);
            }
          },
        }}
      >
        <Tab.Screen
          name="following"
          component={FollowingTab}
          options={{ tabBarLabel: t("my_list_screen.following_tab") }}
        />

        <Tab.Screen
          name="history"
          component={HistoryTab}
          options={{ tabBarLabel: t("my_list_screen.watch_history_tab") }}
        />

        <Tab.Screen
          name="reserved"
          component={ReservedTab}
          options={{ tabBarLabel: t("my_list_screen.reserved_tab") }}
        />
      </Tab.Navigator>

      {isChoosing && !removeDisabled() && (
        <View style={styles.removeBarWrap}>
          <TouchableOpacity
            style={styles.removeBarBtn}
            onPress={() => setShowConfirm(true)}
          >
            <RemoveIcon
              width={scaleSize(24)}
              height={scaleSize(20)}
              fill="#fff"
            />

            <GlobalText style={typography.bodyText}>
              {t("my_list_screen.remove_button")}
            </GlobalText>
          </TouchableOpacity>
        </View>
      )}

      <Modal visible={showConfirm} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <GlobalText style={[typography.heading2, styles.modalTitle]}>
              {t("my_list_screen.remove_videos_modal_title")}
            </GlobalText>

            <GlobalText style={[typography.bodyText, styles.modalBody]}>
              {t("my_list_screen.remove_videos_modal_body")}
            </GlobalText>

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setShowConfirm(false)}
              >
                <GlobalText style={[typography.bodyText, styles.cancelText]}>
                  {t("my_list_screen.cancel_button")}
                </GlobalText>
              </Pressable>

              <Pressable onPress={onRemoveConfirmed}>
                <LinearGradient
                  colors={["#FF9500", "#CF2E4E"]}
                  start={{ x: 1.5, y: 0.5 }}
                  end={{ x: 0, y: 0 }}
                  style={styles.confirmBtn}
                >
                  <GlobalText style={[typography.bodyText, styles.confirmText]}>
                    {t("my_list_screen.remove_button")}
                  </GlobalText>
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
  container: { flex: 1, backgroundColor: "#0F0F0F" },

  header: {
    paddingTop: scaleSize(12),

    paddingHorizontal: scaleSize(16),

    paddingBottom: scaleSize(8),

    flexDirection: "row",

    alignItems: "center",

    justifyContent: "space-between",
  },

  row: { flexDirection: "row", gap: scaleSize(12), alignItems: "center" },

  poster: {
    width: scaleSize(58),

    height: scaleSize(78),

    borderRadius: scaleSize(8),

    backgroundColor: "#202020",

    alignItems: "center",

    justifyContent: "center",
  },

  genre: { color: "#929596", marginTop: scaleSize(2) },

  ep: { color: "#929596", marginTop: scaleSize(4) },

  removeBarWrap: {
    position: "absolute",

    right: scaleSize(16),

    bottom: scaleSize(100),
  },

  removeBarBtn: {
    flexDirection: "row",

    alignItems: "center",

    gap: scaleSize(6),

    paddingVertical: scaleSize(12),

    paddingHorizontal: scaleSize(14),

    borderColor: "#2a2a2a",
  },

  onlineContainer: {
    flexDirection: "row",

    alignItems: "center",

    justifyContent: "center",

    gap: scaleSize(4),

    backgroundColor: "#2D2D2D",

    borderRadius: scaleSize(15),

    alignSelf: "flex-start",

    paddingHorizontal: scaleSize(6),

    paddingVertical: scaleSize(4),

    marginTop: scaleSize(10),
  },

  modalBackdrop: {
    flex: 1,

    backgroundColor: "rgba(0,0,0,0.6)",

    alignItems: "center",

    justifyContent: "center",

    padding: scaleSize(24),
  },

  modalCard: {
    width: "100%",

    backgroundColor: "#151515",

    borderRadius: scaleSize(14),

    padding: scaleSize(20),

    borderWidth: 1,

    borderColor: "#2b2b2b",
  },

  modalTitle: { textAlign: "center" },

  modalBody: {
    color: "#929596",

    marginTop: scaleSize(8),

    lineHeight: scaleSize(20),

    textAlign: "center",
  },

  modalActions: {
    marginTop: scaleSize(20),

    flexDirection: "row",

    justifyContent: "center",

    gap: scaleSize(12),
  },

  cancelBtn: {
    paddingVertical: scaleSize(10),

    paddingHorizontal: scaleSize(22),

    borderRadius: scaleSize(30),

    borderWidth: 1,

    borderColor: "#CF2E4E",

    alignItems: "center",
  },

  confirmBtn: {
    paddingVertical: scaleSize(10),

    paddingHorizontal: scaleSize(22),

    borderRadius: scaleSize(30),

    alignItems: "center",
  },

  cancelText: { color: "#CF2E4E" },

  confirmText: { color: "white" },

  image: { width: "100%", height: "100%", borderRadius: scaleSize(8) },

  skeletonPoster: {
    backgroundColor: "#2A2A2A",
  },

  skeletonLine: {
    height: scaleSize(16),
    backgroundColor: "#2A2A2A",
    borderRadius: scaleSize(4),
  },

  emptyStateContainer: {
    alignItems: "center",
    paddingHorizontal: scaleSize(40),
    paddingVertical: scaleSize(60),
  },

  emptyStateIcon: {
    marginBottom: scaleSize(24),
    opacity: 0.8,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyStateTitle: {
    fontSize: scaleFontSize(18),
    fontWeight: "400",
    color: "#CCCCCC",
    textAlign: "center",
    marginBottom: scaleSize(32),
  },

  discoverMoreButton: {
    borderRadius: scaleSize(25),
    overflow: "hidden",
  },

  discoverMoreGradient: {
    paddingVertical: scaleSize(12),
    paddingHorizontal: scaleSize(24),
    alignItems: "center",
    justifyContent: "center",
  },

  discoverMoreText: {
    color: "white",
    fontSize: scaleFontSize(16),
    fontWeight: "600",
  },

  exploreButtonContainer: {
    marginBottom: scaleSize(40),
  },

  exploreButton: {
    paddingHorizontal: scaleSize(24),
    paddingVertical: scaleSize(12),
    borderRadius: scaleSize(25),
    alignItems: "center",
    justifyContent: "center",
  },

  exploreButtonText: {
    ...typography.bodyText,
    color: "white",
  },
});
