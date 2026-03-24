import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  ListRenderItemInfo,
  ViewToken,
  TouchableOpacity,
} from 'react-native';
import { loadMoreSectionData, reserveShowApi } from '../api/home';
import { deleteReservedShows } from '../api/mylist';
import { getTrailersForShow } from '../api/trailer';
import { Genre, Show, PaginationInfo, PaginatedHomeData } from '../types/types';
import Topbar from '../components/home/Topbar';
import GenreTabs, { GenreTabsHandle } from '../components/home/GenreTabs';
import SwipableGenreContainer from '../components/home/SwipableGenreContainer';
import HorizontalShowRow from '../components/home/HorizontalShowRow';
import ReserveDrawer from '../components/home/ReserveDrawer';
import StyledReservedPopup from '../components/StyledReservedPopup';
import ComingSoonCarousel from '../components/home/comingSoonCarousel';
import CoinPurchaseModal from '../components/home/CoinPurchaseModal';
import { useNavigation, useIsFocused, useRoute } from '@react-navigation/native';
import { usePurchaseToast } from '../hooks/usePurchaseToast';
import StyledPurchaseSuccessfulToast from '../components/common/StyledPurchaseSuccessfulToast';
import DailyCheckInPopUp from '../components/home/DailyCheckInPopUp';
import { useDailyCheckInPopup } from '../hooks/useDailyCheckInPopup';
import { useTranslation } from 'react-i18next';
import {
  useScreenAnalytics,
  useEngagementAnalytics,
  useContentAnalytics,
} from '../hooks/useAnalytics';
import { useExploreNavigation } from '../contexts/ExploreNavigationContext';
import { useUserBalance } from '../contexts/UserBalanceContext';
import { useTheme } from '../contexts/ThemeContext';
import { useShowActions } from '../contexts/ShowActionsContext';
import { useCacheScope } from '../hooks/useCacheScope';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { useCacheRefreshEvents } from '../hooks/useCacheRefreshEvents';
import { ThemeColors } from '../theme/colors';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { ContinueWatchingSection } from '../components/ContinueWatchingSection';
import { WatchAgainSection } from '../components/WatchAgainSection';
import { trackScreenView } from '../services/posthog';
import { useFocusEffect } from '@react-navigation/native';
import AppUpdatePopUp from '../components/AppUpdatePopUp';
import { myListCacheService } from '../services/cache/MyListCacheService';
import ChristmasBadge from '../assets/festivalOffer/Home Page - Christas Badge.svg';
import CancelIcon from '../assets/festivalOffer/Cancel Icon.svg';
import {
  DEFAULT_FOREGROUND_POLICY,
  homeCacheService,
  HOME_CONTINUE_WATCHING_LIMIT,
  HOME_SECTION_PAGE_LIMIT,
  HOME_WATCH_AGAIN_LIMIT,
} from '../services/cache';

type Section = {
  key: string;
  title: string;
  data: Show[];
  variant?: 'default' | 'comingSoon' | 'wide' | 'enhanced';
  pagination?: PaginationInfo;
};

interface SectionLoadingState {
  [key: string]: boolean;
}

// Genre tab item with id for API calls and name for display
interface GenreTab {
  id: number | null;
  name: string;
}

// Extracted as a stable component so it doesn't re-mount when activeGenreIndex changes.
// ContinueWatching/WatchAgain are ALWAYS rendered (never unmounted) to prevent flicker
// on tab switch. Visibility is controlled via isVisible/isScreenFocused props so they
// skip fetching when not active, but retain their data when the tab is revisited.
const GenrePageHeader = React.memo(
  ({
    isActive,
    genreId,
    isFocused,
    isHeaderVisible,
    carouselData,
    onSeriesPress,
    onReservePress,
  }: {
    isActive: boolean;
    genreId: number | null;
    isFocused: boolean;
    isHeaderVisible: boolean;
    carouselData: any[];
    onSeriesPress: (showId: number, episodeId: number) => void;
    onReservePress: (show: Show) => void;
  }) => (
    <View>
      <ContinueWatchingSection
        key="home-continue-watching"
        onSeriesPress={onSeriesPress}
        limit={6}
        genreId={genreId}
        isScreenFocused={isFocused && isActive}
        isVisible={isHeaderVisible && isActive}
      />
      <WatchAgainSection
        key="home-watch-again"
        onSeriesPress={onSeriesPress}
        limit={6}
        genreId={genreId}
        isVisible={isHeaderVisible && isActive}
      />
      {carouselData.length > 0 && (
        <ComingSoonCarousel data={carouselData} onReservePress={onReservePress} />
      )}
    </View>
  )
);

const HomeScreen = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { coinSystemEnabled } = useUserBalance();
  const { shouldShowPopup: dailyCheckInVisible, hidePopup: hideDailyCheckInPopup } =
    useDailyCheckInPopup(coinSystemEnabled);
  const isFocused = useIsFocused();
  const flatListRef = useRef<FlatList<Section>>(null);
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [appUpdateVisible, setAppUpdateVisible] = useState(false);
  const [festivalBannerVisible, setFestivalBannerVisible] = useState(true);

  const cacheScope = useCacheScope();
  const homeRequestInFlight = useRef<Set<string>>(new Set());

  const mapGenresToTabs = useCallback(
    (items: Genre[]): GenreTab[] => [
      { id: null, name: t('home_screen.new_genre') },
      ...items.map((genre) => ({ id: genre.id, name: genre.name })),
    ],
    [t]
  );

  // Toast hook for purchase success
  const { toastOpacity, toastMessage, toastSubMessage, showToast } = usePurchaseToast();

  // Initialize analytics
  useScreenAnalytics('HomeScreen');
  const { logUserInteraction } = useEngagementAnalytics();
  const { logContentInteraction } = useContentAnalytics();
  const { setExploreNavigation } = useExploreNavigation();
  const { isShowReserved, addReservedShow, removeReservedShow, setReservedShows } =
    useShowActions();

  // Error handling
  const { handleError, error, hasError, clearError } = useErrorHandling('HomeScreen');

  // Store home data for each genre separately
  const [homeDataByGenre, setHomeDataByGenre] = useState<{
    [genreIndex: number]: PaginatedHomeData;
  }>({});
  const [genres, setGenres] = useState<GenreTab[]>([]);
  const [activeGenreIndex, setActiveGenreIndex] = useState<number>(0);
  const genreTabsRef = useRef<GenreTabsHandle>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [visibleSectionKeys, setVisibleSectionKeys] = useState<Set<string>>(new Set());
  const [isHeaderVisible, setIsHeaderVisible] = useState(true); // Track header visibility

  // Validate and reset activeGenreIndex if invalid
  useEffect(() => {
    if (activeGenreIndex < 0 || activeGenreIndex >= genres.length) {
      if (genres.length > 0) {
        setActiveGenreIndex(0); // Reset to first genre
      }
    }
  }, [activeGenreIndex, genres.length]);

  // Sync reserved shows from home data to context
  useEffect(() => {
    const reservedIds: number[] = [];
    Object.values(homeDataByGenre).forEach((data) => {
      if (data.coming_soon?.items) {
        data.coming_soon.items.forEach((show) => {
          if (show.is_reserved && !reservedIds.includes(show.id)) {
            reservedIds.push(show.id);
          }
        });
      }
    });

    if (reservedIds.length > 0) {
      setReservedShows(reservedIds);
    }
  }, [homeDataByGenre, setReservedShows]);

  useEffect(() => {
    if (route.params?.genreIndex !== undefined && genres.length > 0) {
      const targetIndex = route.params.genreIndex;
      if (targetIndex >= 0 && targetIndex < genres.length) {
        setActiveGenreIndex(targetIndex);
      }
      navigation.setParams({ genreIndex: undefined });
    }
  }, [route.params?.genreIndex, genres.length, navigation]);

  // Track screen view on mount
  useEffect(() => {
    const trackScreen = async () => {
      await trackScreenView('Home', {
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
    title: '',
    message: '',
    confirmButtonText: '',
    cancelButtonText: '',
    onConfirm: () => {},
  });

  // Helper to get current genre name
  const currentGenreName = useMemo(
    () => genres[activeGenreIndex]?.name || t('home_screen.new_genre'),
    [genres, activeGenreIndex, t]
  );

  // Helper to get current genre id (null for "New" tab)
  const currentGenreId = useMemo(
    () => genres[activeGenreIndex]?.id ?? null,
    [genres, activeGenreIndex]
  );

  // Extract genre names for child components (GenreTabs, SwipableGenreContainer)
  const genreNames = useMemo(() => genres.map((g) => g.name), [genres]);

  const homeDataWithContextOverlay = useMemo(() => {
    const overlayReservedStatus = (shows: Show[]): Show[] =>
      shows.map((show) => ({
        ...show,
        is_reserved: isShowReserved(show.id),
      }));

    const overlayedData: { [genreIndex: number]: PaginatedHomeData } = {};
    Object.keys(homeDataByGenre).forEach((genreIndexStr) => {
      const genreIndex = Number(genreIndexStr);
      const data = homeDataByGenre[genreIndex];
      if (data) {
        overlayedData[genreIndex] = {
          ...data,
          latest_releases: data.latest_releases
            ? {
                ...data.latest_releases,
                items: overlayReservedStatus(data.latest_releases.items),
              }
            : data.latest_releases,
          coming_soon: data.coming_soon
            ? {
                ...data.coming_soon,
                items: overlayReservedStatus(data.coming_soon.items),
              }
            : data.coming_soon,
          you_might_like: data.you_might_like
            ? {
                ...data.you_might_like,
                items: overlayReservedStatus(data.you_might_like.items),
              }
            : data.you_might_like,
        };
      }
    });
    return overlayedData;
  }, [homeDataByGenre, isShowReserved]);

  // Helper to get current home data (may be undefined before API loads)
  const currentHomeData = useMemo(
    () => homeDataWithContextOverlay[activeGenreIndex],
    [homeDataWithContextOverlay, activeGenreIndex]
  );

  // Helper to check if current genre is "New"
  const isNewGenreSelected = useMemo(
    () => currentGenreName === t('home_screen.new_genre'),
    [currentGenreName, t]
  );

  // Re-fetch genres and clear cached home data when language changes
  useEffect(() => {
    let mounted = true;
    const loadGenres = async () => {
      try {
        // Clear cached home data since translations will be different
        setHomeDataByGenre({});

        const cachedGenres = await homeCacheService.getCachedGenres(cacheScope);
        if (mounted && cachedGenres?.data) {
          setGenres(mapGenresToTabs(cachedGenres.data));
        }

        const genreResult = await homeCacheService.fetchGenres(cacheScope);
        if (mounted && genreResult.data) {
          setGenres(mapGenresToTabs(genreResult.data));
        }
      } catch (e) {
        // Graceful degradation: Use default translated "New" genre if fetch fails
        if (mounted) {
          const fallbackGenres: GenreTab[] = [{ id: null, name: t('home_screen.new_genre') }];
          setGenres(fallbackGenres);
          handleError(e, 'fetchGenres', { showAlert: false });
        }
      }
    };

    loadGenres();
    return () => {
      mounted = false;
    };
  }, [cacheScope, handleError, mapGenresToTabs, t]); // Re-fetch when app language changes

  // Load home data for the current genre
  const loadHomeDataForGenre = useCallback(
    async (genreIndex: number, forceRefresh: boolean = false, includeGenres: boolean = false) => {
      const genre = genres[genreIndex];
      const genreId = genre?.id ?? null;
      const requestKey = `${cacheScope.language}:${cacheScope.userId ?? 'anon'}:${genreId ?? 'new'}:${includeGenres ? 'bundle' : 'home'}`;
      const prefetchExtras = () => {
        homeCacheService
          .fetchHomeExtras(
            cacheScope,
            genreId,
            forceRefresh,
            HOME_CONTINUE_WATCHING_LIMIT,
            HOME_WATCH_AGAIN_LIMIT
          )
          .catch((error) => console.warn('[HomeCache] Failed to prefetch extras:', error));
      };

      if (homeRequestInFlight.current.has(requestKey)) {
        return;
      }

      homeRequestInFlight.current.add(requestKey);

      try {
        if (!forceRefresh && homeDataByGenre[genreIndex]) {
          const isStale = includeGenres
            ? await homeCacheService.isBundleStale(cacheScope, genreId)
            : await homeCacheService.isHomeDataStale(cacheScope, genreId);
          if (!isStale) {
            prefetchExtras();
            return; // Data already loaded and fresh for this genre
          }
        }

        if (!homeDataByGenre[genreIndex]) {
          const cachedHome = await homeCacheService.getCachedHomeData(cacheScope, genreId);
          if (cachedHome?.data) {
            setHomeDataByGenre((prev) => ({
              ...prev,
              [genreIndex]: cachedHome.data,
            }));
          }

          if (!forceRefresh && cachedHome) {
            const isStale = includeGenres
              ? await homeCacheService.isBundleStale(cacheScope, genreId)
              : await homeCacheService.isHomeDataStale(cacheScope, genreId);
            if (!isStale) {
              prefetchExtras();
              return; // Cached data is fresh; skip network
            }
          }
        }

        if (includeGenres) {
          const bundle = await homeCacheService.fetchBundle(
            cacheScope,
            genreId,
            forceRefresh,
            true
          );

          if (bundle.genres?.data) {
            setGenres(mapGenresToTabs(bundle.genres.data));
          }

          if (bundle.homeData?.data) {
            setHomeDataByGenre((prev) => ({
              ...prev,
              [genreIndex]: bundle.homeData.data!,
            }));
          }
          prefetchExtras();
          return;
        }

        const homeResult = await homeCacheService.fetchHomeData(cacheScope, genreId, forceRefresh);
        if (homeResult.data) {
          setHomeDataByGenre((prev) => ({
            ...prev,
            [genreIndex]: homeResult.data!,
          }));
        }
        prefetchExtras();
      } catch (e) {
        handleError(e, 'fetchHomeData', {
          showAlert: true,
          fallbackMessage: 'Unable to load content. Please check your connection and try again.',
          retryCallback: () => loadHomeDataForGenre(genreIndex, forceRefresh, includeGenres),
        });
      } finally {
        homeRequestInFlight.current.delete(requestKey);
      }
    },
    [cacheScope, genres, homeDataByGenre, handleError, mapGenresToTabs]
  );

  // Refresh function for pull-to-refresh
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Clear existing data for current genre to force refetch
      setHomeDataByGenre((prev) => {
        const { [activeGenreIndex]: _, ...newData } = prev;
        return newData;
      });

      // Reload genre data (bundle includes genres + sections)
      await loadHomeDataForGenre(activeGenreIndex, true, true);

      // If on "New" tab, refresh Continue Watching (Watch Again will refresh itself)
      if (isNewGenreSelected) {
        // Note: ContinueWatchingSection and WatchAgainSection have their own refresh mechanisms
      }
    } catch (error) {
      handleError(error, 'refresh', { showAlert: false });
    } finally {
      setRefreshing(false);
    }
  }, [activeGenreIndex, loadHomeDataForGenre, isNewGenreSelected, handleError]);

  const hasCurrentHomeData = useMemo(
    () => !!homeDataByGenre[activeGenreIndex],
    [homeDataByGenre, activeGenreIndex]
  );

  useCacheRefreshEvents({
    isFocused,
    isEnabled: hasCurrentHomeData,
    policy: DEFAULT_FOREGROUND_POLICY,
    isStale: () => homeCacheService.isHomeDataStale(cacheScope, currentGenreId),
    onRefresh: () => loadHomeDataForGenre(activeGenreIndex, false, false),
  });

  // Load data for active genre + prefetch adjacent genres for smooth swipe transitions
  useEffect(() => {
    if (genres.length > 0) {
      loadHomeDataForGenre(activeGenreIndex, false, false);
    }
  }, [genres, activeGenreIndex, loadHomeDataForGenre]);

  // Prefetch adjacent genre data so pages have content during swipe
  useEffect(() => {
    if (genres.length <= 1) return;
    const prev = activeGenreIndex - 1;
    const next = activeGenreIndex + 1;
    if (prev >= 0 && !homeDataByGenre[prev]) {
      loadHomeDataForGenre(prev, false, false);
    }
    if (next < genres.length && !homeDataByGenre[next]) {
      loadHomeDataForGenre(next, false, false);
    }
    // Only re-run when active genre changes, not when homeDataByGenre updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGenreIndex, genres.length, loadHomeDataForGenre]);

  // Load more items for a specific section
  const loadMoreForSection = useCallback(
    async (sectionKey: string) => {
      const sectionMap: { [key: string]: keyof PaginatedHomeData } = {
        latest: 'latest_releases',
        soon: 'coming_soon',
        like: 'you_might_like',
      };

      const sectionName = sectionMap[sectionKey];
      if (!sectionName || !currentHomeData) return;

      const currentData = currentHomeData[sectionName];
      if (!currentData?.pagination?.has_next_page) return;

      setSectionLoading((prev) => ({ ...prev, [sectionKey]: true }));

      try {
        const nextPage = (currentData.pagination?.current_page ?? 0) + 1;
        const genreId = currentGenreId ?? undefined;

        const res = await loadMoreSectionData(
          sectionName,
          nextPage,
          HOME_SECTION_PAGE_LIMIT,
          genreId
        );

        const updatedHomeData: PaginatedHomeData = {
          ...currentHomeData,
          [sectionName]: {
            items: [...currentData.items, ...res.data.items],
            pagination: res.data.pagination,
          },
        };

        setHomeDataByGenre((prev) => ({
          ...prev,
          [activeGenreIndex]: updatedHomeData,
        }));

        homeCacheService
          .setHomeData(cacheScope, genreId ?? null, updatedHomeData)
          .catch((error) =>
            console.warn('[HomeCache] Failed to persist pagination update:', error)
          );
      } catch (e) {
        // Silent failure for pagination - keep existing content
        handleError(e, 'loadMoreForSection', { showAlert: false });
      } finally {
        setSectionLoading((prev) => ({ ...prev, [sectionKey]: false }));
      }
    },
    [activeGenreIndex, cacheScope, currentGenreId, currentHomeData, handleError]
  );

  // Memoize sections per genre so FlatList gets stable array references across re-renders.
  // Without this, every render creates new arrays → FlatList diffs all items → flicker.
  const sectionsByGenre = useMemo(() => {
    const result: { [genreIndex: number]: Section[] } = {};
    Object.keys(homeDataWithContextOverlay).forEach((genreIndexStr) => {
      const genreIndex = Number(genreIndexStr);
      const data = homeDataWithContextOverlay[genreIndex];
      if (!data) return;
      result[genreIndex] = [
        {
          key: 'latest',
          title: t('home_screen.latest_releases'),
          data: data.latest_releases?.items ?? [],
          pagination: data.latest_releases?.pagination,
          variant: 'enhanced' as const,
        },
        {
          key: 'soon',
          title: t('home_screen.coming_soon'),
          data: data.coming_soon?.items ?? [],
          pagination: data.coming_soon?.pagination,
          variant: 'comingSoon' as const,
        },
        {
          key: 'like',
          title: t('home_screen.you_might_like'),
          data: data.you_might_like?.items ?? [],
          pagination: data.you_might_like?.pagination,
          variant: 'wide' as const,
        },
      ].filter((section) => section.data && section.data.length > 0);
    });
    return result;
  }, [homeDataWithContextOverlay, t]);

  const EMPTY_SECTIONS: Section[] = useMemo(() => [], []);

  // Active genre sections (used by refresh, error fallback, etc.)
  const sections = sectionsByGenre[activeGenreIndex] ?? EMPTY_SECTIONS;

  const goToSearch = useCallback(() => {
    logUserInteraction('tap', 'search_button', 'button');
    navigation.navigate('Search');
  }, [navigation]);

  // Open drawer instead of reserving directly
  const handleReservePress = useCallback(
    async (show: Show) => {
      const freshHomeData = homeDataByGenre[activeGenreIndex];
      let freshShow = show;

      if (freshHomeData) {
        const sectionKeys: Array<keyof PaginatedHomeData> = [
          'continue_watching',
          'latest_releases',
          'coming_soon',
          'you_might_like',
        ];

        for (const sectionKey of sectionKeys) {
          const section = freshHomeData[sectionKey];
          if (section?.items) {
            const foundShow = section.items.find((s: Show) => s.id === show.id);
            if (foundShow) {
              freshShow = foundShow;
              break;
            }
          }
        }
      }

      try {
        const trailersResponse = await getTrailersForShow(freshShow.id);
        if (trailersResponse.data) {
          freshShow = { ...freshShow, trailers: trailersResponse.data };
        }
      } catch (error) {
        console.error('Failed to fetch trailers for show:', freshShow.id, error);
      }

      setSelectedShow(freshShow);
      setDrawerVisible(true);
    },
    [homeDataByGenre, activeGenreIndex]
  );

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

  // Festival offer — navigate to dedicated screen
  const openFestival = useCallback(() => navigation.navigate('FestivalOfferScreen'), [navigation]);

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

    // Use context as single source of truth for reserved state
    const isCurrentlyReserved = isShowReserved(selectedShow.id);

    // Optimistic context update before API call
    if (isCurrentlyReserved) {
      removeReservedShow(selectedShow.id);
    } else {
      addReservedShow(selectedShow.id);
    }
    setDrawerVisible(false);

    try {
      if (isCurrentlyReserved) {
        await deleteReservedShows([selectedShow.id]);
        await myListCacheService.optimisticRemoveReserved(cacheScope, selectedShow.id);
      } else {
        await reserveShowApi(selectedShow.id);
        await myListCacheService.optimisticAddReserved(cacheScope, selectedShow);
      }
    } catch (e) {
      // Revert context on failure
      if (isCurrentlyReserved) {
        addReservedShow(selectedShow.id);
      } else {
        removeReservedShow(selectedShow.id);
      }
      showPopup({
        title: isCurrentlyReserved
          ? t('home_screen.unreserve_failed_alert_title')
          : t('home_screen.reserve_failed_alert_title'),
        message: isCurrentlyReserved
          ? t('home_screen.unreserve_failed_alert_message')
          : t('home_screen.reserve_failed_alert_message'),
        confirmButtonText: t('common.ok'),
        cancelButtonText: '',
        onConfirm: hidePopup,
      });
    }
  }, [
    selectedShow,
    t,
    showPopup,
    hidePopup,
    currentGenreId,
    activeGenreIndex,
    loadHomeDataForGenre,
    removeReservedShow,
    addReservedShow,
    isShowReserved,
    cacheScope,
  ]);

  const handleWatchTrailer = useCallback(() => {
    if (selectedShow) {
      const firstTrailer = selectedShow.trailers?.[0];
      setDrawerVisible(false);

      if (firstTrailer) {
        setExploreNavigation({ trailerId: firstTrailer.id });
      }

      navigation.navigate('Root', { screen: 'Explore' });
    }
  }, [selectedShow, navigation, setExploreNavigation]);
  useFocusEffect(
    useCallback(() => {
      flatListRef.current?.scrollToOffset({
        offset: 0,
        animated: false,
      });
    }, [])
  );

  const renderRow = useCallback(
    ({ item }: ListRenderItemInfo<Section>) => (
      <HorizontalShowRow
        title={item.title}
        data={item.data}
        variant={item.variant}
        pagination={item.pagination}
        onLoadMore={() => loadMoreForSection(item.key)}
        isLoading={sectionLoading[item.key] || false}
        isVisible={visibleSectionKeys.has(item.key)}
        onPressCard={(show) => {
          // Track engagement analytics for show card interaction
          logUserInteraction('tap', `show_card_${show.id}`, 'card', {
            show_id: show.id,
            show_title: show.title,
            section: item.key,
            section_title: item.title,
          });

          logContentInteraction('show_click_from_home', show.id.toString(), 'show', {
            section: item.key,
            section_title: item.title,
          });

          // Navigate with first episode if available (for immediate player display)
          let firstEpisodeId = null;

          if (
            (show as any).seasons &&
            Array.isArray((show as any).seasons) &&
            (show as any).seasons.length > 0
          ) {
            const firstSeason = (show as any).seasons[0];
            firstEpisodeId = firstSeason.episodes?.[0]?.id;
          }

          if (!firstEpisodeId) {
            firstEpisodeId = show.episodes?.[0]?.id;
          }

          navigation.navigate('VideoFeedScreen', {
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
      visibleSectionKeys,
    ]
  );

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      // Track which sections are currently visible in viewport
      const visible = new Set(viewableItems.map((item) => (item.item as Section).key));
      setVisibleSectionKeys(visible);

      // Header is visible if first item (index 0) is visible or if scrolled to top
      const firstItemVisible = viewableItems.some((item) => item.index === 0);
      setIsHeaderVisible(firstItemVisible || viewableItems.length === 0);
    },
    []
  );

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 10, // Consider visible when 10% is showing
    minimumViewTime: 100,
  }).current;

  // Build Coming Soon carousel data for a given genre index
  const getCarouselDataForGenre = useCallback(
    (genreIndex: number) => {
      const genreName = genres[genreIndex]?.name;
      const isNew = genreName === t('home_screen.new_genre');
      if (isNew || !genreName) return [];

      const data = homeDataWithContextOverlay[genreIndex];
      if (!data?.coming_soon?.items) return [];

      return data.coming_soon.items
        .filter((show: Show) => show?.genre?.name?.toLowerCase() === genreName.toLowerCase())
        .map((show: Show) => ({
          id: show.id,
          title: show.title,
          thumbnail_url: show.thumbnail,
          genre: {
            name: show.genre?.name || 'Comedy',
            tag_image: show.genre?.tag_image,
          },
          episode_count: show.episode_count,
          reserved_count: show.reserved_count,
          description: show.description,
        }));
    },
    [genres, homeDataWithContextOverlay, t]
  );

  const handleSeriesPress = useCallback(
    (showId: number, episodeId: number) => {
      navigation.navigate('VideoFeedScreen', { showId, episodeId });
    },
    [navigation]
  );

  const renderListHeader = useCallback(
    (genreIndex: number) => {
      const isActive = genreIndex === activeGenreIndex;
      const genreId = genres[genreIndex]?.id ?? null;
      const carouselData = getCarouselDataForGenre(genreIndex);

      return (
        <GenrePageHeader
          isActive={isActive}
          genreId={genreId}
          isFocused={isFocused}
          isHeaderVisible={isHeaderVisible}
          carouselData={carouselData}
          onSeriesPress={handleSeriesPress}
          onReservePress={handleReservePress}
        />
      );
    },
    [
      activeGenreIndex,
      genres,
      getCarouselDataForGenre,
      isFocused,
      isHeaderVisible,
      handleSeriesPress,
      handleReservePress,
    ]
  );

  // Show error fallback if critical data failed to load
  if (hasError && error && sections.length === 0) {
    return (
      <View style={styles.container}>
        <Topbar onPressSearch={goToSearch} onPressCoinPurchase={handleCoinPurchase} />
        <NetworkErrorFallback
          error={error}
          onRetry={() => {
            clearError();
            // Trigger re-fetch by reloading current genre data
            loadHomeDataForGenre(activeGenreIndex, true, true);
          }}
          isRetrying={false}
        />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        <Topbar onPressSearch={goToSearch} onPressCoinPurchase={handleCoinPurchase} />
        <GenreTabs
          ref={genreTabsRef}
          genres={genreNames}
          active={currentGenreName}
          onChange={(newGenreName) => {
            const newIndex = genreNames.indexOf(newGenreName);
            if (newIndex !== -1) {
              setActiveGenreIndex(newIndex);
            }
          }}
        />
        <SwipableGenreContainer
          genres={genreNames}
          activeGenreIndex={activeGenreIndex}
          onGenreChange={(genreIndex) => {
            setActiveGenreIndex(genreIndex);
          }}
          onScrollPosition={(pos) => {
            genreTabsRef.current?.updateScrollPosition(pos);
          }}
        >
          {(_genre, index) => {
            const isActive = index === activeGenreIndex;
            return (
              <FlatList
                ref={isActive ? flatListRef : null}
                key={`genre-${index}`}
                data={sectionsByGenre[index] ?? EMPTY_SECTIONS}
                renderItem={renderRow}
                keyExtractor={(s) => `${index}-${s.key}`}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={renderListHeader(index)}
                scrollEnabled={isActive}
                style={{ flex: 1 }}
                directionalLockEnabled={true}
                horizontal={false}
                refreshing={refreshing}
                onRefresh={onRefresh}
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
              />
            );
          }}
        </SwipableGenreContainer>
        <ReserveDrawer
          visible={drawerVisible}
          onClose={() => setDrawerVisible(false)}
          onReserve={reserveShow}
          onWatchTrailer={handleWatchTrailer}
          isReserved={selectedShow ? isShowReserved(selectedShow.id) : false}
          show={
            selectedShow
              ? {
                  title: selectedShow.title,
                  genre: selectedShow.genre?.name || '',
                  posterUrl: selectedShow.thumbnail,
                  description: selectedShow.description,
                  episodesCount: selectedShow.episode_count || 0,
                  reservedCount: selectedShow.reserved_count || 0,
                }
              : {
                  title: '',
                  genre: '',
                  posterUrl: '',
                  description: '',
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
            // Show success toast
            const currencySymbol = currency === 'INR' ? '₹' : '$';
            showToast(
              t('home_screen.purchase_successful_toast_message'),
              t('home_screen.purchase_successful_toast_sub_message', {
                coinAmount,
                currencySymbol,
                price,
              })
            );

            // Close modal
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
        {coinSystemEnabled && (
          <DailyCheckInPopUp visible={dailyCheckInVisible} onClose={hideDailyCheckInPopup} />
        )}
        <AppUpdatePopUp
          visible={appUpdateVisible}
          onClose={() => setAppUpdateVisible(false)}
          onUpdatePress={() => {
            setAppUpdateVisible(false);
          }}
        />

        {/* Floating festival badge */}
        {/* {festivalBannerVisible && (
          <View style={styles.festivalFloat}>
            <TouchableOpacity activeOpacity={0.8} onPress={openFestival}>
              <View style={styles.festivalBadgeClip}>
                <ChristmasBadge
                  width={styles.festivalBadgeClip.width}
                  height={styles.festivalBadgeClip.height}
                />
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.festivalDismiss}
              onPress={() => setFestivalBannerVisible(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <CancelIcon width={20} height={20} />
            </TouchableOpacity>
          </View>
        )} */}
      </View>
    </ErrorBoundary>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    content: { paddingBottom: 24 },
    tempButton: {
      marginHorizontal: 16,
      marginTop: 8,
      paddingVertical: 12,
      backgroundColor: '#FF6A00',
      borderRadius: 8,
      alignItems: 'center',
    },
    tempButtonText: {
      color: '#fff',
      fontWeight: '600',
    },
    festivalFloat: {
      position: 'absolute',
      bottom: 300,
      right: 16,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 4,
      zIndex: 999,
    },
    festivalDismiss: {
      marginTop: 2,
    },
    // SVG is 78×50 — rendered at 1.5× scale
    festivalBadgeClip: {
      width: 117,
      height: 75,
      overflow: 'hidden',
    },
  });

export default HomeScreen;
