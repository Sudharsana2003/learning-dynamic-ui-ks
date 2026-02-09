import React, { useState } from 'react';
import { View, TouchableOpacity, FlatList, Image, RefreshControl } from 'react-native';
import GlobalText from '../common/GlobalText';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import DurationIcon from '@assets/videoPlayer/episodeDrawerIcons/Duration-icon.svg';
import LockIcon from '@assets/videoPlayer/episodeDrawerIcons/Lock-icon.svg';
import DropDownIcon from '@assets/videoPlayer/episodeDrawerIcons/DropDownIcon.svg';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Episode, Season, ShowData } from '../../types/episode';

type Props = {
  currentSeason: Season | undefined;
  selectedSeasonNumber: number;
  isRefreshing: boolean;
  isLoading: boolean;
  hasError: boolean;
  showData: ShowData | null;
  onRefresh: () => void;
  onRetry: () => void;
  onEpisodePress: (episode: Episode) => void;
  onSeasonSelectorPress: () => void;
};

const EpisodesTab: React.FC<Props> = ({
  currentSeason,
  selectedSeasonNumber,
  isRefreshing,
  isLoading,
  hasError,
  showData,
  onRefresh,
  onRetry,
  onEpisodePress,
  onSeasonSelectorPress,
}) => {
  const { colors } = useTheme();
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
      {/* Season Selector */}
      <TouchableOpacity
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingVertical: 12,
          paddingHorizontal: 16,
          backgroundColor: colors.background.secondary,
          borderRadius: 8,
          marginBottom: 16,
          width: 131,
        }}
        onPress={onSeasonSelectorPress}
      >
        <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
          {currentSeason?.season_title || `Season ${selectedSeasonNumber}`}
        </GlobalText>
        <DropDownIcon
          width={16}
          height={16}
          color={colors.text.primary}
          fill={colors.text.primary}
        />
      </TouchableOpacity>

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
        renderItem={({ item }) => {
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
                    No Image
                  </GlobalText>
                )}
              </View>

              {/* Episode Info */}
              <View style={{ flex: 1 }}>
                <GlobalText
                  style={[typography.bodyText, { marginBottom: 4, color: colors.text.primary }]}
                >
                  Ep {item.episode_number} - "{item.name}"
                </GlobalText>

                {/* Duration or Lock Info */}
                {locked ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <CoinIcon
                      width={12}
                      height={12}
                      style={{ marginRight: 4 }}
                      color={colors.text.secondary}
                      fill={colors.text.secondary}
                    />
                    <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                      {item.coin_cost} coins to unlock now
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
                  Loading episodes...
                </GlobalText>
                <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                  Please wait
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
                  Failed to load episodes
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
                    Retry
                  </GlobalText>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <GlobalText
                  style={[typography.bodyText, { color: colors.text.primary, marginBottom: 4 }]}
                >
                  No episodes available
                </GlobalText>
                <GlobalText
                  style={[
                    typography.smallText,
                    { color: colors.text.secondary, textAlign: 'center' },
                  ]}
                >
                  This season doesn't have any episodes yet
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
