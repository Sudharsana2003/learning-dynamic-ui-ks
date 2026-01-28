import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  TextInput,
  FlatList,
  StyleSheet,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import GlobalText from '../components/common/GlobalText';
import BackButton from '../assets/homeScreen/BackButton.svg';
import SearchIcon from '../assets/topBar/Search.svg';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { typography } from 'theme/typography';
import { searchUserProgress, SearchPaginationInfo } from 'api/search';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useScreenAnalytics, useContentAnalytics } from '../hooks/useAnalytics';
import AnalyticsService from '../services/AnalyticsService';
import { scaleSize } from '../utils/responsiveUtils';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { trackScreenView, trackEvent } from '../services/posthog';
import { Platform } from 'react-native';
import SearchResultSkeleton from '../components/SearchResultSkeleton';
import NoSearchIcon from '../assets/searchScreen/noSearch.svg';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

export type Show = {
  genre: any;
  id: number;
  title: string;
  thumbnail?: string | null;
  total_views: number;
};

const SearchScreen = () => {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Show[]>([]);
  const [recommendations, setRecommendations] = useState<Show[]>([]);
  const [pagination, setPagination] = useState<SearchPaginationInfo>({
    has_next_page: false,
    total_count: 0,
    current_page: 1,
    items_per_page: 20,
    total_pages: 1,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<TextInput>(null);

  const navigation = useNavigation<any>();
  const { t } = useTranslation();

  // Initialize analytics
  useScreenAnalytics('SearchScreen');
  const { logSearch, logContentInteraction } = useContentAnalytics();

  // Error handling
  const {
    handleError,
    error: searchError,
    hasError,
    clearError,
  } = useErrorHandling('SearchScreen');

  // Auto-focus search input when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      inputRef.current?.focus();
    }, [])
  );

  // Cleanup timeout on component unmount
  useEffect(() => {
    // Track screen view
    const trackScreen = async () => {
      await trackScreenView('Search');
    };
    trackScreen();

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  /**
   * Performs search or fetches trending shows with pagination support.
   * Handles both search queries and browsing scenarios.
   */
  const performSearch = async (searchQuery: string, page: number = 1, append: boolean = false) => {
    try {
      if (page === 1) {
        setIsLoading(true);
      } else {
        setIsLoadingMore(true);
      }

      const response = await searchUserProgress(searchQuery, page, 20);
      const searchData = response?.data;

      if (searchData) {
        const resultsCount = searchData.results?.length || 0;

        // Track search analytics for new searches (not pagination)
        if (!append && page === 1) {
          logSearch(searchQuery, resultsCount);

          // Track search in PostHog
          await trackEvent('search_performed', {
            query: searchQuery,
            results_count: resultsCount,
            total_count: searchData.pagination?.total_count || 0,
            has_results: resultsCount > 0,
            platform: Platform.OS,
          });

          // Track additional search metadata
          AnalyticsService.logEvent('search_performed', {
            query: searchQuery,
            results_count: resultsCount,
            total_count: searchData.pagination?.total_count || 0,
            search_timestamp: new Date().toISOString(),
            has_results: resultsCount > 0,
          });
        }

        if (append) {
          // Append new results for pagination
          setResults((prev) => [...prev, ...searchData.results]);
          // Track pagination usage
          AnalyticsService.logEvent('search_pagination', {
            query: searchQuery,
            page: page,
            results_loaded: resultsCount,
          });
        } else {
          // Replace results for new search
          setResults(searchData.results);

          // Store recommendations for empty search results
          if (searchData.you_might_like) {
            setRecommendations(searchData.you_might_like);
          } else {
            setRecommendations([]);
          }
        }
        setPagination(searchData.pagination);
      }
    } catch (error) {
      console.error('Search error:', error);

      // Only show alert for first page errors (critical)
      if (page === 1) {
        clearError();
        handleError(error, 'performSearch', {
          showAlert: true,
          fallbackMessage: 'Unable to search. Please check your connection and try again.',
          retryCallback: () => performSearch(searchQuery, 1, false),
        });
        // Reset results on error
        setResults([]);
        setPagination({
          has_next_page: false,
          total_count: 0,
          current_page: 1,
          items_per_page: 20,
          total_pages: 1,
        });
      } else {
        // Silent failure for pagination
        handleError(error, 'performSearch', { showAlert: false });
      }
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  };

  /**
   * Handles search input with debouncing to prevent excessive API calls.
   * Waits 500ms after user stops typing before triggering search.
   */
  const handleSearch = async (text: string) => {
    setQuery(text);

    // Clear the previous timeout if user is still typing
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    // Set a timeout for 0.5 seconds
    searchTimeoutRef.current = setTimeout(() => {
      performSearch(text, 1, false);
    }, 500);
  };

  const handleLoadMore = useCallback(() => {
    if (pagination.has_next_page && !isLoadingMore && !isLoading) {
      const nextPage = pagination.current_page + 1;
      performSearch(query, nextPage, true);
    }
  }, [pagination.has_next_page, pagination.current_page, isLoadingMore, isLoading, query]);

  const handleEndReached = useCallback(() => {
    handleLoadMore();
  }, [handleLoadMore]);

  const handleShowPress = (show: Show) => {
    // Track search result interaction
    logContentInteraction('show_click_from_search', show.id.toString(), 'show');

    // Track additional search result click analytics
    AnalyticsService.logEvent('search_result_clicked', {
      query: query,
      show_id: show.id,
      show_title: show.title,
      result_position: results.findIndex((r) => r.id === show.id) + 1,
      total_results: results.length,
      click_timestamp: new Date().toISOString(),
    });

    navigation.navigate('VideoFeedScreen', { showId: show.id });
  };

  useEffect(() => {
    // Initial fetch for trending shows
    performSearch('', 1, false);
  }, []);

  // Cleanup timeout on component unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  const formatViews = (views: number): string => {
    if (views >= 1000000) {
      return `${(views / 1000000).toFixed(1)}M`;
    } else if (views >= 1000) {
      return `${(views / 1000).toFixed(1)}K`;
    }
    return views.toString();
  };

  const renderShow = ({ item, index }: { item: Show; index: number }) => {
    // Calculate global rank based on current page
    const globalIndex = (pagination.current_page - 1) * pagination.items_per_page + index;
    const rank = globalIndex + 1;
    return (
      <TouchableOpacity
        style={[styles.card, { backgroundColor: colors.background.card }]}
        onPress={() => handleShowPress(item)}
        activeOpacity={0.7}
      >
        {/* Rank badge */}
        <View style={styles.rankWrap}>
          <GlobalText style={[typography.heading1, { color: colors.text.primary }]}>
            {rank}
          </GlobalText>
        </View>

        {/* Poster */}
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.poster} />
        ) : (
          <View
            style={[
              styles.poster,
              styles.posterPlaceholder,
              { backgroundColor: colors.background.secondary },
            ]}
          >
            <GlobalText
              style={[
                typography.bodyText,
                styles.posterPlaceholderText,
                { color: colors.text.muted },
              ]}
            >
              {item.title?.charAt(0)?.toUpperCase() ?? '•'}
            </GlobalText>
          </View>
        )}

        {/* Title + subtitle */}
        <View style={styles.meta}>
          <GlobalText
            style={[typography.bodyText, styles.title, { color: colors.text.primary }]}
            numberOfLines={1}
          >
            {item.title}
          </GlobalText>
          <GlobalText
            style={[typography.smallText, styles.subtitle, { color: colors.text.muted }]}
            numberOfLines={1}
          >
            {item?.genre?.name}
          </GlobalText>
        </View>

        {/* Views pill */}
        <View style={[styles.viewsPill, { backgroundColor: colors.background.secondary }]}>
          <GlobalText
            style={[typography.smallText, styles.viewsText, { backgroundColor: '#929596' }]}
          >
            {`${formatViews(item.total_views || 0)} ${t('search_screen.views_suffix')}`}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderRecommendation = ({ item }: { item: Show }) => {
    return (
      <TouchableOpacity
        style={[styles.card, { backgroundColor: colors.background.card }]}
        onPress={() => handleShowPress(item)}
        activeOpacity={0.7}
      >
        {/* Poster - no rank for recommendations */}
        {item.thumbnail ? (
          <Image source={{ uri: item.thumbnail }} style={styles.poster} />
        ) : (
          <View
            style={[
              styles.poster,
              styles.posterPlaceholder,
              { backgroundColor: colors.background.secondary },
            ]}
          >
            <GlobalText
              style={[
                typography.bodyText,
                styles.posterPlaceholderText,
                { color: colors.text.muted },
              ]}
            >
              {item.title?.charAt(0)?.toUpperCase() ?? '•'}
            </GlobalText>
          </View>
        )}

        {/* Title + subtitle */}
        <View style={styles.meta}>
          <GlobalText
            style={[typography.bodyText, styles.title, { color: colors.text.primary }]}
            numberOfLines={1}
          >
            {item.title}
          </GlobalText>
          <GlobalText
            style={[typography.smallText, styles.subtitle, { color: colors.text.muted }]}
            numberOfLines={1}
          >
            {item?.genre?.name}
          </GlobalText>
        </View>

        {/* Views pill */}
        <View style={styles.viewsPill}>
          <GlobalText
            style={[typography.smallText, styles.viewsText, { color: colors.text.muted }]}
          >
            {`${formatViews(item.total_views || 0)} ${t('search_screen.views_suffix')}`}
          </GlobalText>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmptySearchState = () => {
    return (
      <View style={styles.emptyStateContainer}>
        {/* No Search Results Illustration */}
        <View style={styles.illustrationContainer}>
          <NoSearchIcon width={scaleSize(160)} height={scaleSize(135)} />
        </View>

        {/* No Results Message */}
        <GlobalText
          style={[typography.bodyText, styles.noResultsTitle, { color: colors.text.muted }]}
        >
          {t('search_screen.no_results_title')}
        </GlobalText>

        {/* You Might Like Section */}
        {recommendations.length > 0 && (
          <View style={styles.recommendationsContainer}>
            <GlobalText
              style={[
                typography.heading2,
                styles.recommendationsTitle,
                { color: colors.text.primary },
              ]}
            >
              {t('search_screen.you_might_like_title')}
            </GlobalText>

            {/* Render recommendations without nested FlatList */}
            {recommendations.map((item, index) => (
              <View key={`recommendation-${item.id}`}>
                {renderRecommendation({ item })}
                {index < recommendations.length - 1 && <View style={{ height: scaleSize(16) }} />}
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  // Temporary adding for user tracking, Will be replaced once got UI from design team
  const renderFooter = () => {
    if (!isLoadingMore) return null;

    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color={colors.text.primary} />
        <GlobalText
          style={[typography.smallText, styles.loadingText, { color: colors.text.muted }]}
        >
          {t('my_list_screen.loading')}
        </GlobalText>
      </View>
    );
  };

  const Header = (
    <View style={styles.header}>
      <TouchableOpacity
        onPress={() => navigation.navigate('Root')}
        style={{ paddingHorizontal: 5 }}
      >
        <BackButton width={scaleSize(13)} height={scaleSize(24)} />
      </TouchableOpacity>

      <View
        style={[
          styles.searchWrap,
          { backgroundColor: colors.background.secondary, borderColor: colors.border.input },
        ]}
      >
        <SearchIcon width={scaleSize(20)} height={scaleSize(20)} />
        <TextInput
          ref={inputRef}
          style={[typography.smallText, styles.searchInput, { color: colors.text.primary }]}
          placeholder={t('search_screen.search_placeholder')}
          placeholderTextColor={colors.text.disabled}
          value={query}
          onChangeText={handleSearch}
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus={true}
          selectionColor="#CF2E4E"
        />
      </View>
    </View>
  );
  const showListTitle = query
    ? t('search_screen.results_title')
    : t('search_screen.trending_searches_title');

  // Show error fallback for critical errors (empty results on initial load)
  if (hasError && searchError && results.length === 0 && !isLoading) {
    return (
      <View style={styles.container}>
        {Header}
        <NetworkErrorFallback
          error={searchError}
          onRetry={() => {
            clearError();
            if (query) {
              performSearch(query, 1, false);
            }
          }}
          isRetrying={isLoading}
        />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <View style={styles.container}>
        {Header}
        {/* Only show list title when there are results or when loading */}
        {(results.length > 0 || isLoading) && (
          <GlobalText
            style={[typography.smallText, styles.listTitle, { color: colors.text.primary }]}
          >
            {showListTitle}
          </GlobalText>
        )}

        {isLoading ? (
          <SearchResultSkeleton count={8} />
        ) : results.length === 0 && query ? (
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              paddingBottom: scaleSize(100),
            }}
            showsVerticalScrollIndicator={false}
            style={{ flex: 1 }}
          >
            {renderEmptySearchState()}
          </ScrollView>
        ) : (
          <FlatList
            data={results}
            renderItem={renderShow}
            keyExtractor={(item) => String(item.id)}
            ItemSeparatorComponent={() => <View style={{ height: scaleSize(8) }} />}
            contentContainerStyle={{ paddingBottom: scaleSize(32) }}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.3}
            ListFooterComponent={renderFooter}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </ErrorBoundary>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingHorizontal: 12,
      paddingTop: 10,
      backgroundColor: colors.background.primary,
    },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
      gap: 8,
    },
    searchWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: scaleSize(8),
      paddingHorizontal: scaleSize(8),
      paddingVertical: scaleSize(8),
      borderWidth: scaleSize(1),
      gap: scaleSize(8),
    },
    searchInput: {
      flex: 1,
      paddingVertical: 0,
    },

    listTitle: {
      opacity: 0.8,
      marginBottom: 10,
    },

    card: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 8,
      paddingTop: scaleSize(8),
      paddingRight: scaleSize(16),
      paddingBottom: scaleSize(8),
      paddingLeft: scaleSize(16),
    },
    rankWrap: {
      width: 30,
      height: 44,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 10,
    },

    poster: {
      width: 49,
      height: 66,
      borderRadius: 6,
      marginRight: 10,
    },
    posterPlaceholder: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    posterPlaceholderText: {
      fontSize: 16,
    },

    meta: {
      flex: 1,
    },
    title: {
      // fontSize: 15,
    },
    subtitle: {
      marginTop: 2,
    },

    viewsPill: {
      borderRadius: 5,
      paddingTop: scaleSize(2),
      paddingRight: scaleSize(6),
      paddingBottom: scaleSize(2),
      paddingLeft: scaleSize(6),
      marginLeft: scaleSize(8),
      gap: scaleSize(4),
    },
    viewsText: {
      paddingVertical: scaleSize(2),
      paddingHorizontal: scaleSize(4),
      borderRadius: 5,
    },

    // Pagination loading styles
    footerLoader: {
      paddingVertical: 20,
      alignItems: 'center',
      gap: 8,
    },
    loadingText: {
      textAlign: 'center',
    },

    // Empty state styles
    emptyStateContainer: {
      alignItems: 'center',
      paddingTop: scaleSize(40),
      paddingBottom: scaleSize(40),
    },
    illustrationContainer: {
      marginBottom: scaleSize(24),
      alignItems: 'center',
    },
    noResultsTitle: {
      textAlign: 'center',
      marginBottom: scaleSize(32),
    },
    recommendationsContainer: {
      width: '100%',
      alignSelf: 'stretch',
    },
    recommendationsTitle: {
      marginBottom: scaleSize(16),
    },
  });

export default SearchScreen;
