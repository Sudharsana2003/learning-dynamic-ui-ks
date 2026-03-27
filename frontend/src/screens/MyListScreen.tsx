import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';

import {
  View,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Modal,
  Pressable,
  BackHandler,
  Platform,
} from 'react-native';

import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { useTheme } from '../contexts/ThemeContext';

import RemoveIcon from '@assets/MyList/dustBin.svg';

import { LinearGradient } from 'expo-linear-gradient';

import { deleteReservedShows, unbookmarkShow, removeShowsFromFollowing } from 'api/mylist';
import { reserveShowApi } from 'api/home';
import { getTrailersForShow } from 'api/trailer';

import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { useTranslation } from 'react-i18next';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { useFollowing } from '../hooks/useFollowing';
import { useReserved } from '../hooks/useReserved';
import { useCacheScope } from '../hooks/useCacheScope';
import { myListCacheService } from '../services/cache/MyListCacheService';
import { TabParamList } from '../types/navigation';

import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../utils/responsiveUtils';

import { trackEvent, trackScreenView } from '@/services/posthog';
import ReservedTabContent from '../components/myList/ReservedTabContent';
import FollowingTabContent from '../components/myList/FollowingTabContent';
import ReserveDrawer from '../components/home/ReserveDrawer';
import { useExploreNavigation } from '../contexts/ExploreNavigationContext';
import { useShowActions } from '../contexts/ShowActionsContext';
import StyledReservedPopup from '../components/StyledReservedPopup';
import { ThemeColors } from '../theme/colors';
import { TabKey, ReservationItem, TrendingShow, FollowingShow } from '../types/myList';
import { Show } from '../types/types';

const Tab = createMaterialTopTabNavigator<{
  following: undefined;
  reserved: undefined;
}>();

export default function MyListScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<TabParamList, 'My List'>>();
  const { t } = useTranslation();
  const { handleError } = useErrorHandling('MyListScreen');
  const { colors } = useTheme();
  const { setExploreNavigation } = useExploreNavigation();
  const {
    addReservedShow,
    removeReservedShow,
    setReservedShows,
    setBookmarkedShows,
    addBookmarkedShow,
    removeBookmarkedShow,
    isShowReserved,
  } = useShowActions();
  const cacheScope = useCacheScope();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Get initial tab from route params (e.g., when navigating from Profile)
  const initialTab = route.params?.initialTab || 'following';

  const [tabKey, setTabKey] = useState<TabKey>(initialTab);
  const isFollowingFocused = tabKey === 'following';
  const isReservedFocused = tabKey === 'reserved';

  const {
    following,
    trending,
    isLoading: loadingFollowing,
    refreshFollowing: refreshFollowingCache,
    invalidateCache: invalidateFollowingCache,
    optimisticRemove,
    optimisticRevert,
  } = useFollowing(true, isFollowingFocused);

  const {
    reserved,
    comingSoon,
    isLoading: loadingReserved,
    refreshReserved: refreshReservedCache,
    refreshComingSoon: refreshComingSoonCache,
    invalidateCache: invalidateReservedCache,
  } = useReserved(true, isReservedFocused);

  // Sync following → ShowActionsContext
  useEffect(() => {
    if (following.length > 0) {
      const bookmarkedIds = following.map((item: FollowingShow) => item.id);
      setBookmarkedShows(bookmarkedIds);
    }
  }, [following, setBookmarkedShows]);

  // Sync reserved → ShowActionsContext
  useEffect(() => {
    if (reserved.length > 0) {
      const reservedIds = reserved.map((item: ReservationItem) => item.show.id);
      setReservedShows(reservedIds);
    }
  }, [reserved, setReservedShows]);

  const [isChoosing, setChoosing] = useState(false);

  const [selectedShows, setSelectedShows] = useState<number[]>([]);

  const [showConfirm, setShowConfirm] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tabLabelWidths, setTabLabelWidths] = useState<{
    [key: string]: number;
  }>({});
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [selectedShow, setSelectedShow] = useState<Show | null>(null);
  const [popupVisible, setPopupVisible] = useState(false);
  const [popupConfig, setPopupConfig] = useState({
    title: '',
    message: '',
    confirmButtonText: '',
    cancelButtonText: '',
    onConfirm: () => {},
  });

  const followingListRef = useRef<FlatList<FollowingShow>>(null);
  const activePress = useRef<{ id: number; ts: number } | null>(null);
  const lastToggleCall = useRef<{ id: number; timestamp: number } | null>(null);
  const frameProcessedIds = useRef<Set<number>>(new Set());
  const tabNavigationRef = useRef<any>(null);

  //For choosing the appropriate tab when navigated with params

  useFocusEffect(
    useCallback(() => {
      const targetTab = route.params?.initialTab;
      if (targetTab && tabNavigationRef.current) {
        tabNavigationRef.current.navigate(targetTab);
        navigation.setParams({ initialTab: undefined });
      }
    }, [route.params?.initialTab, navigation])
  );

  // Refresh on screen focus (respects cache - won't force refresh)
  useFocusEffect(
    useCallback(() => {
      refreshFollowingCache(false);
      refreshReservedCache(false);
      refreshComingSoonCache(false);
    }, [refreshFollowingCache, refreshReservedCache, refreshComingSoonCache])
  );

  useEffect(() => {
    let raf: number;
    const loop = () => {
      frameProcessedIds.current.clear();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    navigation.setOptions({
      tabBarStyle: {
        height: scaleSize(70),
        paddingBottom: getResponsiveSpacing(8),
        paddingTop: getResponsiveSpacing(4),
        backgroundColor: colors.background.primary,
        borderBlockStartColor: colors.background.primary,
        display: isChoosing ? 'none' : 'flex',
      },
    });
  }, [isChoosing, navigation, colors]);

  useEffect(() => {
    trackScreenView('MyList', {
      active_tab: tabKey,
      following_count: following.length,
      reserved_count: reserved.length,
      trending_count: trending.length,
      platform: Platform.OS,
    });
  }, [tabKey, following.length, reserved.length, trending.length]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (tabKey === 'following') await refreshFollowingCache(true);
      else if (tabKey === 'reserved') {
        await refreshReservedCache(true);
        await refreshComingSoonCache(true);
      }
    } catch {
    } finally {
      setRefreshing(false);
    }
  }, [tabKey, refreshFollowingCache, refreshReservedCache, refreshComingSoonCache]);

  // Refresh data when switching tabs (cache-respecting, not forced)
  useEffect(() => {
    if (isChoosing) return;
    if (tabKey === 'following') refreshFollowingCache(false);
    else if (tabKey === 'reserved') {
      refreshReservedCache(false);
      refreshComingSoonCache(false);
    }
  }, [tabKey, refreshFollowingCache, refreshReservedCache, refreshComingSoonCache, isChoosing]);

  const toggleSelect = useCallback(
    (id: number) => {
      const now = Date.now();

      if (frameProcessedIds.current.has(id)) return;
      frameProcessedIds.current.add(id);

      if (
        lastToggleCall.current &&
        lastToggleCall.current.id === id &&
        now - lastToggleCall.current.timestamp < 50
      )
        return;
      lastToggleCall.current = { id, timestamp: now };

      setSelectedShows((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    },
    [tabKey]
  );

  const enterChoose = useCallback(() => {
    setChoosing(true);
    setSelectedShows([]);
  }, []);

  const exitChoose = useCallback(() => {
    setChoosing(false);
    setSelectedShows([]);
  }, []);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isChoosing) {
        exitChoose();
        return true;
      }
      return false;
    });
    return () => backHandler.remove();
  }, [isChoosing, exitChoose]);

  const onRemoveConfirmed = async () => {
    try {
      if (tabKey === 'following') {
        if (!selectedShows.length) return;
        const showIdsToRemove = selectedShows
          .map((bookmarkId) => {
            const followingItem = following.find((f) => f.id === bookmarkId);
            return followingItem?.show?.id || followingItem?.id;
          })
          .filter((id): id is number => id !== undefined);

        if (!showIdsToRemove.length) return;

        await removeShowsFromFollowing(showIdsToRemove);
        await trackEvent('shows_removed_from_following', {
          count: showIdsToRemove.length,
          show_ids: showIdsToRemove,
          platform: Platform.OS,
        });
        // Update MMKV cache + hook state to match — don't force refresh (backend cache may be stale)
        for (const showId of showIdsToRemove) {
          await myListCacheService.optimisticRemoveFollowing(cacheScope, showId);
          optimisticRemove(showId);
          removeBookmarkedShow(showId);
        }
      } else if (tabKey === 'reserved') {
        if (!selectedShows.length) return;
        const showIdsToRemove = selectedShows
          .map((reservationId) => {
            const reservation = reserved.find((r) => r.id === reservationId);
            return reservation?.show?.id;
          })
          .filter((id): id is number => id !== undefined);

        if (!showIdsToRemove.length) return;

        await deleteReservedShows(showIdsToRemove);
        await trackEvent('shows_removed_from_reserved', {
          count: showIdsToRemove.length,
          show_ids: showIdsToRemove,
          platform: Platform.OS,
        });
        // Update MMKV cache to match — don't force refresh (backend cache may be stale)
        for (const showId of showIdsToRemove) {
          await myListCacheService.optimisticRemoveReserved(cacheScope, showId);
          removeReservedShow(showId);
        }
        // Re-read MMKV so hook state reflects the removal
        await refreshReservedCache(false);
      }
      setShowConfirm(false);
      exitChoose();
    } catch (error) {
      handleError(error, 'removeItems', {
        showAlert: true,
        fallbackMessage: t('my_list_screen.failed_to_remove_items'),
        retryCallback: onRemoveConfirmed,
      });
    }
  };

  const handleBookmarkShow = useCallback(
    async (showId: number) => {
      // 1. Optimistic UI: remove from list + context immediately
      const previousFollowing = following;
      optimisticRemove(showId);
      removeBookmarkedShow(showId);

      try {
        // 2. Await API call
        await unbookmarkShow(showId);

        // 3. On success: update MMKV cache to match UI
        await myListCacheService.optimisticRemoveFollowing(cacheScope, showId);

        trackEvent('show_unbookmarked', {
          show_id: showId,
          from: 'my_list_following',
          platform: Platform.OS,
        }).catch(() => {});
      } catch (error) {
        // 4. On failure: full rollback (UI + context). Cache was never touched.
        optimisticRevert(previousFollowing);
        addBookmarkedShow(showId);
        handleError(error, 'handleBookmarkShow', {
          showAlert: true,
          fallbackMessage: t('my_list_screen.failed_to_unbookmark_show'),
        });
      }
    },
    [
      following,
      optimisticRemove,
      optimisticRevert,
      removeBookmarkedShow,
      addBookmarkedShow,
      handleError,
      t,
      cacheScope,
    ]
  );

  const showPopup = useCallback((config: typeof popupConfig) => {
    setPopupConfig(config);
    setPopupVisible(true);
  }, []);

  const hidePopup = useCallback(() => {
    setPopupVisible(false);
  }, []);

  const handleReservePress = useCallback(
    async (show: TrendingShow) => {
      if (!show.is_coming_soon) {
        navigation.navigate('VideoFeedScreen', { showId: show.id });
        return;
      }

      const fullShow: Show = {
        id: show.id,
        title: show.title,
        thumbnail: show.thumbnail || '',
        genre: {
          id: show.genre?.id || 0,
          name: show.genre?.name || '',
          is_active: true,
          display_order: 0,
        },
        is_coming_soon: show.is_coming_soon || false,
        description: show.description || '',
        episode_count: show.episode_count || 0,
        reserved_count: show.reserved_count || 0,
        created_at: '',
        tags: '',
        episodes: [],
      };

      try {
        const trailersResponse = await getTrailersForShow(fullShow.id);
        if (trailersResponse.data) {
          fullShow.trailers = trailersResponse.data;
        }
      } catch (error) {
        console.error('Failed to fetch trailers for show:', fullShow.id, error);
      }

      setSelectedShow(fullShow);
      setDrawerVisible(true);
    },
    [navigation]
  );

  const reserveShow = useCallback(async () => {
    if (!selectedShow) return;
    const isCurrentlyReserved = reserved.some((item) => item.show?.id === selectedShow.id);

    // 1. Optimistic context update (instant UI feedback)
    if (isCurrentlyReserved) {
      removeReservedShow(selectedShow.id);
    } else {
      addReservedShow(selectedShow.id);
    }
    setDrawerVisible(false);

    try {
      // 2. Await API call
      if (isCurrentlyReserved) {
        await deleteReservedShows([selectedShow.id]);
      } else {
        await reserveShowApi(selectedShow.id);
      }

      // 3. On success: update MMKV cache to match UI
      if (isCurrentlyReserved) {
        await myListCacheService.optimisticRemoveReserved(cacheScope, selectedShow.id);
      } else {
        await myListCacheService.optimisticAddReserved(cacheScope, {
          id: selectedShow.id,
          title: selectedShow.title,
          description: selectedShow.description,
          thumbnail: selectedShow.thumbnail,
          genre: selectedShow.genre,
          is_coming_soon: selectedShow.is_coming_soon,
          episode_count: selectedShow.episode_count,
          reserved_count: selectedShow.reserved_count,
        });
      }
      // Re-read MMKV so hook state reflects the change
      await refreshReservedCache(false);
      // Refresh coming soon (reservation changes which shows appear here)
      await refreshComingSoonCache(true);
    } catch (e) {
      // 4. On failure: revert context (cache was never touched)
      if (isCurrentlyReserved) {
        addReservedShow(selectedShow.id);
      } else {
        removeReservedShow(selectedShow.id);
      }
      showPopup({
        title: isCurrentlyReserved
          ? t('my_list_screen.unreserve_failed_alert_title')
          : t('home_screen.reserve_failed_alert_title'),
        message: isCurrentlyReserved
          ? t('my_list_screen.unreserve_failed_alert_message')
          : t('home_screen.reserve_failed_alert_message'),
        confirmButtonText: t('common.ok'),
        cancelButtonText: '',
        onConfirm: hidePopup,
      });
    }
  }, [
    selectedShow,
    reserved,
    t,
    showPopup,
    hidePopup,
    addReservedShow,
    removeReservedShow,
    cacheScope,
    refreshComingSoonCache,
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

  const removeDisabled = () => {
    if (!isChoosing) return true;
    return selectedShows.length === 0;
  };

  const renderHeader = () => {
    if (isChoosing) {
      return (
        <View style={[styles.header, { backgroundColor: colors.background.primary }]}>
          <View style={styles.headerSpacer} />
          <GlobalText style={styles.chooseText}>{t('my_list_screen.choose_header')}</GlobalText>
          <View style={styles.headerRightContainer}>
            <TouchableOpacity onPress={exitChoose}>
              <GlobalText style={styles.cancelText}>{t('common.close')}</GlobalText>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={styles.container}>
      {renderHeader()}
      <Tab.Navigator
        initialRouteName={initialTab}
        screenOptions={{
          swipeEnabled: !isChoosing,
          tabBarStyle: {
            backgroundColor: colors.background.primary,
            paddingRight: scaleSize(16),
          },
          tabBarLabelStyle: {
            fontSize: scaleFontSize(14),
            color: colors.text.primary,
            textTransform: 'none',
          },
          tabBarItemStyle: { width: 'auto' },
        }}
        tabBar={(props) => {
          if (!tabNavigationRef.current) {
            tabNavigationRef.current = props.navigation;
          }
          return (
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
                marginBottom: scaleSize(4),
                display: isChoosing ? 'none' : 'flex',
                backgroundColor: colors.background.primary,
              }}
            >
              {props.state.routes.map((route, index) => {
                const isFocused = props.state.index === index;
                const onPress = () => {
                  const event = props.navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!isFocused && !event.defaultPrevented) props.navigation.navigate(route.name);
                };
                const label =
                  route.name === 'following'
                    ? t('my_list_screen.following_tab')
                    : t('my_list_screen.reserved_tab');

                return (
                  <TouchableOpacity
                    key={route.key}
                    onPress={onPress}
                    style={{
                      flex: 1,
                      justifyContent: 'center',
                      alignItems: 'center',
                      paddingVertical: scaleSize(12),
                    }}
                  >
                    <GlobalText
                      style={{
                        fontSize: scaleFontSize(14),
                        fontWeight: '600',
                        color: isFocused ? colors.text.primary : colors.text.muted,
                        textTransform: 'none',
                        textAlign: 'center',
                      }}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      onLayout={(e) => {
                        const w = e.nativeEvent.layout.width;
                        setTabLabelWidths((prev) =>
                          prev[route.key] === w ? prev : { ...prev, [route.key]: w }
                        );
                      }}
                    >
                      {label}
                    </GlobalText>
                    {isFocused && (
                      <View
                        style={{
                          position: 'absolute',
                          bottom: 0,
                          height: 3,
                          backgroundColor: colors.brand.primary,
                          borderRadius: 1.5,
                          width: tabLabelWidths[route.key] || 0,
                        }}
                      />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          );
        }}
        screenListeners={{
          state: (e) => {
            const route = e.data.state.routes[e.data.state.index];
            const newKey = route.name as TabKey;
            if (newKey !== tabKey) setTabKey(newKey);
          },
        }}
      >
        <Tab.Screen name="following" options={{ tabBarLabel: t('my_list_screen.following_tab') }}>
          {() => (
            <FollowingTabContent
              loading={loadingFollowing}
              data={following}
              refreshing={refreshing}
              trending={trending}
              isChoosing={isChoosing}
              selectedShows={selectedShows}
              onRefresh={onRefresh}
              onToggleSelect={toggleSelect}
              onBookmarkPress={handleBookmarkShow}
              enterChoose={enterChoose}
              navigation={navigation}
              t={t}
              listRef={followingListRef}
              activePressRef={activePress}
              colors={colors}
              styles={styles}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="reserved" options={{ tabBarLabel: t('my_list_screen.reserved_tab') }}>
          {() => (
            <ReservedTabContent
              loading={loadingReserved}
              data={reserved}
              refreshing={refreshing}
              isChoosing={isChoosing}
              selectedShows={selectedShows}
              comingSoonShows={comingSoon}
              onRefresh={onRefresh}
              onToggleSelect={toggleSelect}
              onReservePress={handleReservePress}
              enterChoose={enterChoose}
              navigation={navigation}
              t={t}
              activePressRef={activePress}
              colors={colors}
              styles={styles}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>

      {isChoosing && !removeDisabled() && (
        <View style={styles.removeBarWrap}>
          <TouchableOpacity
            style={[styles.removeBarBtn, { backgroundColor: colors.background.primary }]}
            onPress={() => setShowConfirm(true)}
            activeOpacity={0.8}
          >
            <RemoveIcon width={scaleSize(20)} height={scaleSize(18)} color={colors.text.primary} />
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('my_list_screen.remove_button')}
            </GlobalText>
          </TouchableOpacity>
        </View>
      )}

      <Modal visible={showConfirm} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.background.secondary, borderColor: colors.border.primary },
            ]}
          >
            <GlobalText
              style={[typography.heading2, styles.modalTitle, { color: colors.text.primary }]}
            >
              {t('my_list_screen.remove_videos_modal_title')}
            </GlobalText>
            <GlobalText
              style={[typography.bodyText, styles.modalBody, { color: colors.text.muted }]}
            >
              {t('my_list_screen.remove_videos_modal_body')}
            </GlobalText>
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.cancelBtn, { borderColor: colors.brand.primary }]}
                onPress={() => setShowConfirm(false)}
              >
                <GlobalText style={[typography.bodyText, { color: colors.brand.primary }]}>
                  {t('my_list_screen.cancel_button')}
                </GlobalText>
              </Pressable>
              <Pressable onPress={onRemoveConfirmed} style={styles.confirmBtnWrapper}>
                <LinearGradient
                  colors={[
                    colors.brand.gradientStart,
                    colors.brand.gradientMid,
                    colors.brand.gradientEnd,
                  ]}
                  locations={[0, 0.3, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.confirmBtnGradient}
                >
                  <GlobalText style={styles.confirmBtnText}>
                    {t('my_list_screen.remove_button')}
                  </GlobalText>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    header: {
      paddingTop: scaleSize(12),
      paddingHorizontal: scaleSize(16),
      paddingBottom: scaleSize(8),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerSpacer: {
      flex: 1,
    },
    chooseText: {
      ...typography.heading2,
      textAlign: 'center',
      flex: 1,
      fontSize: scaleFontSize(16),
      color: colors.text.primary,
    },
    headerRightContainer: {
      flex: 1,
      alignItems: 'flex-end',
    },
    cancelText: {
      ...typography.heading2,
      fontSize: scaleFontSize(16),
      color: colors.text.primary,
    },
    row: { flexDirection: 'row', gap: scaleSize(12), alignItems: 'center' },
    poster: {
      width: scaleSize(81),
      height: scaleSize(113),
      borderRadius: scaleSize(8),
      backgroundColor: '#202020',
      overflow: 'hidden',
    },
    genre: { color: '#929596', marginTop: scaleSize(2) },
    ep: { color: '#929596', marginTop: scaleSize(4) },
    removeBarWrap: {
      position: 'absolute',
      right: scaleSize(16),
      bottom: scaleSize(100),
    },
    removeBarBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
      paddingVertical: scaleSize(8),
      paddingHorizontal: scaleSize(16),
      borderRadius: scaleSize(10),
    },
    onlineContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scaleSize(4),
      backgroundColor: colors.background.tertiary,
      borderRadius: scaleSize(15),
      alignSelf: 'flex-start',
      paddingHorizontal: scaleSize(6),
      paddingVertical: scaleSize(4),
      marginTop: scaleSize(10),
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.6)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: scaleSize(24),
    },
    modalCard: {
      width: '100%',
      backgroundColor: colors.background.secondary,
      borderRadius: scaleSize(14),
      padding: scaleSize(20),
      borderWidth: 1,
      borderColor: colors.border.primary,
    },
    modalTitle: { textAlign: 'center' },
    modalBody: {
      color: colors.text.muted,
      marginTop: scaleSize(8),
      lineHeight: scaleSize(20),
      textAlign: 'center',
    },
    modalActions: {
      marginTop: scaleSize(20),
      flexDirection: 'row',
      justifyContent: 'center',
      gap: scaleSize(12),
    },
    cancelBtn: {
      paddingVertical: scaleSize(10),
      paddingHorizontal: scaleSize(22),
      borderRadius: scaleSize(10),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      alignItems: 'center',
    },
    confirmBtn: {
      paddingVertical: scaleSize(10),
      paddingHorizontal: scaleSize(22),
      borderRadius: scaleSize(10),
      alignItems: 'center',
    },
    image: { width: '100%', height: '100%', borderRadius: scaleSize(8) },
    skeletonPoster: { backgroundColor: colors.background.skeleton },
    skeletonLine: {
      height: scaleSize(16),
      backgroundColor: colors.background.skeleton,
      borderRadius: scaleSize(4),
    },
    emptyStateContainer: {
      alignItems: 'center',
      paddingHorizontal: scaleSize(40),
      paddingVertical: scaleSize(60),
    },
    emptyStateIcon: {
      marginBottom: scaleSize(24),
      opacity: 0.8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyStateTitle: {
      fontSize: scaleFontSize(18),
      fontWeight: '400',
      color: colors.text.secondary,
      textAlign: 'center',
      marginBottom: scaleSize(32),
    },
    discoverMoreButton: { borderRadius: scaleSize(10), overflow: 'hidden' },
    discoverMoreGradient: {
      paddingVertical: scaleSize(12),
      paddingHorizontal: scaleSize(24),
      alignItems: 'center',
      justifyContent: 'center',
    },
    discoverMoreText: {
      color: 'white',
      fontSize: scaleFontSize(16),
      fontWeight: '600',
    },
    exploreButtonContainer: {
      marginBottom: scaleSize(40),
      alignItems: 'center',
    },
    exploreButton: {
      paddingHorizontal: scaleSize(24),
      paddingVertical: scaleSize(8),
      borderRadius: scaleSize(10),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    exploreButtonText: {
      ...typography.bodyText,
      color: 'white',
      fontWeight: '400',
    },
    textBox: {
      width: 284.52,
      height: 100,
      gap: 8,
    },
    titleText: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 16,
      lineHeight: 16,
      color: colors.text.primary,
    },
    descriptionText: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 16,
      lineHeight: 16,
      color: '#929596',
      marginTop: 8,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 8,
    },

    genreText: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 16,
      lineHeight: 16,
      color: '#5C5C5C',
    },

    episodeBadge: {
      backgroundColor: '#2A2A2A',
      borderRadius: 5,
      paddingTop: scaleSize(2),
      paddingRight: scaleSize(6),
      paddingBottom: scaleSize(2),
      paddingLeft: scaleSize(6),
      gap: scaleSize(4),
    },

    episodeText: {
      fontFamily: 'Roboto',
      fontWeight: '400',
      fontSize: 16,
      lineHeight: 16,
      color: '#929596',
    },
    rowContainer: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      position: 'relative', // ✅ anchor for absolute icon
      gap: 12,
      width: '100%',
      paddingRight: 60,
    },

    addToListIcon: {
      position: 'absolute',
      right: 24,
      top: 0, // ✅ start from top of row
      marginTop: 2, // ✅ fine-tune to match title baseline
      opacity: 1,
    },
    bottomActionBar: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(12),
      paddingBottom: scaleSize(24),
      backgroundColor: colors.background.primary,
      borderTopWidth: 1,
      borderTopColor: colors.border.primary,
      flexDirection: 'row',
      justifyContent: 'flex-end',
    },
    confirmBtnWrapper: {
      borderRadius: scaleSize(10),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      overflow: 'hidden',
    },
    confirmBtnGradient: {
      paddingVertical: scaleSize(10),
      paddingHorizontal: scaleSize(22),
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmBtnText: {
      ...typography.bodyText,
      color: '#FFFFFF',
      fontWeight: '600',
    },
  });
