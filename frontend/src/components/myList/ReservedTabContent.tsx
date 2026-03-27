import React, { useCallback, useMemo } from 'react';
import { View, TouchableOpacity, FlatList, ScrollView, RefreshControl, Image } from 'react-native';
import GlobalText from '../common/GlobalText';
import EmptySelectionState from '../common/EmptySelectionState';
import * as Haptics from 'expo-haptics';
import { typography } from '../../theme/typography';
import { LinearGradient } from 'expo-linear-gradient';

import CircleTickIcon from '@assets/MyList/CircleTickIcon.svg';
import UnTickIcon from '@assets/MyList/CircleUncheckIcon.svg';
import ReservedEmptyIcon from '@assets/MyList/ReservedEmpty.svg';
import SideRightArrowIcon from '@assets/MyList/SideRightArrow.svg';

import { scaleSize, scaleFontSize } from '../../utils/responsiveUtils';
import { ReservationItem, TrendingShow } from '../../types/myList';
import TrendingSection from './TrendingSection';

type Props = {
  loading: boolean;
  data: ReservationItem[];
  refreshing: boolean;
  isChoosing: boolean;
  selectedShows: number[];
  comingSoonShows?: TrendingShow[];
  onRefresh: () => void;
  onToggleSelect: (id: number, source: string) => void;
  onReservePress: (show: TrendingShow) => void;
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

const ReservedTabContent: React.FC<Props> = ({
  loading,
  data,
  refreshing,
  isChoosing,
  selectedShows,
  comingSoonShows = [],
  onRefresh,
  onToggleSelect,
  onReservePress,
  enterChoose,
  navigation,
  t,
  activePressRef,
  colors,
  styles,
}) => {
  const filteredComingSoonShows = useMemo(() => {
    if (!comingSoonShows || !Array.isArray(comingSoonShows)) {
      return [];
    }
    const reservedShowIds = new Set(data.map((item) => item.show?.id).filter(Boolean));
    return comingSoonShows.filter((show) => !reservedShowIds.has(show.id));
  }, [data, comingSoonShows]);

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
            } else if (show?.id) {
              const trendingShow: TrendingShow = {
                id: show.id,
                title: show.title,
                thumbnail: show.thumbnail || undefined,
                genre: show.genre || undefined,
                is_coming_soon: show.is_coming_soon,
                description: show.description || '',
                episode_count: show.episode_count || 0,
                reserved_count: show.reserved_count || 0,
              };
              onReservePress(trendingShow);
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
            <TouchableOpacity
              onPress={() => onToggleSelect(item.id, 'reserved_checkbox')}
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
            {show?.thumbnail && (
              <Image source={{ uri: show?.thumbnail }} style={styles?.image} resizeMode="cover" />
            )}
          </View>
          <View style={{ flex: 1, gap: scaleSize(4) }}>
            <GlobalText
              style={[typography.bodyText, { color: colors?.text?.primary, fontWeight: '600' }]}
            >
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
                <SideRightArrowIcon
                  width={4}
                  height={7}
                  fill="#929596"
                  style={{ marginLeft: 5, marginTop: 2 }}
                />
              </View>
            )}
          </View>
        </TouchableOpacity>
      );
    },
    [
      isChoosing,
      selectedShows,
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
          <ReservedEmptyIcon width={scaleSize(150)} height={scaleSize(150)} />
          <GlobalText
            style={[
              styles?.emptyStateTitle,
              { color: colors?.text?.secondary, fontSize: scaleSize(20), marginTop: scaleSize(20) },
            ]}
          >
            {t('my_list_screen.no_upcoming_videos_reserved')}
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

        {!isChoosing && filteredComingSoonShows.length > 0 && (
          <TrendingSection
            title={t('my_list_screen.coming_soon_title')}
            data={filteredComingSoonShows}
            showLockIcon={true}
            onPressCard={(show) => {
              if (show.is_coming_soon) {
                onReservePress(show);
              } else {
                navigation.navigate('VideoFeedScreen', { showId: show.id });
              }
            }}
          />
        )}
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
        !isChoosing && filteredComingSoonShows.length > 0 ? (
          <View style={{ marginTop: scaleSize(24), marginHorizontal: -scaleSize(16) }}>
            <TrendingSection
              title={t('my_list_screen.coming_soon_title')}
              data={filteredComingSoonShows}
              showLockIcon={true}
              onPressCard={(show) => {
                if (show.is_coming_soon) {
                  onReservePress(show);
                } else {
                  navigation.navigate('VideoFeedScreen', { showId: show.id });
                }
              }}
            />
          </View>
        ) : null
      }
    />
  );
};

export default React.memo(ReservedTabContent);
