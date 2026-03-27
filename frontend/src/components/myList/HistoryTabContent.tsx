import React, { useCallback } from 'react';
import { View, TouchableOpacity, FlatList, ScrollView, RefreshControl, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import EmptySelectionState from '../common/EmptySelectionState';
import * as Haptics from 'expo-haptics';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';

import CircleTickIcon from '@assets/MyList/CircleTickIcon.svg';
import UnTickIcon from '@assets/MyList/CircleUncheckIcon.svg';
import WatchHistoryEmptyIcon from '@assets/MyList/watchHistory.svg';

import { scaleSize } from '../../utils/responsiveUtils';
import TrendingSection from './TrendingSection';
import { HistoryItem, TrendingShow } from '../../types/myList';

type Props = {
  loading: boolean;
  data: HistoryItem[];
  refreshing: boolean;
  loadMore: () => void;
  isChoosing: boolean;
  selectedHistory: number[];
  trending: TrendingShow[];
  onRefresh: () => void;
  onToggleSelect: (id: number, source: string) => void;
  enterChoose: () => void;
  navigation: any;
  t: any;
  activePressRef: React.MutableRefObject<{ id: number; ts: number } | null>;
  colors: any;
  styles: any;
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

const HistoryTabContent: React.FC<Props> = ({
  loading,
  data,
  refreshing,
  loadMore,
  isChoosing,
  selectedHistory,
  trending,
  onRefresh,
  onToggleSelect,
  enterChoose,
  navigation,
  t,
  activePressRef,
  colors,
  styles,
}) => {
  const ItemSeparator = useCallback(() => <View style={{ height: scaleSize(24) }} />, []);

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
            <TouchableOpacity
              onPress={() => onToggleSelect(item.id, 'history_checkbox')}
              style={{ alignSelf: 'center' }}
            >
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
            {ep.show?.thumbnail && (
              <Image source={{ uri: ep.show.thumbnail }} style={styles?.image} resizeMode="cover" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <GlobalText
              style={[
                typography.bodyText,
                { color: colors?.text?.primary, marginBottom: scaleSize(8) },
              ]}
            >
              {ep.show?.title ?? t('my_list_screen.untitled_show')}
            </GlobalText>
            <GlobalText
              style={[
                typography.bodyText,
                { color: colors?.text?.muted, marginBottom: scaleSize(8) },
              ]}
            >
              {ep.show?.genre?.name || ''}
            </GlobalText>
            <GlobalText style={[typography.bodyText, { color: colors?.text?.muted }]}>
              {`${t('my_list_screen.ep_prefix')}${ep.episode_number} / ${t('my_list_screen.ep_prefix')}${ep.show?.episode_count ? `${ep.show.episode_count}` : ''}`}
            </GlobalText>
          </View>
        </TouchableOpacity>
      );
    },
    [
      isChoosing,
      selectedHistory,
      t,
      navigation,
      enterChoose,
      onToggleSelect,
      colors,
      activePressRef,
      styles,
    ]
  );

  if (loading && data.length === 0)
    return <SkeletonLoader count={6} colors={colors} styles={styles} />;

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
          <WatchHistoryEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
          <GlobalText
            style={[
              styles?.emptyStateTitle,
              { color: colors?.text?.secondary, fontSize: scaleSize(20), marginTop: scaleSize(20) },
            ]}
          >
            {t('my_list_screen.no_watch_history')}
          </GlobalText>
          <TouchableOpacity
            style={styles?.exploreButtonContainer}
            onPress={() => navigation.navigate('Home', { genreIndex: 0 })}
          >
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
                {t('my_list_screen.discover_more_button')}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        </View>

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
      onEndReachedThreshold={0.3}
      maintainVisibleContentPosition={{
        minIndexForVisible: 0,
        autoscrollToTopThreshold: 10,
      }}
      ListFooterComponent={
        !isChoosing && trending.length > 0 ? (
          <View style={{ marginTop: scaleSize(24), marginHorizontal: -scaleSize(16) }}>
            <TrendingSection
              title={t('my_list_screen.most_trending_title')}
              data={trending}
              onPressCard={(show) => {
                navigation.navigate('VideoFeedScreen', { showId: show.id });
              }}
            />
          </View>
        ) : null
      }
    />
  );
};

export default React.memo(HistoryTabContent);
