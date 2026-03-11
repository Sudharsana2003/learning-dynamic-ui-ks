import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  FlatList,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import PagerView from 'react-native-pager-view';
import GlobalText from '../components/common/GlobalText';
import BackButton from '../components/StyledBackButton';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { typography } from 'theme/typography';
import { loadMoreSectionData } from '../api/home';
import { RootStackParamList } from '../types/navigation';
import { scaleFontSize, scaleSize } from '../utils/responsiveUtils';

type RouteParams = RouteProp<RootStackParamList, 'GenreScreen'>;
type NavigationProp = NativeStackNavigationProp<RootStackParamList>;
type Tab = 'trending' | 'latest';

type ShowItem = {
  id: number;
  title: string;
  thumbnail?: string;
  description?: string;
  episode_count?: number;
};

type TabData = {
  items: ShowItem[];
  page: number;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
};

const SECTION_MAP: Record<Tab, string> = {
  trending: 'trending',
  latest: 'latest_releases',
};

const TABS: Tab[] = ['trending', 'latest'];
const TAB_INDEX: Record<Tab, number> = { trending: 0, latest: 1 };
const INDEX_TAB: Record<number, Tab> = { 0: 'trending', 1: 'latest' };
const PAGE_LIMIT = 20;

const initialTabData: TabData = {
  items: [],
  page: 1,
  hasMore: true,
  isLoading: false,
  isLoadingMore: false,
};

const GenreScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteParams>();
  const { genreId, genreName } = route.params;

  const [activeTab, setActiveTab] = useState<Tab>('trending');
  const [tabData, setTabData] = useState<Record<Tab, TabData>>({
    trending: { ...initialTabData },
    latest: { ...initialTabData },
  });

  const pagerRef = useRef<PagerView>(null);

  const fetchForTab = useCallback(
    async (tab: Tab, pageNum: number, reset = false) => {
      // Guard: don't start if already loading
      setTabData((prev) => {
        const cur = prev[tab];
        if (pageNum === 1 && cur.isLoading) return prev;
        if (pageNum > 1 && cur.isLoadingMore) return prev;
        return {
          ...prev,
          [tab]: {
            ...cur,
            isLoading: pageNum === 1,
            isLoadingMore: pageNum > 1,
          },
        };
      });

      try {
        const section = SECTION_MAP[tab];
        const response = await loadMoreSectionData(section, pageNum, PAGE_LIMIT, genreId);
        const data = response.data;

        // loadMoreSectionData returns { items: [...], pagination: {...} } directly
        const rawItems: any[] = data?.items ?? [];
        const items: ShowItem[] = rawItems.map((item: any) => ({
          id: item.id,
          title: item.title,
          thumbnail: item.thumbnail,
          description: item.description,
          episode_count: item.episode_count,
        }));

        setTabData((prev) => ({
          ...prev,
          [tab]: {
            items: reset || pageNum === 1 ? items : [...prev[tab].items, ...items],
            page: pageNum,
            hasMore: data?.pagination?.has_next_page ?? items.length === PAGE_LIMIT,
            isLoading: false,
            isLoadingMore: false,
          },
        }));
      } catch (error) {
        console.error('[GenreScreen] fetch error:', error);
        setTabData((prev) => ({
          ...prev,
          [tab]: { ...prev[tab], isLoading: false, isLoadingMore: false },
        }));
      }
    },
    [genreId]
  );

  // Load both tabs upfront so swiping feels instant
  useEffect(() => {
    fetchForTab('trending', 1, true);
    fetchForTab('latest', 1, true);
  }, [fetchForTab]);

  // Tab chip press → sync PagerView
  const handleTabPress = useCallback((tab: Tab) => {
    setActiveTab(tab);
    pagerRef.current?.setPage(TAB_INDEX[tab]);
  }, []);

  // PagerView swipe → sync tab highlight
  const handlePageSelected = useCallback((e: any) => {
    const newIndex: number = e.nativeEvent.position;
    setActiveTab(INDEX_TAB[newIndex]);
  }, []);

  const handleLoadMore = useCallback(
    (tab: Tab) => {
      const cur = tabData[tab];
      if (!cur.hasMore || cur.isLoadingMore || cur.isLoading) return;
      fetchForTab(tab, cur.page + 1);
    },
    [tabData, fetchForTab]
  );

  const handleShowPress = (showId: number) => {
    navigation.navigate('VideoFeedScreen', { showId });
  };

  const renderShow = ({ item }: { item: ShowItem }) => (
    <TouchableOpacity
      style={styles.showRow}
      onPress={() => handleShowPress(item.id)}
      activeOpacity={0.7}
    >
      <View style={[styles.thumbnail, { backgroundColor: colors.background.card }]}>
        {item.thumbnail ? (
          <Image
            source={{ uri: item.thumbnail }}
            style={StyleSheet.absoluteFillObject}
            resizeMode="cover"
          />
        ) : null}
      </View>

      <View style={styles.showInfo}>
        <GlobalText
          style={[
            typography.heading2,
            { color: colors.text.primary, fontSize: scaleFontSize(16), marginBottom: scaleSize(6) },
          ]}
          numberOfLines={2}
        >
          {item.title}
        </GlobalText>

        {!!item.description && (
          <GlobalText
            style={[
              typography.bodyText,
              {
                color: colors.text.secondary,
                fontSize: scaleFontSize(13),
                lineHeight: scaleFontSize(18),
                marginBottom: scaleSize(8),
              },
            ]}
            numberOfLines={3}
          >
            {item.description}
          </GlobalText>
        )}

        {!!item.episode_count && (
          <GlobalText
            style={[
              typography.smallText,
              { color: colors.text.muted, fontSize: scaleFontSize(12) },
            ]}
          >
            {item.episode_count} Episodes
          </GlobalText>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      {/* Header */}
      <View style={styles.header}>
        <BackButton
          onPress={() => navigation.goBack()}
          color={colors.text.primary}
          label={genreName}
          labelStyle={{
            fontSize: scaleFontSize(20),
            fontWeight: '600',
            fontFamily: 'Roboto_600SemiBold',
          }}
        />
      </View>

      {/* Trending / Latest Tabs */}
      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity key={tab} style={styles.tab} onPress={() => handleTabPress(tab)}>
              <GlobalText
                style={[
                  typography.bodyText,
                  {
                    color: isActive ? colors.text.primary : colors.text.muted,
                    fontWeight: isActive ? '600' : '400',
                  },
                ]}
              >
                {tab === 'trending' ? t('genre_screen.tab_trending') : t('genre_screen.tab_latest')}
              </GlobalText>
              {/* Underline under text only — same pattern as GenreTabs.tsx */}
              <View
                style={[
                  styles.tabUnderline,
                  { backgroundColor: isActive ? colors.status.error : 'transparent' },
                ]}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Swipeable pages — same PagerView used by SwipableGenreContainer */}
      <PagerView
        ref={pagerRef}
        style={styles.pager}
        initialPage={0}
        onPageSelected={handlePageSelected}
        overScrollMode="never"
        offscreenPageLimit={1}
      >
        {TABS.map((tab) => {
          const cur = tabData[tab];
          return (
            <View key={`page-${tab}`} style={styles.page}>
              {cur.isLoading ? (
                <View style={styles.centered}>
                  <ActivityIndicator size="large" color={colors.ui.accent} />
                </View>
              ) : (
                <FlatList
                  data={cur.items}
                  keyExtractor={(item) => String(item.id)}
                  renderItem={renderShow}
                  showsVerticalScrollIndicator={false}
                  style={{ flex: 1 }}
                  contentContainerStyle={styles.listContent}
                  onEndReached={() => handleLoadMore(tab)}
                  onEndReachedThreshold={0.5}
                  ListFooterComponent={
                    cur.isLoadingMore ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.ui.accent}
                        style={{ marginVertical: scaleSize(16) }}
                      />
                    ) : null
                  }
                  ListEmptyComponent={
                    <View style={styles.centered}>
                      <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
                        No shows found
                      </GlobalText>
                    </View>
                  }
                />
              )}
            </View>
          );
        })}
      </PagerView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
  },
  tabBar: {
    flexDirection: 'row',
  },
  tab: {
    paddingHorizontal: scaleSize(20),
    paddingVertical: scaleSize(12),
    alignItems: 'flex-start',
  },
  tabUnderline: {
    height: scaleSize(2),
    borderRadius: scaleSize(2),
    marginTop: scaleSize(6),
    width: '100%',
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
  showRow: {
    flexDirection: 'row',
    padding: scaleSize(16),
  },
  thumbnail: {
    width: scaleSize(100),
    height: scaleSize(130),
    borderRadius: scaleSize(8),
    overflow: 'hidden',
    marginRight: scaleSize(12),
  },
  showInfo: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  listContent: {
    flexGrow: 1,
    paddingBottom: scaleSize(20),
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default GenreScreen;
