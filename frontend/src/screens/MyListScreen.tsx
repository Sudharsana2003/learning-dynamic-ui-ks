import React, {
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
} from "react";
import {
  View,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Pressable,
  Image,
  ActivityIndicator,
  ScrollView,
  Dimensions,
  BackHandler,
  Platform,
  Animated,
} from "react-native";
import GlobalText from "../components/common/GlobalText";
import * as Haptics from "expo-haptics";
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
  removeEpisodesFromMyList,
  getWatchHistory,
  deleteWatchHistory,
} from "api/mylist";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import RightArrowIcon from "@assets/videoPlayer/SettingsDrawerIcons/rightArrowIcon.svg";
import { useTranslation } from "react-i18next";
import { useErrorHandling } from "../hooks/useErrorHandling";
import NetworkErrorFallback from "../components/NetworkErrorFallback";
import {
  scaleSize,
  scaleFontSize,
  getResponsiveSpacing,
} from "../utils/responsiveUtils";
import { trackEvent, trackScreenView } from "@/services/posthog";

type TabKey = "following" | "history" | "reserved";

// Loading state types
type LoadingState = "skeleton" | "loaded";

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

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export default function MyListScreen() {
  const [tab, setTab] = useState<TabKey>("following");

  // Ref for programmatic scroll control
  const scrollViewRef = useRef<ScrollView>(null);

  // Following (episodes)
  const [following, setFollowing] = useState<FollowingItem[]>([]);

  // Reserved (shows)
  const [reserved, setReserved] = useState<ReservationItem[]>([]);

  // History (episodes)
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyHasNext, setHistoryHasNext] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);

  // choose mode
  const [isChoosing, setChoosing] = useState(false);
  const [selectedEpisodes, setSelectedEpisodes] = useState<number[]>([]);
  const [selectedShows, setSelectedShows] = useState<number[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<number[]>([]);
  const [showConfirm, setShowConfirm] = useState(false);

  // Pull-to-refresh state
  const [refreshing, setRefreshing] = useState(false);

  // Loading states for each tab
  const [followingLoadingState, setFollowingLoadingState] =
    useState<LoadingState>("loaded");
  const [historyLoadingState, setHistoryLoadingState] =
    useState<LoadingState>("loaded");
  const [reservedLoadingState, setReservedLoadingState] =
    useState<LoadingState>("loaded");

  // Initial load flags to track first load for each tab
  const [initialLoadDone, setInitialLoadDone] = useState({
    following: false,
    history: false,
    reserved: false,
  });

  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const { handleError, executeWithRetry } = useErrorHandling("MyListScreen");

  // Skeleton animation
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const shimmer = () => {
      Animated.sequence([
        Animated.timing(shimmerAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: false,
        }),
        Animated.timing(shimmerAnim, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: false,
        }),
      ]).start(() => shimmer());
    };
    shimmer();
  }, [shimmerAnim]);

  // Track screen view
  useEffect(() => {
    const trackScreen = async () => {
      await trackScreenView("MyList", {
        active_tab: tab,
        following_count: following.length,
        history_count: history.length,
        reserved_count: reserved.length,
        platform: Platform.OS,
      });
    };
    trackScreen();
  }, []);

  const fetchFollowing = useCallback(async () => {
    const isInitialLoad = !initialLoadDone.following;

    // Only show skeleton if we don't have content to display
    if (following.length === 0) {
      setFollowingLoadingState("skeleton");
    }

    try {
      const res = await getMyListEpisodes();
      setFollowing(res.data || []);

      setFollowingLoadingState("loaded");
      if (isInitialLoad) {
        setInitialLoadDone((prev) => ({ ...prev, following: true }));
      }
    } catch (error) {
      handleError(error, "fetchFollowing", {
        showAlert: true,
        fallbackMessage: t("my_list_screen.failed_to_load_saved_episodes"),
      });
      setFollowingLoadingState("loaded");
      if (isInitialLoad) {
        setInitialLoadDone((prev) => ({ ...prev, following: true }));
      }
    }
  }, [t, handleError, initialLoadDone.following, following.length]);

  const fetchReserved = useCallback(async () => {
    const isInitialLoad = !initialLoadDone.reserved;

    // Only show skeleton if we don't have content to display
    if (reserved.length === 0) {
      setReservedLoadingState("skeleton");
    }

    try {
      const res = await getReservedShows();
      setReserved(res.data || []);

      setReservedLoadingState("loaded");
      if (isInitialLoad) {
        setInitialLoadDone((prev) => ({ ...prev, reserved: true }));
      }
    } catch (error) {
      handleError(error, "fetchReserved", {
        showAlert: true,
        fallbackMessage: t("my_list_screen.failed_to_load_reservations"),
      });
      setReservedLoadingState("loaded");
      if (isInitialLoad) {
        setInitialLoadDone((prev) => ({ ...prev, reserved: true }));
      }
    }
  }, [t, handleError, initialLoadDone.reserved, reserved.length]);

  const fetchHistory = useCallback(
    async (page: number = 1) => {
      console.log("fetchHistory called with page:", page);
      const isInitialLoad = page === 1 && !initialLoadDone.history;

      if (page === 1) {
        // Only show skeleton if we don't have content to display
        if (history.length === 0) {
          setHistoryLoadingState("skeleton");
          setHistory([]);
        }
        setLoadingHistory(true);
        setHistoryPage(1);
      } else {
        setLoadingMoreHistory(true);
      }

      try {
        const res = await getWatchHistory(page);
        const newHistory = res.data?.history || [];
        const pagination = res.data?.pagination;

        console.log(
          "fetchHistory response - newHistory count:",
          newHistory.length
        );
        console.log(
          "fetchHistory response - first few items:",
          newHistory.slice(0, 3)
        );

        if (page === 1) {
          setHistory(newHistory);
          console.log("Set history state with", newHistory.length, "items");

          // Always set loaded state after API completes
          setHistoryLoadingState("loaded");
          if (isInitialLoad) {
            setInitialLoadDone((prev) => ({ ...prev, history: true }));
          }
        } else {
          setHistory((prev) => [...prev, ...newHistory]);
        }

        setHistoryHasNext(pagination?.has_next || false);
        setHistoryPage(page);
      } catch (error) {
        handleError(error, "fetchHistory", {
          showAlert: page === 1, // Only show alert for first page failures
          fallbackMessage: t("my_list_screen.failed_to_load_history"),
          retryCallback: page === 1 ? () => fetchHistory(1) : undefined,
        });

        // Reset states on error
        if (page === 1) {
          // Only clear data if we showed skeleton (meaning no existing data)
          if (history.length === 0) {
            setHistory([]);
          }
          setHistoryLoadingState("loaded");
          if (isInitialLoad) {
            setInitialLoadDone((prev) => ({ ...prev, history: true }));
          }
        }
      } finally {
        setLoadingHistory(false);
        setLoadingMoreHistory(false);
      }
    },
    [t, handleError, initialLoadDone.history, history.length]
  );

  const loadMoreHistory = useCallback(() => {
    if (!loadingMoreHistory && !loadingHistory && historyHasNext) {
      fetchHistory(historyPage + 1);
    }
  }, [
    loadingMoreHistory,
    loadingHistory,
    historyHasNext,
    historyPage,
    fetchHistory,
  ]);

  // Pull-to-refresh handler for current tab
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (tab === "following") {
        await fetchFollowing();
      } else if (tab === "reserved") {
        await fetchReserved();
      } else if (tab === "history") {
        await fetchHistory(1);
      }
    } catch (error) {
      console.error("Error during refresh:", error);
      // Error already handled in individual fetch functions
    } finally {
      setRefreshing(false);
    }
  }, [tab, fetchFollowing, fetchReserved, fetchHistory]);

  // Refresh current tab data when tab changes
  useEffect(() => {
    if (tab === "following") fetchFollowing();
    if (tab === "reserved") fetchReserved();
    if (tab === "history") fetchHistory();
  }, [tab, fetchFollowing, fetchReserved, fetchHistory]);

  // Refresh current tab data when screen comes into focus (e.g., navigating back from VideoFeedScreen)
  useFocusEffect(
    useCallback(() => {
      if (tab === "following") fetchFollowing();
      else if (tab === "reserved") fetchReserved();
      else if (tab === "history") fetchHistory();
    }, [tab, fetchFollowing, fetchReserved, fetchHistory])
  );

  // Handle Android back button when in selection mode
  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (isChoosing) {
          exitChoose();
          return true; // Prevent default back behavior
        }
        return false; // Allow default back behavior
      }
    );

    return () => backHandler.remove();
  }, [isChoosing]);

  const toggleSelect = (id: number) => {
    console.log(`Toggling select for tab: ${tab}, id: ${id}`);
    console.log("Current selectedHistory before toggle:", selectedHistory);
    if (tab === "following") {
      setSelectedEpisodes((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else if (tab === "reserved") {
      setSelectedShows((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else if (tab === "history") {
      setSelectedHistory((prev) => {
        const newSelection = prev.includes(id)
          ? prev.filter((x) => x !== id)
          : [...prev, id];
        console.log("New history selection:", newSelection);
        return newSelection;
      });
    }
  };

  const enterChoose = () => {
    console.log("Entering choose mode");
    setChoosing(true);
    setSelectedEpisodes([]);
    setSelectedShows([]);
    setSelectedHistory([]);
    console.log("Reset all selections");
    // Hide the bottom tab bar when entering selection mode
    navigation.setOptions({
      tabBarStyle: { display: "none" },
    });
  };
  const exitChoose = () => {
    console.log("Exiting choose mode");
    setChoosing(false);
    setSelectedEpisodes([]);
    setSelectedShows([]);
    setSelectedHistory([]);
    console.log("Reset all selections on exit");
    // Show the bottom tab bar when exiting selection mode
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
      if (tab === "following") {
        if (!selectedEpisodes.length) return;
        // Direct API call with episode IDs array
        await removeEpisodesFromMyList(selectedEpisodes);

        // Track removal from My List
        await trackEvent("episodes_removed_from_mylist", {
          count: selectedEpisodes.length,
          episode_ids: selectedEpisodes,
          platform: Platform.OS,
        });

        await fetchFollowing();
        setShowConfirm(false);
        exitChoose();
      } else if (tab === "reserved") {
        if (!selectedShows.length) return;
        // Direct API call with show IDs array
        await deleteReservedShows(selectedShows);

        // Track removal from reserved shows
        await trackEvent("shows_removed_from_reserved", {
          count: selectedShows.length,
          show_ids: selectedShows,
          platform: Platform.OS,
        });

        await fetchReserved();
        setShowConfirm(false);
        exitChoose();
      } else if (tab === "history") {
        if (!selectedHistory.length) return;
        console.log("Deleting watch history with IDs:", selectedHistory);
        // Direct API call with watch history IDs array
        await deleteWatchHistory(selectedHistory);

        // Track history deletion
        await trackEvent("watch_history_deleted", {
          count: selectedHistory.length,
          platform: Platform.OS,
        });

        console.log("Watch history deleted successfully");
        console.log("About to call fetchHistory to refresh...");
        try {
          await fetchHistory();
          console.log("fetchHistory completed successfully");
        } catch (fetchError) {
          console.error("Error in fetchHistory:", fetchError);
        }
        setShowConfirm(false);
        exitChoose();
      }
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

  const TABS: { key: TabKey; label: string }[] = [
    {
      key: "following",
      label: t("my_list_screen.following_tab") || "Following",
    },
    {
      key: "history",
      label: t("my_list_screen.watch_history_tab") || "History",
    },
    { key: "reserved", label: t("my_list_screen.reserved_tab") || "Reserved" },
  ];

  // Handle scroll to update tab state in real-time
  const handleScroll = useCallback(
    (event: any) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const newIndex = Math.round(offsetX / SCREEN_WIDTH);
      const newTab = TABS[newIndex]?.key;

      // Update tab state when scroll position crosses threshold
      if (
        newTab &&
        newTab !== tab &&
        Math.abs(offsetX - newIndex * SCREEN_WIDTH) < 10
      ) {
        setTab(newTab);
      }
    },
    [tab, TABS]
  );

  // Handle momentum scroll end for final tab sync
  const handleMomentumScrollEnd = useCallback(
    (event: any) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const newIndex = Math.round(offsetX / SCREEN_WIDTH);
      const newTab = TABS[newIndex]?.key;

      if (newTab && newTab !== tab) {
        setTab(newTab);
      }
    },
    [tab, TABS]
  );

  // Programmatic scroll when tab header is tapped
  const scrollToTab = useCallback(
    (tabKey: TabKey) => {
      const index = TABS.findIndex((t) => t.key === tabKey);
      if (index !== -1 && scrollViewRef.current) {
        scrollViewRef.current.scrollTo({
          x: index * SCREEN_WIDTH,
          animated: true,
        });
      }
    },
    [TABS]
  );

  const filtered = useMemo(() => {
    if (tab === "following") return following;
    if (tab === "reserved") return reserved;
    return history;
  }, [tab, following, reserved, history]);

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

    return (
      <View style={styles.header}>
        {/* Tabs Row - Scrollable for large text sizes */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            paddingHorizontal: scaleSize(8),
          }}
          style={{ flex: 1 }}
        >
          <View
            style={{
              flexDirection: "row",
              gap: scaleSize(24),
              alignItems: "center",
            }}
          >
            {TABS.map(({ key, label }) => {
              const focused = key === tab;
              return (
                <TouchableOpacity key={key} onPress={() => scrollToTab(key)}>
                  <View style={styles.tabBtn}>
                    <GlobalText
                      style={[
                        typography.bodyText,
                        { opacity: focused ? 1 : 0.6 },
                      ]}
                    >
                      {label}
                    </GlobalText>
                    {focused && <View style={styles.tabUnderline} />}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {/* Menu Icon - Always visible in top right */}
        {(tab === "following" || tab === "reserved" || tab === "history") && (
          <TouchableOpacity
            style={styles.menuIconContainer}
            onPress={enterChoose}
            activeOpacity={0.7}
          >
            <MenuIcon height={scaleSize(22)} width={scaleSize(22)} />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  const renderFollowingItem = ({ item }: { item: FollowingItem }) => {
    const episode = item.episode;
    const inChoose = isChoosing;
    const isChecked = selectedEpisodes.includes(episode.id);

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(episode?.id);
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
        onLongPress={() => {
          if (!inChoose) {
            // Provide haptic feedback
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            // Enter choose mode and select this episode
            enterChoose();
            setTimeout(() => {
              toggleSelect(episode.id);
            }, 100); // Small delay to ensure choose mode is activated first
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(episode?.id)}>
            {isChecked ? (
              <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            ) : (
              <UnTickIcon width={scaleSize(22)} height={scaleSize(22)} />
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
          <GlobalText style={[typography.bodyText]}>
            {episode?.show?.title ?? t("my_list_screen.untitled_show")}
          </GlobalText>
          <GlobalText style={[typography.bodyText, styles.genre]}>
            {episode?.title
              ? `${t("my_list_screen.ep_prefix")}${episode.episode_number}: ${
                  episode.title
                }`
              : `${t("my_list_screen.ep_prefix")}${episode.episode_number}`}
          </GlobalText>
          <GlobalText style={[typography.bodyText, styles.ep]}>
            {episode?.show?.genre?.name || "—"}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderHistoryItem = ({ item }: { item: HistoryItem }) => {
    const episode = item.episode;
    const inChoose = isChoosing;
    const isChecked = selectedHistory.includes(item.id); // Use watch history ID, not episode ID

    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(item.id); // Use watch history ID for selection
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
        onLongPress={() => {
          if (!inChoose) {
            // Provide haptic feedback
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            // Enter choose mode and select this history item
            enterChoose();
            setTimeout(() => {
              toggleSelect(item.id); // Use watch history ID, not episode ID
            }, 100); // Small delay to ensure choose mode is activated first
          }
        }}
        activeOpacity={0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(item.id)}>
            {/* Use watch history ID */}
            {isChecked ? (
              <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
            ) : (
              <UnTickIcon width={scaleSize(22)} height={scaleSize(22)} />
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
          <GlobalText style={[typography.bodyText]}>
            {episode?.show?.title ??
              (t("my_list_screen.untitled_show") || "Untitled Show")}
          </GlobalText>
          <GlobalText style={[typography.bodyText, styles.genre]}>
            {episode?.title
              ? `${t("my_list_screen.ep_prefix") || "Ep "}${
                  episode.episode_number
                }: ${episode.title}`
              : `${t("my_list_screen.ep_prefix") || "Ep "}${
                  episode.episode_number
                }`}
          </GlobalText>
          <GlobalText style={[typography.bodyText, styles.ep]}>
            {episode?.show?.genre?.name || "—"}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderReservedItem = ({ item }: { item: ReservationItem }) => {
    const show = item.show;
    const inChoose = isChoosing;
    const isChecked = selectedShows.includes(item?.id);
    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            toggleSelect(item?.id);
          } else {
            if (show?.id && !show?.is_coming_soon) {
              navigation.navigate("VideoFeedScreen", { showId: show.id });
            }
          }
        }}
        onLongPress={() => {
          if (!inChoose) {
            // Provide haptic feedback
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            // Enter choose mode and select this reservation
            enterChoose();
            setTimeout(() => {
              toggleSelect(item.id);
            }, 100); // Small delay to ensure choose mode is activated first
          }
        }}
        activeOpacity={inChoose ? 0.8 : 0.8}
        style={styles.row}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => toggleSelect(item?.id)}>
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

  const removeDisabled = () => {
    if (!isChoosing) return true;

    if (tab === "following") {
      const disabled = selectedEpisodes?.length === 0;
      console.log(
        "Remove disabled check - following:",
        disabled,
        "selected:",
        selectedEpisodes?.length
      );
      return disabled;
    }
    if (tab === "reserved") {
      const disabled = selectedShows?.length === 0;
      console.log(
        "Remove disabled check - reserved:",
        disabled,
        "selected:",
        selectedShows?.length
      );
      return disabled;
    }
    if (tab === "history") {
      const disabled = selectedHistory?.length === 0;
      console.log(
        "Remove disabled check - history:",
        disabled,
        "selected:",
        selectedHistory?.length
      );
      return disabled;
    }

    return true;
  };

  // Component to render skeleton cards
  const renderSkeletonCards = () => {
    const shimmerStyle = {
      backgroundColor: shimmerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ["#2A2A2A", "#3A3A3A"],
      }),
    };

    return (
      <View style={styles.skeletonContainer}>
        {Array.from({ length: 6 }).map((_, index) => (
          <View key={index} style={styles.skeletonRow}>
            <Animated.View style={[styles.skeletonPoster, shimmerStyle]} />
            <View style={styles.skeletonTextContainer}>
              <Animated.View style={[styles.skeletonText, shimmerStyle]} />
              <Animated.View
                style={[
                  styles.skeletonText,
                  styles.skeletonTextSmall,
                  shimmerStyle,
                ]}
              />
              <Animated.View
                style={[
                  styles.skeletonText,
                  styles.skeletonTextTiny,
                  shimmerStyle,
                ]}
              />
            </View>
          </View>
        ))}
      </View>
    );
  };

  // Helper function to get current loading state
  const getCurrentLoadingState = (): LoadingState => {
    if (tab === "following") return followingLoadingState;
    if (tab === "history") return historyLoadingState;
    if (tab === "reserved") return reservedLoadingState;
    return "loaded";
  };

  const currentLoadingState = getCurrentLoadingState();

  // Show skeleton if skeleton state
  if (currentLoadingState === "skeleton") {
    return (
      <View style={styles.container}>
        {renderHeader()}
        {renderSkeletonCards()}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {renderHeader()}

      <ScrollView
        ref={scrollViewRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        bounces={true}
        decelerationRate="fast"
        scrollEnabled={!isChoosing}
      >
        {/* Following Tab */}
        <View style={{ width: SCREEN_WIDTH }}>
          <FlatList
            data={following}
            keyExtractor={(i: any) => `episode:${i.episode.id}`}
            renderItem={renderFollowingItem}
            ItemSeparatorComponent={() => (
              <View style={{ height: scaleSize(35) }} />
            )}
            contentContainerStyle={{
              paddingHorizontal: scaleSize(16),
              paddingTop: scaleSize(8),
              paddingBottom: scaleSize(80),
            }}
            refreshing={refreshing && tab === "following"}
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
        </View>

        {/* History Tab */}
        <View style={{ width: SCREEN_WIDTH }}>
          <FlatList
            data={history}
            keyExtractor={(i: any) => `history:${i.id}-${i.watched_at}`}
            renderItem={renderHistoryItem}
            ItemSeparatorComponent={() => (
              <View style={{ height: scaleSize(35) }} />
            )}
            contentContainerStyle={{
              paddingHorizontal: scaleSize(16),
              paddingTop: scaleSize(8),
              paddingBottom: scaleSize(80),
            }}
            refreshing={refreshing && tab === "history"}
            onRefresh={onRefresh}
            onEndReached={loadMoreHistory}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              <View
                style={{ alignItems: "center", paddingVertical: scaleSize(24) }}
              >
                <GlobalText style={[typography.bodyText, { color: "#5C5C5C" }]}>
                  {loadingMoreHistory
                    ? t("my_list_screen.loading")
                    : t("my_list_screen.no_more_content")}
                </GlobalText>
              </View>
            }
          />
        </View>

        {/* Reserved Tab */}
        <View style={{ width: SCREEN_WIDTH }}>
          <FlatList
            data={reserved}
            keyExtractor={(i: any) => `reservation:${i.id}`}
            renderItem={renderReservedItem}
            ItemSeparatorComponent={() => (
              <View style={{ height: scaleSize(35) }} />
            )}
            contentContainerStyle={{
              paddingHorizontal: scaleSize(16),
              paddingTop: scaleSize(8),
              paddingBottom: scaleSize(80),
            }}
            refreshing={refreshing && tab === "reserved"}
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
        </View>
      </ScrollView>

      {/* Bottom Remove bar */}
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

      {/* Confirm modal */}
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
  container: { flex: 1, backgroundColor: "black" },
  header: {
    paddingTop: scaleSize(12),
    paddingHorizontal: scaleSize(10),
    paddingBottom: scaleSize(8),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  menuIconContainer: {
    padding: scaleSize(4),
    justifyContent: "center",
    alignItems: "center",
  },
  tabBtn: { paddingVertical: scaleSize(4) },
  tabUnderline: {
    height: scaleSize(2),
    backgroundColor: "#CF2E4E",
    marginTop: scaleSize(6),
    borderRadius: scaleSize(2),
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

  // Loading states styles
  skeletonContainer: {
    flex: 1,
    paddingHorizontal: scaleSize(16),
    paddingTop: scaleSize(8),
  },
  skeletonRow: {
    flexDirection: "row",
    gap: scaleSize(12),
    alignItems: "center",
    marginBottom: scaleSize(35),
  },
  skeletonPoster: {
    width: scaleSize(58),
    height: scaleSize(78),
    borderRadius: scaleSize(8),
  },
  skeletonTextContainer: {
    flex: 1,
  },
  skeletonText: {
    height: scaleSize(16),
    borderRadius: scaleSize(4),
    marginBottom: scaleSize(6),
  },
  skeletonTextSmall: {
    width: "70%",
    height: scaleSize(14),
  },
  skeletonTextTiny: {
    width: "40%",
    height: scaleSize(12),
    marginBottom: 0,
  },
});
