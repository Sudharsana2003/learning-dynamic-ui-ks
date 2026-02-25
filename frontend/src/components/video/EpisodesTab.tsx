import React, { useState } from 'react';
import {
  View,
  TouchableOpacity,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  Pressable,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import GlobalText from '../common/GlobalText';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import DurationIcon from '@assets/videoPlayer/episodeDrawerIcons/Duration-icon.svg';
import LockIcon from '@assets/videoPlayer/episodeDrawerIcons/Lock-icon.svg';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
import { Episode, Season, ShowData } from '../../types/episode';

type Props = {
  currentSeason: Season | undefined;
  selectedSeasonNumber: number;
  totalSeasons?: number;
  seasons: Season[];
  isRefreshing: boolean;
  isLoading: boolean;
  hasError: boolean;
  showData: ShowData | null;
  coinSystemEnabled?: boolean;
  onRefresh: () => void;
  onRetry: () => void;
  onEpisodePress: (episode: Episode) => void;
  onSeasonChange: (seasonNumber: number) => void;
};

const EpisodesTab: React.FC<Props> = ({
  currentSeason,
  selectedSeasonNumber,
  totalSeasons = 1,
  isRefreshing,
  isLoading,
  hasError,
  showData,
  coinSystemEnabled = true,
  onRefresh,
  onRetry,
  onEpisodePress,
  onSeasonChange,
  seasons,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  const currentEpisodes = currentSeason?.episodes || [];

  const formatDuration = (seconds?: string | number) => {
    if (!seconds) return '0:00';
    const totalSeconds = Math.floor(typeof seconds === 'string' ? parseFloat(seconds) : seconds);
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Season Pills */}
      {seasons.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 16, flexGrow: 0 }}
          contentContainerStyle={{ paddingRight: 8 }}
        >
          {seasons.map((season) => {
            const isSelected = season.season_number === selectedSeasonNumber;
            return (
              <Pressable
                key={season.season_number}
                onPress={() => {
                  if (!isSelected) {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    onSeasonChange(season.season_number);
                  }
                }}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 6,
                  borderRadius: 16,
                  marginRight: 8,
                  backgroundColor: isSelected ? colors.ui.accent : colors.background.secondary,
                }}
              >
                <GlobalText
                  style={[
                    typography.bodyText,
                    {
                      color: isSelected ? '#FFFFFF' : colors.text.primary,
                      fontWeight: isSelected ? '600' : '400',
                    },
                  ]}
                >
                  {season.season_title ||
                    t('episodes_tab.season_fallback', `Season ${season.season_number}`, {
                      number: season.season_number,
                    })}
                </GlobalText>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Episode List */}
      <FlatList
        data={currentEpisodes}
        keyExtractor={(item) => item.id.toString()}
        showsVerticalScrollIndicator={true}
        persistentScrollbar={true}
        contentContainerStyle={{ paddingBottom: 20 }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={colors.ui.accent}
            colors={[colors.ui.accent]}
          />
        }
        renderItem={({ item, index }) => {
          const locked = item.locked ?? false;
          return (
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 12,
                opacity: locked ? 0.6 : 1,
              }}
              onPress={() => onEpisodePress(item)}
              accessibilityRole="button"
            >
              {/* Episode Thumbnail */}
              <View
                style={{
                  width: 33,
                  height: 47,
                  borderRadius: 6,
                  marginRight: 12,
                  backgroundColor: colors.background.tertiary,
                  justifyContent: 'center',
                  alignItems: 'center',
                  overflow: 'hidden',
                }}
              >
                {(item.thumbnail_url || showData?.thumbnail) &&
                !imageErrors[`episode_${item.id}`] ? (
                  <Image
                    source={{ uri: item.thumbnail_url || showData?.thumbnail || '' }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                    onError={() =>
                      setImageErrors((prev) => ({ ...prev, [`episode_${item.id}`]: true }))
                    }
                  />
                ) : (
                  <GlobalText
                    style={[typography.smallText, { color: colors.text.tertiary, fontSize: 10 }]}
                  >
                    {t('episodes_tab.no_image', 'No Image')}
                  </GlobalText>
                )}
              </View>

              {/* Episode Info */}
              <View style={{ flex: 1 }}>
                <GlobalText
                  style={[typography.bodyText, { marginBottom: 4, color: colors.text.primary }]}
                >
                  {`${totalSeasons > 1 ? `S${selectedSeasonNumber} · ` : ''}E${index + 1} - "${item.name}"`}
                </GlobalText>

                {/* Duration or Lock Info */}
                {locked ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {coinSystemEnabled && (
                      <CoinIcon
                        width={12}
                        height={12}
                        style={{ marginRight: 4 }}
                        color={colors.text.secondary}
                        fill={colors.text.secondary}
                      />
                    )}
                    <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                      {coinSystemEnabled
                        ? `${item.coin_cost} coins to unlock now`
                        : t('unlock_episode_modal.subscribe_to_watch')}
                    </GlobalText>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <DurationIcon
                      width={14}
                      height={14}
                      style={{ marginRight: 4 }}
                      color={colors.text.muted}
                      fill={colors.text.muted}
                    />
                    <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
                      {formatDuration(item.video_duration)}
                    </GlobalText>
                  </View>
                )}
              </View>

              {/* Lock Icon */}
              {locked && (
                <LockIcon
                  width={18}
                  height={18}
                  color={colors.text.muted}
                  fill={colors.text.muted}
                />
              )}
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={{ padding: 40, alignItems: 'center', justifyContent: 'center' }}>
            {isLoading ? (
              <>
                <GlobalText
                  style={[typography.bodyText, { color: colors.text.primary, marginBottom: 8 }]}
                >
                  {t('episodes_tab.loading', 'Loading episodes...')}
                </GlobalText>
                <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                  {t('episodes_tab.please_wait', 'Please wait')}
                </GlobalText>
              </>
            ) : hasError ? (
              <>
                <GlobalText
                  style={[
                    typography.bodyText,
                    { color: colors.text.primary, marginBottom: 8, textAlign: 'center' },
                  ]}
                >
                  {t('episodes_tab.failed_to_load', 'Failed to load episodes')}
                </GlobalText>
                <TouchableOpacity
                  onPress={onRetry}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    backgroundColor: colors.ui.accent,
                    borderRadius: 6,
                    marginTop: 8,
                  }}
                >
                  <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                    {t('episodes_tab.retry', 'Retry')}
                  </GlobalText>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <GlobalText
                  style={[typography.bodyText, { color: colors.text.primary, marginBottom: 4 }]}
                >
                  {t('episodes_tab.no_episodes', 'No episodes available')}
                </GlobalText>
                <GlobalText
                  style={[
                    typography.smallText,
                    { color: colors.text.secondary, textAlign: 'center' },
                  ]}
                >
                  {t(
                    'episodes_tab.no_episodes_description',
                    "This season doesn't have any episodes yet"
                  )}
                </GlobalText>
              </>
            )}
          </View>
        }
      />
    </View>
  );
};

export default EpisodesTab;
