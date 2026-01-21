import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';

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
} from 'react-native';

import GlobalText from '../components/common/GlobalText';
import EmptySelectionState from '../components/common/EmptySelectionState';
import * as Haptics from 'expo-haptics';
import { typography } from '../theme/typography';
import { useTheme } from '../contexts/ThemeContext';

import RemoveIcon from '@assets/MyList/dustBin.svg';
import MenuIcon from '@assets/MyList/MultiselectIcon.svg';
import CircleTickIcon from '@assets/MyList/CircleTickIcon.svg';
import UnTickIcon from '@assets/MyList/CircleUncheckIcon.svg';
import RightArrowIcon from '@assets/videoPlayer/RightFullArrowIcon.svg';
import WatchHistoryEmptyIcon from '@assets/MyList/watchHistory.svg';
import ReservedEmptyIcon from '@assets/MyList/ReservedEmpty.svg';
import FollowingIllustration from '@assets/emptyStates/followingIllustration.svg';

import { LinearGradient } from 'expo-linear-gradient';
import AddToListIcon from '@assets/MyList/Add to list.svg';

import {
  deleteReservedShows,
  getFollowingShows,
  getReservedShows,
  getWatchHistory,
  deleteWatchHistory,
  unbookmarkShow,
  removeShowsFromFollowing,
} from 'api/mylist';

import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { useTranslation } from 'react-i18next';
import { useErrorHandling } from '../hooks/useErrorHandling';
import { TabParamList } from '../types/navigation';

import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../utils/responsiveUtils';

import { trackEvent, trackScreenView } from '@/services/posthog';
import TrendingSection from '../components/myList/TrendingSection';
import { ThemeColors } from '../theme/colors';

type TabKey = 'following' | 'history' | 'reserved';

type FollowingShow = {
  id?: number;
  title?: string;
  thumbnail?: string | null;
  genre?: { name?: string } | null;
  description?: string;
  episode_count?: number;
  show?: {
    id: number;
    title: string;
    thumbnail?: string | null;
    genre?: { name?: string } | null;
    description?: string;
    episode_count?: number;
  };
  created_at?: string;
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

const SkeletonItem = ({ colors, styles }: { colors?: any; styles?: any }) => (
  <View style={styles?.row}>
    <View style={[styles?.poster, { backgroundColor: colors?.background?.skeleton }]} />
    <View style={{ flex: 1 }}>
      <View
        style={[
          styles?.skeletonLine,
          { width: '70%', backgroundColor: colors?.background?.skeleton },
        ]}
      />
      <View
        style={[
          styles?.skeletonLine,
          { width: '50%', marginTop: scaleSize(8), backgroundColor: colors?.background?.skeleton },
        ]}
      />
      <View
        style={[
          styles?.skeletonLine,
          { width: '40%', marginTop: scaleSize(4), backgroundColor: colors?.background?.skeleton },
        ]}
      />
    </View>
  </View>
);

const SkeletonLoader = ({
  count = 5,
  colors,
  styles,
}: {
  count?: number;
  colors?: any;
  styles?: any;
}) => (
  <View
    style={{
      paddingHorizontal: scaleSize(16),
      paddingTop: scaleSize(8),
      backgroundColor: colors?.background?.primary,
      flex: 1,
    }}
  >
    {Array.from({ length: count }).map((_, index) => (
      <View key={index}>
        <SkeletonItem colors={colors} styles={styles} />
        {index < count - 1 && <View style={{ height: scaleSize(35) }} />}
      </View>
    ))}
  </View>
);

const FollowingListItem = React.memo(
  ({
    item,
    inChoose,
    isChecked,
    onToggleSelect,
    onNavigate,
    onLongPress,
    onPressIn,
    onPressOut,
    t,
    colors,
    styles,
    onBookmarkPress,
    navigation,
  }: any) => {
    const ep = item.episode;
    const showId = item.show?.id || item.id;
    return (
      <TouchableOpacity
        onPress={() => {
          if (inChoose) {
            onToggleSelect(showId);
          } else {
            navigation.navigate('VideoFeedScreen', { showId });
          }
        }}
        style={styles.rowContainer}
        activeOpacity={0.8}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => onToggleSelect(item.id)}>
            {isChecked ? <CircleTickIcon /> : <UnTickIcon />}
          </TouchableOpacity>
        )}

        <View style={[styles?.poster, { backgroundColor: colors?.background?.tertiary }]}>
          <Image
            source={{ uri: item.show?.thumbnail || item.thumbnail || '' }}
            style={styles.image}
          />
        </View>

        <View style={{ flex: 1 }}>
          <GlobalText style={styles.titleText} numberOfLines={1}>
            {item.show?.title || item.title}
          </GlobalText>

          {(item.show?.description || item.description) && (
            <GlobalText style={styles.descriptionText} numberOfLines={2}>
              {item.show?.description || item.description}
            </GlobalText>
          )}

          <View style={styles.metaRow}>
            {(item.show?.genre?.name || item.genre?.name) && (
              <GlobalText style={styles.genreText}>
                {item.show?.genre?.name || item.genre?.name}
              </GlobalText>
            )}

            {(item.show?.episode_count > 0 || item.episode_count > 0) && (
              <View style={styles.episodeBadge}>
                <GlobalText style={styles.episodeText}>
                  {item.show?.episode_count || item.episode_count} episodes
                </GlobalText>
              </View>
            )}
          </View>
        </View>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation?.();
            onBookmarkPress(item.show?.id || item.id);
            Haptics.selectionAsync();
          }}
          style={styles.addToListIcon}
          activeOpacity={0.7}
        >
          <AddToListIcon width={18} height={23} fill="#CF2E4E" />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  }
);

const FollowingTabContent = React.memo(
  ({
    loading,
    data,
    refreshing,
    trending,
    isChoosing,
    selectedShows,
    onRefresh,
    onToggleSelect,
    onBookmarkPress,
    enterChoose,
    navigation,
    t,
    listRef,
    activePressRef,
    colors,
    styles,
  }: any) => {
    const ItemSeparator = useCallback(() => <View style={{ height: scaleSize(35) }} />, []);

    const renderItem = useCallback(
      ({ item }: { item: FollowingShow }) => {
        const isChecked = selectedShows.includes(item.id || item.show?.id);

        return (
          <FollowingListItem
            item={item}
            inChoose={isChoosing}
            isChecked={isChecked}
            onToggleSelect={() => onToggleSelect(item.id || item.show?.id)}
            onBookmarkPress={onBookmarkPress}
            navigation={navigation}
            styles={styles}
          />
        );
      },
      [isChoosing, selectedShows, onToggleSelect, onBookmarkPress, navigation]
    );

    const navigateToHome = () => {
      trackEvent('my_list_empty_explore_clicked', {
        tab: 'following',
        trending_count: trending.length,
      }).catch(() => {}); // Silent fail for analytics
      navigation.navigate('Home');
    };

    if (loading && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (refreshing && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (data.length === 0) {
      // In choose mode with no data - show simple empty state
      if (isChoosing) {
        return <EmptySelectionState message={t('my_list_screen.no_items_to_select')} />;
      }

      if (trending.length > 0) {
        return (
          <ScrollView
            style={{ backgroundColor: colors?.background?.primary, flex: 1 }}
            contentContainerStyle={{
              paddingTop: scaleSize(8),
              paddingBottom: scaleSize(80),
            }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          >
            <TrendingSection
              title={t('my_list_screen.most_trending_title')}
              data={trending}
              onPressCard={(show) => {
                navigation.navigate('VideoFeedScreen', { showId: show.id });
              }}
            />
          </ScrollView>
        );
      }

      return (
        <ScrollView
          style={{ backgroundColor: colors?.background?.primary, flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <View style={styles?.emptyStateContainer}>
            <FollowingIllustration width={scaleSize(150)} height={scaleSize(150)} />
            <GlobalText style={[styles?.emptyStateTitle, { color: colors?.text?.secondary }]}>
              {t('my_list_screen.empty_state_title')}
            </GlobalText>
            <TouchableOpacity style={styles?.exploreButtonContainer} onPress={navigateToHome}>
              <LinearGradient
                colors={[colors?.brand?.gradientStart, colors?.brand?.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles?.exploreButton}
              >
                <GlobalText style={styles?.exploreButtonText}>
                  {t('my_list_screen.explore_more_button')}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        ref={listRef}
        data={data}
        extraData={selectedShows}
        keyExtractor={(i) => `show:${i.id}`}
        renderItem={renderItem}
        ItemSeparatorComponent={ItemSeparator}
        removeClippedSubviews={false}
        maxToRenderPerBatch={8}
        initialNumToRender={12}
        windowSize={7}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: colors?.background?.primary }}
        refreshing={false}
        onRefresh={onRefresh}
        ListFooterComponent={
          <>
            {trending.length > 0 && (
              <View style={{ marginTop: scaleSize(16), marginHorizontal: -scaleSize(16) }}>
                <TrendingSection
                  title={t('my_list_screen.most_trending_title')}
                  data={trending}
                  onPressCard={(show) => {
                    navigation.navigate('VideoFeedScreen', { showId: show.id });
                  }}
                />
              </View>
            )}
          </>
        }
      />
    );
  }
);

const HistoryTabContent = React.memo(
  ({
    loading,
    data,
    refreshing,
    loadMore,
    isChoosing,
    selectedHistory,
    onRefresh,
    onToggleSelect,
    enterChoose,
    navigation,
    t,
    activePressRef,
    colors,
    styles,
  }: any) => {
    const ItemSeparator = useCallback(() => <View style={{ height: scaleSize(35) }} />, []);

    const renderItem = useCallback(
      ({ item }: { item: HistoryItem }) => {
        const ep = item.episode;
        const isChecked = selectedHistory.includes(item.id);
        return (
          <TouchableOpacity
            onPressIn={() => {
              activePressRef.current = { id: item.id, ts: Date.now() };
            }}
            onPressOut={() => {
              activePressRef.current = null;
            }}
            onPress={() => {
              if (isChoosing) {
                onToggleSelect(item.id, 'history_item_press');
              } else {
                const showId = ep.show?.id;
                if (showId)
                  navigation.navigate('VideoFeedScreen', {
                    showId,
                    episodeId: ep.id,
                  });
              }
            }}
            onLongPress={() => {
              if (!isChoosing) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                enterChoose();
                activePressRef.current = { id: item.id, ts: Date.now() };
                requestAnimationFrame(() => onToggleSelect(item.id, 'history_long_press'));
              }
            }}
            activeOpacity={0.8}
            style={styles?.row}
          >
            {isChoosing && (
              <TouchableOpacity onPress={() => onToggleSelect(item.id, 'history_checkbox')}>
                {isChecked ? (
                  <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
                ) : (
                  <UnTickIcon
                    width={scaleSize(22)}
                    height={scaleSize(22)}
                    color={colors?.icon?.secondary}
                  />
                )}
              </TouchableOpacity>
            )}
            <View style={[styles?.poster, { backgroundColor: colors?.background?.tertiary }]}>
              <Image
                source={{ uri: ep.show?.thumbnail || '' }}
                style={styles?.image}
                resizeMode="cover"
              />
            </View>
            <View style={{ flex: 1 }}>
              <GlobalText style={[typography.bodyText, { color: colors?.text?.primary }]}>
                {ep.show?.title ?? t('my_list_screen.untitled_show')}
              </GlobalText>
              <GlobalText style={[typography.bodyText, { color: colors?.text?.muted }]}>
                {ep.title
                  ? `${t('my_list_screen.ep_prefix')}${ep.episode_number}: ${ep.title}`
                  : `${t('my_list_screen.ep_prefix')}${ep.episode_number}`}
              </GlobalText>
              <GlobalText style={[typography.bodyText, { color: colors?.text?.muted }]}>
                {ep.show?.genre?.name || '—'}
              </GlobalText>
            </View>
          </TouchableOpacity>
        );
      },
      [isChoosing, selectedHistory, t, navigation, enterChoose, onToggleSelect, colors]
    );

    if (loading && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (data.length === 0) {
      // In choose mode with no data - show simple empty state
      if (isChoosing) {
        return <EmptySelectionState message={t('my_list_screen.no_items_to_select')} />;
      }

      return (
        <ScrollView
          style={{ backgroundColor: colors?.background?.primary, flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <View style={styles?.emptyStateContainer}>
            <WatchHistoryEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
            <GlobalText style={[styles?.emptyStateTitle, { color: colors?.text?.secondary }]}>
              No watch history found
            </GlobalText>
            <TouchableOpacity
              style={styles?.exploreButtonContainer}
              onPress={() => navigation.navigate('Home')}
            >
              <LinearGradient
                colors={[colors?.brand?.gradientStart, colors?.brand?.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles?.exploreButton}
              >
                <GlobalText style={styles?.exploreButtonText}>
                  {t('my_list_screen.explore_more_button')}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        data={data}
        extraData={selectedHistory}
        keyExtractor={(i) => `history:${i.id}-${i.watched_at}`}
        renderItem={renderItem}
        ItemSeparatorComponent={ItemSeparator}
        removeClippedSubviews={data.length > 10}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: colors?.background?.primary }}
        refreshing={false}
        onRefresh={onRefresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          <View style={{ alignItems: 'center', paddingVertical: scaleSize(24) }}>
            <GlobalText style={[typography.bodyText, { color: colors?.text?.disabled }]}>
              {t('my_list_screen.no_more_content')}
            </GlobalText>
          </View>
        }
      />
    );
  }
);

const ReservedTabContent = React.memo(
  ({
    loading,
    data,
    refreshing,
    isChoosing,
    selectedShows,
    onRefresh,
    onToggleSelect,
    enterChoose,
    navigation,
    t,
    activePressRef,
    colors,
    styles,
  }: any) => {
    const ItemSeparator = useCallback(() => <View style={{ height: scaleSize(35) }} />, []);

    const renderItem = useCallback(
      ({ item }: { item: ReservationItem }) => {
        const show = item.show;
        const isChecked = selectedShows.includes(item.id);
        return (
          <TouchableOpacity
            onPressIn={() => {
              activePressRef.current = { id: item.id, ts: Date.now() };
            }}
            onPressOut={() => {
              activePressRef.current = null;
            }}
            onPress={() => {
              if (isChoosing) {
                onToggleSelect(item.id, 'reserved_item_press');
              } else {
                if (show?.id && !show.is_coming_soon)
                  navigation.navigate('VideoFeedScreen', { showId: show.id });
              }
            }}
            onLongPress={() => {
              if (!isChoosing) {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                enterChoose();
                activePressRef.current = { id: item.id, ts: Date.now() };
                requestAnimationFrame(() => onToggleSelect(item.id, 'reserved_long_press'));
              }
            }}
            activeOpacity={0.8}
            style={styles?.row}
          >
            {isChoosing && (
              <TouchableOpacity onPress={() => onToggleSelect(item.id, 'reserved_checkbox')}>
                {isChecked ? (
                  <CircleTickIcon width={scaleSize(22)} height={scaleSize(22)} />
                ) : (
                  <UnTickIcon
                    width={scaleSize(22)}
                    height={scaleSize(22)}
                    color={colors?.icon?.secondary}
                  />
                )}
              </TouchableOpacity>
            )}
            <View style={[styles?.poster, { backgroundColor: colors?.background?.tertiary }]}>
              <Image
                source={{ uri: show?.thumbnail || '' }}
                style={styles?.image}
                resizeMode="cover"
              />
            </View>
            <View style={{ flex: 1 }}>
              <GlobalText style={[typography.bodyText, { color: colors?.text?.primary }]}>
                {show?.title ?? t('my_list_screen.untitled_show')}
              </GlobalText>
              <GlobalText style={[typography.bodyText, { color: colors?.text?.muted }]}>
                {show?.genre?.name || '—'}
              </GlobalText>
              {show?.is_coming_soon ? (
                <GlobalText
                  style={[
                    typography.bodyText,
                    { color: colors?.text?.muted, marginTop: scaleSize(10) },
                  ]}
                >
                  {t('my_list_screen.coming_soon')}
                </GlobalText>
              ) : (
                <View
                  style={[
                    styles?.onlineContainer,
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: colors?.background?.tertiary,
                    },
                  ]}
                >
                  <GlobalText style={[typography.bodyText, { color: colors?.text?.muted }]}>
                    {t('my_list_screen.online_watch_now')}
                  </GlobalText>
                  <RightArrowIcon
                    width={scaleSize(14)}
                    height={scaleSize(14)}
                    color={colors?.text?.muted}
                  />
                </View>
              )}
            </View>
          </TouchableOpacity>
        );
      },
      [isChoosing, selectedShows, t, navigation, enterChoose, onToggleSelect, colors]
    );

    if (loading && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (data.length === 0) {
      // In choose mode with no data - show simple empty state
      if (isChoosing) {
        return <EmptySelectionState message={t('my_list_screen.no_items_to_select')} />;
      }

      return (
        <ScrollView
          style={{ backgroundColor: colors?.background?.primary, flex: 1 }}
          contentContainerStyle={{
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(80),
          }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <View style={styles?.emptyStateContainer}>
            <ReservedEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
            <GlobalText style={[styles?.emptyStateTitle, { color: colors?.text?.secondary }]}>
              {t('my_list_screen.no_upcoming_videos_reserved')}
            </GlobalText>
            <TouchableOpacity
              style={styles?.exploreButtonContainer}
              onPress={() => navigation.navigate('Home')}
            >
              <LinearGradient
                colors={[
                  colors?.brand?.gradientStart || '#CF2E4E',
                  colors?.brand?.gradientEnd || '#FF6B35',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles?.exploreButton}
              >
                <GlobalText style={styles?.exploreButtonText}>
                  {t('my_list_screen.explore_more_button')}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      );
    }

    return (
      <FlatList
        data={data}
        extraData={selectedShows}
        keyExtractor={(i) => `reservation:${i.id}`}
        renderItem={renderItem}
        ItemSeparatorComponent={ItemSeparator}
        contentContainerStyle={{
          paddingHorizontal: scaleSize(16),
          paddingTop: scaleSize(8),
          paddingBottom: scaleSize(80),
        }}
        style={{ backgroundColor: colors?.background?.primary }}
        refreshing={false}
        onRefresh={onRefresh}
        ListFooterComponent={
          <View style={{ alignItems: 'center', paddingVertical: scaleSize(24) }}>
            <GlobalText style={[typography.bodyText, { color: colors?.text?.disabled }]}>
              {t('my_list_screen.no_more_content')}
            </GlobalText>
          </View>
        }
      />
    );
  }
);

export default function MyListScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<TabParamList, 'My List'>>();
  const { t } = useTranslation();
  const { handleError } = useErrorHandling('MyListScreen');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Get initial tab from route params (e.g., when navigating from Profile)
  const initialTab = route.params?.initialTab || 'following';

  const [tabKey, setTabKey] = useState<TabKey>(initialTab);
  const [following, setFollowing] = useState<FollowingShow[]>([]);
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

  const [selectedShows, setSelectedShows] = useState<number[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<number[]>([]);

  const [showConfirm, setShowConfirm] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tabLabelWidths, setTabLabelWidths] = useState<{
    [key: string]: number;
  }>({});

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
      history_count: history.length,
      reserved_count: reserved.length,
      trending_count: trending.length,
      platform: Platform.OS,
    });
  }, [tabKey, following.length, history.length, reserved.length, trending.length]);

  const fetchFollowing = useCallback(async () => {
    setLoadingFollowing(true);
    try {
      const res = await getFollowingShows();
      setFollowing(res.data?.following || []);
      setTrending(res.data?.trending || []);
    } catch (error) {
      handleError(error, 'fetchFollowing', {
        showAlert: true,
        fallbackMessage: t('my_list_screen.failed_to_load_following'),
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
      handleError(error, 'fetchReserved', {
        showAlert: true,
        fallbackMessage: t('my_list_screen.failed_to_load_reservations'),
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
        handleError(error, 'fetchHistory', {
          showAlert: page === 1,
          fallbackMessage: t('my_list_screen.failed_to_load_history'),
          retryCallback: page === 1 ? () => fetchHistory(1) : undefined,
        });
        if (page === 1) setHistory([]);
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
  }, [historyPage, historyHasNext, loadingMoreHistory, loadingHistory, fetchHistory]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (tabKey === 'following') await fetchFollowing();
      else if (tabKey === 'reserved') await fetchReserved();
      else await fetchHistory(1);
    } catch {
    } finally {
      setRefreshing(false);
    }
  }, [tabKey, fetchFollowing, fetchReserved, fetchHistory]);

  useEffect(() => {
    if (isChoosing) return;
    if (tabKey === 'following') fetchFollowing();
    else if (tabKey === 'reserved') fetchReserved();
    else fetchHistory(1);
  }, [tabKey, fetchFollowing, fetchReserved, fetchHistory, isChoosing]);

  const toggleSelect = useCallback(
    (id: number, source?: string) => {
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

      if (tabKey === 'following') {
        setSelectedShows((prev) =>
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
      } else if (tabKey === 'reserved') {
        setSelectedShows((prev) =>
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
      } else {
        setSelectedHistory((prev) =>
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
      }
    },
    [tabKey]
  );

  const enterChoose = useCallback(() => {
    setChoosing(true);
    setSelectedShows([]);
    setSelectedHistory([]);
  }, []);

  const exitChoose = useCallback(() => {
    setChoosing(false);
    setSelectedShows([]);
    setSelectedHistory([]);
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
        await removeShowsFromFollowing(selectedShows);
        await trackEvent('shows_removed_from_following', {
          count: selectedShows.length,
          show_ids: selectedShows,
          platform: Platform.OS,
        });
        await fetchFollowing();
      } else if (tabKey === 'reserved') {
        if (!selectedShows.length) return;
        await deleteReservedShows(selectedShows);
        await trackEvent('shows_removed_from_reserved', {
          count: selectedShows.length,
          show_ids: selectedShows,
          platform: Platform.OS,
        });
        await fetchReserved();
      } else {
        if (!selectedHistory.length) return;
        await deleteWatchHistory(selectedHistory);
        await trackEvent('watch_history_deleted', {
          count: selectedHistory.length,
          platform: Platform.OS,
        });
        await fetchHistory(1);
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
      try {
        await unbookmarkShow(showId);
        await trackEvent('show_unbookmarked', {
          show_id: showId,
          from: 'my_list_following',
          platform: Platform.OS,
        });
        setFollowing((prev) => prev.filter((item) => (item.show?.id || item.id) !== showId));
      } catch (error) {
        handleError(error, 'handleBookmarkShow', {
          showAlert: true,
          fallbackMessage: t('my_list_screen.failed_to_unbookmark_show'),
        });
      }
    },
    [handleError, t]
  );

  const removeDisabled = () => {
    if (!isChoosing) return true;
    if (tabKey === 'following') return selectedShows.length === 0;
    else if (tabKey === 'reserved') return selectedShows.length === 0;
    else return selectedHistory.length === 0;
  };

  const renderHeader = () => {
    if (isChoosing) {
      return (
        <View style={[styles.header, { backgroundColor: colors.background.primary }]}>
          <GlobalText
            style={[
              typography.heading2,
              { textAlign: 'center', flex: 1, color: colors.text.primary },
            ]}
          >
            {t('my_list_screen.choose_header')}
          </GlobalText>
          <TouchableOpacity style={{ position: 'absolute', right: 16 }} onPress={exitChoose}>
            <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
              {t('common.close')}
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
                alignItems: 'center',
                marginBottom: scaleSize(4),
                display: isChoosing ? 'none' : 'flex',
                backgroundColor: colors.background.primary,
              }}
            >
              <View style={{ flex: 1 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    flex: 1,
                    justifyContent: 'space-between',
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
                      if (!isFocused && !event.defaultPrevented)
                        props.navigation.navigate(route.name);
                    };
                    let label;
                    if (route.name === 'following') label = t('my_list_screen.following_tab');
                    else if (route.name === 'history')
                      label = t('my_list_screen.watch_history_tab');
                    else label = t('my_list_screen.reserved_tab');

                    return (
                      <TouchableOpacity
                        key={route.key}
                        onPress={onPress}
                        style={{
                          justifyContent: 'center',
                          paddingVertical: scaleSize(12),
                          paddingHorizontal: scaleSize(16),
                          maxWidth: scaleSize(130),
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
                              marginLeft: scaleSize(16),
                              borderRadius: 1.5,
                              width: tabLabelWidths[route.key] || 0,
                            }}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <TouchableOpacity
                style={{
                  padding: scaleSize(12),
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
                onPress={enterChoose}
                activeOpacity={0.7}
              >
                <MenuIcon
                  height={scaleSize(22)}
                  width={scaleSize(22)}
                  color={colors.icon.secondary}
                />
              </TouchableOpacity>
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

        <Tab.Screen name="history" options={{ tabBarLabel: t('my_list_screen.watch_history_tab') }}>
          {() => (
            <HistoryTabContent
              loading={loadingHistory}
              data={history}
              refreshing={refreshing}
              loadMore={loadMoreHistory}
              isChoosing={isChoosing}
              selectedHistory={selectedHistory}
              onRefresh={onRefresh}
              onToggleSelect={toggleSelect}
              enterChoose={enterChoose}
              navigation={navigation}
              t={t}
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
              onRefresh={onRefresh}
              onToggleSelect={toggleSelect}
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
            style={[styles.removeBarBtn, { backgroundColor: colors.background.tertiary }]}
            onPress={() => setShowConfirm(true)}
          >
            <RemoveIcon width={scaleSize(24)} height={scaleSize(20)} color={colors.text.primary} />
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
              <Pressable onPress={onRemoveConfirmed}>
                <LinearGradient
                  colors={[colors.brand.secondary, colors.brand.primary]}
                  start={{ x: 1.5, y: 0.5 }}
                  end={{ x: 0, y: 0 }}
                  style={styles.confirmBtn}
                >
                  <GlobalText style={[typography.bodyText, { color: colors.text.inverse }]}>
                    {t('my_list_screen.remove_button')}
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
    row: { flexDirection: 'row', gap: scaleSize(12), alignItems: 'center' },
    poster: {
      width: 81.48,
      height: 113.83,
      borderRadius: 8,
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
      gap: scaleSize(6),
      paddingVertical: scaleSize(12),
      paddingHorizontal: scaleSize(14),
      borderColor: '#2a2a2a',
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
      borderRadius: scaleSize(30),
      borderWidth: 1,
      borderColor: colors.brand.primary,
      alignItems: 'center',
    },
    confirmBtn: {
      paddingVertical: scaleSize(10),
      paddingHorizontal: scaleSize(22),
      borderRadius: scaleSize(30),
      alignItems: 'center',
    },
    cancelText: { color: '#CF2E4E' },
    confirmText: { color: 'white' },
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
    discoverMoreButton: { borderRadius: scaleSize(25), overflow: 'hidden' },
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
    exploreButtonContainer: { marginBottom: scaleSize(40) },
    exploreButton: {
      paddingHorizontal: scaleSize(24),
      paddingVertical: scaleSize(12),
      borderRadius: scaleSize(25),
      alignItems: 'center',
      justifyContent: 'center',
    },
    exploreButtonText: { ...typography.bodyText, color: 'white' },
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
      color: '#FFFFFF',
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
  });
