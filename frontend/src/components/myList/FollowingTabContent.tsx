import React, { useCallback } from 'react';
import { View, TouchableOpacity, FlatList, ScrollView, RefreshControl, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import EmptySelectionState from '../common/EmptySelectionState';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';

import CircleTickIcon from '@assets/MyList/CircleTickIcon.svg';
import UnTickIcon from '@assets/MyList/CircleUncheckIcon.svg';
import AddToListIcon from '@assets/MyList/Add to list.svg';
import FollowingEmptyIcon from '@assets/emptyStates/followingIllustration.svg';

import { scaleSize } from '../../utils/responsiveUtils';
import { trackEvent } from '@/services/posthog';
import TrendingSection from './TrendingSection';
import { FollowingShow } from '../../types/myList';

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
            onToggleSelect(item.id);
          } else {
            navigation.navigate('VideoFeedScreen', { showId, isBookmarked: true });
          }
        }}
        style={styles.rowContainer}
        activeOpacity={0.8}
      >
        {inChoose && (
          <TouchableOpacity onPress={() => onToggleSelect(item.id)} style={{ alignSelf: 'center' }}>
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
          {(item.show?.thumbnail || item.thumbnail) && (
            <Image source={{ uri: item.show?.thumbnail || item.thumbnail }} style={styles.image} />
          )}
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
        {!inChoose && (
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation?.();
              onBookmarkPress(item.show?.id || item.id);
              Haptics.selectionAsync();
            }}
            style={styles.addToListIcon}
            activeOpacity={0.7}
          >
            <AddToListIcon width={18} height={23} fill={colors?.brand?.primary} />
          </TouchableOpacity>
        )}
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
        const isChecked = selectedShows.includes(item.id);

        return (
          <FollowingListItem
            item={item}
            inChoose={isChoosing}
            isChecked={isChecked}
            onToggleSelect={() => onToggleSelect(item.id)}
            onBookmarkPress={onBookmarkPress}
            navigation={navigation}
            colors={colors}
            styles={styles}
          />
        );
      },
      [isChoosing, selectedShows, onToggleSelect, onBookmarkPress, navigation, colors, styles]
    );

    const navigateToHome = () => {
      trackEvent('my_list_empty_explore_clicked', {
        tab: 'following',
        trending_count: trending.length,
      }).catch(() => {});
      navigation.navigate('Home', { genreIndex: 0 });
    };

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
              {
                width: '50%',
                marginTop: scaleSize(8),
                backgroundColor: colors?.background?.skeleton,
              },
            ]}
          />
          <View
            style={[
              styles?.skeletonLine,
              {
                width: '40%',
                marginTop: scaleSize(4),
                backgroundColor: colors?.background?.skeleton,
              },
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

    if (loading && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (refreshing && data.length === 0) return <SkeletonLoader count={6} colors={colors} />;

    if (data.length === 0) {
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
          <View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              marginTop: scaleSize(10),
            }}
          >
            <FollowingEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
            <GlobalText
              style={[
                styles?.emptyStateTitle,
                {
                  color: colors?.text?.secondary,
                  fontSize: scaleSize(20),
                  marginTop: scaleSize(20),
                },
              ]}
            >
              {t('my_list_screen.no_following_shows')}
            </GlobalText>
            <TouchableOpacity style={styles?.exploreButtonContainer} onPress={navigateToHome}>
              <LinearGradient
                colors={[
                  colors?.brand?.gradientStart,
                  colors?.brand?.gradientMid,
                  colors?.brand?.gradientEnd,
                ]}
                locations={[0, 0.3, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles?.exploreButton}
              >
                <GlobalText style={styles?.exploreButtonText}>
                  {t('my_list_screen.explore_more_button')}
                </GlobalText>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Only show trending section when NOT in choose mode */}
          {!isChoosing && trending.length > 0 && (
            <TrendingSection
              title={t('my_list_screen.most_trending_title')}
              data={trending}
              onPressCard={(show) => {
                navigation.navigate('VideoFeedScreen', { showId: show.id });
              }}
            />
          )}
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
            {!isChoosing && trending.length > 0 && (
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

export default FollowingTabContent;
