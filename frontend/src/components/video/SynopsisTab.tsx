import React, { useState, useEffect, useCallback } from 'react';
import { View, ScrollView, RefreshControl, TouchableOpacity, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { ShowData } from '../../types/episode';
import { getHomeData, getGenres } from '../../api/home';
import { ShowModal } from '../../types/episode';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types/navigation';
import { scaleSize, scaleFontSize, getResponsiveSpacing } from '../../utils/responsiveUtils';
import KeyboardArrowDown from '@assets/KeyboardArrowDown.svg';

// Module-level cache — survives component unmount/remount (same pattern as showEpisodesCache)
let cachedGenres: { id: number; name: string }[] | null = null;
import AddToListIcon from '@assets/exploreScreen/AddToList.svg';
import AddedToMyListIcon from '@assets/videoPlayer/AddedtoMyListFilled2.svg';
import { useShowActions } from '../../contexts/ShowActionsContext';
import { bookmarkShow, unbookmarkShow } from '../../api/mylist';
import { myListCacheService } from '../../services/cache/MyListCacheService';
import { useCacheScope } from '../../hooks/useCacheScope';

type Props = {
  showData: ShowData | null;
  totalEpisodes: number;
  isRefreshing: boolean;
  onRefresh: () => void;
  onShowPress?: (showId: number) => void;
  onBeforeNavigate?: () => void;
};

const SynopsisTab: React.FC<Props> = ({
  showData,
  isRefreshing,
  onRefresh,
  onShowPress,
  onBeforeNavigate,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isShowBookmarked, addBookmarkedShow, removeBookmarkedShow } = useShowActions();
  const cacheScope = useCacheScope();
  const [moreLikeThisShows, setMoreLikeThisShows] = useState<ShowModal[]>([]);

  const isInList = showData ? isShowBookmarked(showData.id) : false;

  const handleToggleBookmark = useCallback(async () => {
    if (!showData) return;
    const id = showData.id;
    const adding = !isInList;
    if (adding) {
      addBookmarkedShow(id);
    } else {
      removeBookmarkedShow(id);
    }
    try {
      if (adding) {
        await bookmarkShow(id);
        await myListCacheService.optimisticAddFollowing(cacheScope, showData);
      } else {
        await unbookmarkShow(id);
        await myListCacheService.optimisticRemoveFollowing(cacheScope, id);
      }
    } catch {
      if (adding) {
        removeBookmarkedShow(id);
      } else {
        addBookmarkedShow(id);
      }
    }
  }, [showData, isInList, addBookmarkedShow, removeBookmarkedShow, cacheScope]);
  const [allGenres, setAllGenres] = useState<{ id: number; name: string }[]>([]);

  useEffect(() => {
    fetchMoreLikeThisShows();
  }, [showData?.genre?.id]);

  useEffect(() => {
    if (cachedGenres) {
      setAllGenres(cachedGenres);
    } else {
      fetchAllGenres();
    }
  }, []);

  const fetchAllGenres = async () => {
    try {
      const response = await getGenres();
      const data: any[] = response.data || [];
      const genres = data
        .filter((g: any) => g.is_active !== false)
        .sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0))
        .map((g: any) => ({ id: g.id, name: g.name }));
      cachedGenres = genres;
      setAllGenres(genres);
    } catch {
      // silently ignore — genre chips are non-critical
    }
  };

  const fetchMoreLikeThisShows = async () => {
    if (!showData?.genre?.id) return;

    try {
      const response = await getHomeData(showData.genre.id);
      const data = response.data;

      const allShows: ShowModal[] = [];
      const seenIds = new Set<number>();

      if (data) {
        Object.keys(data).forEach((sectionKey) => {
          const section = data[sectionKey];

          if (section?.items && Array.isArray(section.items)) {
            section.items.forEach((item: any) => {
              if (item.id !== showData.id && !seenIds.has(item.id) && !item.is_coming_soon) {
                seenIds.add(item.id);
                allShows.push({
                  id: item.id,
                  title: item.title,
                  thumbnail: item.thumbnail,
                  genre: item.genre || showData.genre,
                  is_coming_soon: item.is_coming_soon,
                });
              }
            });
          }
        });
      }
      setMoreLikeThisShows(allShows.slice(0, 9));
    } catch (error) {
      setMoreLikeThisShows([]);
    }
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: 20 }}
      refreshControl={
        <RefreshControl
          refreshing={isRefreshing}
          onRefresh={onRefresh}
          tintColor={colors.ui.accent}
          colors={[colors.ui.accent]}
        />
      }
    >
      {/* Genre chips */}
      {allGenres.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: getResponsiveSpacing(8),
            paddingBottom: getResponsiveSpacing(16),
          }}
        >
          {allGenres.map((genre) => (
            <TouchableOpacity
              key={genre.id}
              activeOpacity={0.7}
              onPress={() => {
                onBeforeNavigate?.();
                navigation.navigate('GenreScreen', {
                  genreId: genre.id,
                  genreName: genre.name,
                });
              }}
              style={{
                backgroundColor: '#5C5C5C80',
                borderRadius: 5,
                paddingTop: 4,
                paddingBottom: 4,
                paddingLeft: 6,
                paddingRight: 6,
                height: 24,
                flexDirection: 'row',
                alignItems: 'center',
                gap: getResponsiveSpacing(4),
              }}
            >
              <GlobalText
                style={{
                  color: colors.button.secondaryText,
                  fontSize: scaleFontSize(12),
                  fontFamily: 'Roboto_400Regular',
                  lineHeight: 16,
                }}
              >
                {genre.name}
              </GlobalText>
              <KeyboardArrowDown
                width={scaleSize(14)}
                height={scaleSize(14)}
                color={colors.button.secondaryText}
                fill={colors.button.secondaryText}
              />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Description */}
      <View style={{ marginBottom: 24 }}>
        <GlobalText style={[typography.bodyText, { color: colors.text.primary, lineHeight: 20 }]}>
          {showData?.description}
        </GlobalText>
      </View>

      {/* Add to My List button */}
      <TouchableOpacity
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          height: 48,
          borderRadius: 8,
          backgroundColor: colors.button.secondaryBackground,
          borderWidth: 1,
          borderColor: colors.border.primary,
          gap: 8,
          marginBottom: 24,
          overflow: 'hidden',
        }}
        onPress={handleToggleBookmark}
        activeOpacity={0.7}
        disabled={!showData}
        accessibilityRole="button"
        accessibilityLabel={
          isInList
            ? t('episode_modal.added', 'Added')
            : t('episode_modal.add_to_my_list', 'Add to My List')
        }
        accessibilityState={{ selected: isInList }}
      >
        {isInList ? (
          <AddedToMyListIcon width={22} height={32} />
        ) : (
          <AddToListIcon width={16} height={18} color={colors.icon.primary} />
        )}
        <GlobalText
          style={[typography.bodyText, { color: colors.text.primary, fontWeight: '500' }]}
        >
          {isInList
            ? t('episode_modal.added', 'Added')
            : t('episode_modal.add_to_my_list', 'Add to My List')}
        </GlobalText>
      </TouchableOpacity>

      {/* More Like This section */}
      {moreLikeThisShows.length > 0 && (
        <View>
          <GlobalText
            style={[
              typography.heading2,
              { fontSize: 16, marginBottom: 12, color: colors.text.primary },
            ]}
          >
            {t('synopsis_tab.more_like_this')}
          </GlobalText>

          {/* Grid Layout - 3 columns */}
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            {moreLikeThisShows.map((show) => (
              <TouchableOpacity
                key={show.id}
                style={{ width: '31%' }}
                onPress={() => onShowPress?.(show.id)}
                activeOpacity={0.7}
              >
                {/* Show Thumbnail */}
                <View
                  style={{
                    width: '100%',
                    aspectRatio: 2 / 3,
                    backgroundColor: colors.background.tertiary,
                    borderRadius: 8,
                    overflow: 'hidden',
                    marginBottom: 6,
                  }}
                >
                  {show.thumbnail ? (
                    <Image
                      source={{ uri: show.thumbnail }}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <GlobalText style={[typography.smallText, { color: colors.text.tertiary }]}>
                        {t('synopsis_tab.no_image')}
                      </GlobalText>
                    </View>
                  )}
                </View>

                {/* Show Title */}
                <GlobalText
                  style={[
                    typography.bodyText,
                    { fontSize: 12, marginBottom: 2, color: colors.text.primary },
                  ]}
                  numberOfLines={2}
                >
                  {show.title}
                </GlobalText>

                {/* Genre */}
                <GlobalText
                  style={[typography.smallText, { color: colors.text.muted, fontSize: 11 }]}
                  numberOfLines={1}
                >
                  {show.genre?.name || t('synopsis_tab.unknown')}
                </GlobalText>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
};

export default SynopsisTab;
