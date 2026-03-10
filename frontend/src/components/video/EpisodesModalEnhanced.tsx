import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, TouchableOpacity, Alert, Image, Animated } from 'react-native';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import { useTranslation } from 'react-i18next';
import RatingIcon from '@assets/videoPlayer/episodeDrawerIcons/RatingIcon.svg';
import RightArrow from '@assets/videoPlayer/episodeDrawerIcons/RightArrow.svg';
import SynopsisTab from './SynopsisTab';
import EpisodesTab from './EpisodesTab';

import { useUserBalance } from '../../contexts/UserBalanceContext';
import { getShowEpisodes } from '../../api/video';
import { getShowRatingStats } from '../../api/rating';
import BottomSheetRating from './BottomSheetRating';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Episode, Season, ShowData } from '../../types/episode';

// Module-level cache — survives component unmount/remount
const showEpisodesCache = new Map<number, { show: ShowData | null; seasons: Season[] }>();

type Props = {
  visible: boolean;
  onClose: () => void;
  showId: number;
  onEpisodePress: (episode: Episode) => void;
  onRefreshEpisodes?: () => void;
  refreshPlaybackData?: (episodeId: number) => Promise<void>;
  onRequestUnlockModal?: (episode: Episode) => void;
  selectedSeasonNumberProp?: number;
  onShowPress?: (showId: number) => void;
  coinSystemEnabled?: boolean;
  initialTab?: 'synopsis' | 'episodes';
};

const EpisodesModalEnhanced: React.FC<Props> = ({
  visible,
  onClose,
  showId,
  onEpisodePress,
  onRefreshEpisodes,
  refreshPlaybackData,
  onRequestUnlockModal,
  selectedSeasonNumberProp,
  onShowPress,
  coinSystemEnabled = true,
  initialTab = 'episodes',
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [selectedTab, setSelectedTab] = useState<'synopsis' | 'episodes'>('synopsis');
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasError, setHasError] = useState(false);

  // API data states
  const [showData, setShowData] = useState<ShowData | null>(null);
  const [seasons, setSeasons] = useState<Season[]>([]);

  // Derive episode count from actual episode list — never trust backend total_episodes
  // which may include hidden/non-streamable episodes
  const totalEpisodes = useMemo(
    () => seasons.reduce((sum, s) => sum + (s.episodes?.length || 0), 0),
    [seasons]
  );

  // Rating state
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [totalRatings, setTotalRatings] = useState(0);
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [completedEpisodesCount, setCompletedEpisodesCount] = useState(0);
  const [userHasRated, setUserHasRated] = useState(false);

  // Rating gate toast
  const [ratingGateToastMessage, setRatingGateToastMessage] = useState('');
  const ratingGateToastOpacity = useRef(new Animated.Value(0)).current;

  const showRatingGateToast = (message: string) => {
    setRatingGateToastMessage(message);
    Animated.timing(ratingGateToastOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
    setTimeout(() => {
      Animated.timing(ratingGateToastOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => setRatingGateToastMessage(''));
    }, 3000);
  };

  const { balance: userBalance, refreshBalance, spendCoins: deductCoins } = useUserBalance();

  useEffect(() => {
    if (visible) {
      setSelectedTab(initialTab);
      setRatingModalVisible(false);
      // Don't pause video - let it continue playing while browsing episodes
    }
  }, [visible, initialTab]);

  // Fetch episodes data from new API when modal opens
  useEffect(() => {
    if (visible && showId) {
      const cached = showEpisodesCache.get(showId);
      if (cached) {
        setShowData(cached.show);
        setSeasons(cached.seasons);
      } else {
        fetchShowEpisodes();
      }
      refreshBalance();
      fetchRatingStats();
    }
  }, [visible, showId]);

  const fetchRatingStats = async () => {
    try {
      const response = await getShowRatingStats(showId);
      const data = response.data;
      setAverageRating(data.average_rating ?? null);
      setTotalRatings(data.total_ratings ?? 0);
      setCompletedEpisodesCount(data.completed_episodes_count ?? 0);
      setUserHasRated(data.user_rating != null);
    } catch {
      // Silent fail - keep defaults
    }
  };

  // Use API seasons data
  const displaySeasons = seasons.length > 0 ? seasons : [];

  // Initialize selected season when seasons change
  useEffect(() => {
    if (seasons.length > 0 && !seasons.find((s) => s.season_number === selectedSeasonNumber)) {
      setSelectedSeasonNumber(seasons[0].season_number);
    }
  }, [seasons]);

  useEffect(() => {
    if (selectedSeasonNumberProp !== undefined) {
      setSelectedSeasonNumber(selectedSeasonNumberProp);
    }
  }, [selectedSeasonNumberProp]);

  const fetchShowEpisodes = useCallback(
    async (isRefresh: boolean = false) => {
      if (!showId) {
        console.warn('fetchShowEpisodes called without showId');
        return;
      }

      if (isRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }

      setHasError(false);

      try {
        const response = await getShowEpisodes(showId);
        const data = response.data;

        // Ensure data has the expected structure
        setShowData(data?.show || null);
        setSeasons(Array.isArray(data?.seasons) ? data.seasons : []);

        // Set initial season to first available (only on initial load)
        if (
          !isRefresh &&
          Array.isArray(data?.seasons) &&
          data.seasons.length > 0 &&
          selectedSeasonNumberProp === undefined
        ) {
          setSelectedSeasonNumber(data.seasons[0].season_number);
        }

        // Persist in module-level cache so re-opens skip the API call
        showEpisodesCache.set(showId, {
          show: data?.show || null,
          seasons: Array.isArray(data?.seasons) ? data.seasons : [],
        });
      } catch (error) {
        console.error('Failed to fetch show episodes:', error);
        setHasError(true);

        // Show user-friendly error message
        Alert.alert(
          'Failed to Load Episodes',
          'Unable to fetch episodes. Please check your connection and try again.',
          [{ text: 'OK' }]
        );

        // Reset states on error only if it's initial load
        if (!isRefresh) {
          setShowData(null);
          setSeasons([]);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [showId, selectedSeasonNumberProp]
  );

  const currentSeason = useMemo(() => {
    return displaySeasons.find((s) => s.season_number === selectedSeasonNumber);
  }, [displaySeasons, selectedSeasonNumber]);

  const currentEpisodes = currentSeason?.episodes || [];

  const earliestLockedEpisode = useMemo(() => {
    return currentEpisodes.find((e) => e.locked);
  }, [currentEpisodes]);

  const handleEpisodePress = (item: Episode) => {
    // Safety check: ensure currentEpisodes is an array
    if (!Array.isArray(currentEpisodes) || currentEpisodes.length === 0) {
      return;
    }

    const locked = item.locked ?? false;
    const currentIndex = currentEpisodes.findIndex((ep) => ep.id === item.id);
    const hasBlockingLockedEpisodes = currentEpisodes
      .slice(0, currentIndex)
      .some((ep) => ep.locked);

    if (hasBlockingLockedEpisodes) {
      return;
    }

    if (locked) {
      if (earliestLockedEpisode && item.id !== earliestLockedEpisode.id) {
        return;
      }
      onRequestUnlockModal?.(item);
    } else {
      onEpisodePress(item);
    }
  };

  const handleSelectSeason = (seasonNumber: number) => {
    setSelectedSeasonNumber(seasonNumber);
  };

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={onClose}
        heightPercentage={75}
        showDragHandle={true}
        backdropColor="rgba(0, 0, 0, 0.5)"
        containerStyle={{ paddingHorizontal: 0, paddingTop: 0 }}
      >
        {/* Show Header */}
        <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
          <View style={{ flexDirection: 'row' }}>
            <View
              style={{
                width: 60,
                height: 80,
                borderRadius: 6,
                backgroundColor: colors.background.tertiary,
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden',
                marginRight: 12,
              }}
            >
              {showData?.thumbnail ? (
                <Image
                  source={{ uri: showData.thumbnail }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              ) : (
                <GlobalText
                  style={[typography.smallText, { color: colors.text.tertiary, fontSize: 10 }]}
                >
                  {t('episode_modal.no_image', 'No Image')}
                </GlobalText>
              )}
            </View>

            <View style={{ flex: 1, justifyContent: 'center' }}>
              <GlobalText
                style={[
                  typography.heading2,
                  { fontSize: 18, marginBottom: 6, color: colors.text.primary },
                ]}
              >
                {showData?.title}
              </GlobalText>

              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                <GlobalText
                  style={[typography.bodyText, { color: colors.text.secondary, marginRight: 8 }]}
                >
                  {showData?.genre?.name}
                </GlobalText>
                <View
                  style={{
                    backgroundColor: colors.background.tertiary,
                    borderRadius: 12,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                    {t('episode_modal.episodes_count', `${totalEpisodes} episodes`, {
                      count: totalEpisodes,
                    })}
                  </GlobalText>
                </View>
              </View>

              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center' }}
                onPress={() => {
                  if (!userHasRated && completedEpisodesCount < 3) {
                    showRatingGateToast(
                      t(
                        'episode_modal.rating_gate_message',
                        'Please watch at least 3 episodes before rating.'
                      )
                    );
                    return;
                  }
                  setRatingModalVisible(true);
                }}
                activeOpacity={0.7}
              >
                <RatingIcon
                  width={14}
                  height={14}
                  style={{ marginRight: 4 }}
                  color={colors.text.muted}
                  fill={colors.text.muted}
                />
                <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
                  {t('episode_modal.rated', '{{rating}} ({{total}}) Rated', {
                    rating: averageRating !== null ? averageRating.toFixed(1) : '--',
                    total:
                      totalRatings >= 1000
                        ? `${(totalRatings / 1000).toFixed(1)}K`
                        : String(totalRatings),
                  })}
                </GlobalText>
                <RightArrow
                  width={18}
                  height={20}
                  style={{ marginLeft: 4 }}
                  color={colors.text.muted}
                  fill={colors.text.muted}
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Tab Selector */}
        <View
          style={{
            flexDirection: 'row',
            borderBottomWidth: 1,
            borderBottomColor: colors.border.primary,
            marginHorizontal: 0,
          }}
        >
          <TouchableOpacity
            style={{
              flex: 1,
              paddingVertical: 12,
              borderBottomWidth: 2,
              borderBottomColor: selectedTab === 'synopsis' ? colors.ui.accent : 'transparent',
            }}
            onPress={() => setSelectedTab('synopsis')}
          >
            <GlobalText
              style={[
                typography.bodyText,
                {
                  textAlign: 'center',
                  color: colors.text.primary,
                  fontWeight: selectedTab === 'synopsis' ? '600' : '400',
                },
              ]}
            >
              {t('episode_modal.synopsis', 'Synopsis')}
            </GlobalText>
          </TouchableOpacity>

          <TouchableOpacity
            style={{
              flex: 1,
              paddingVertical: 12,
              borderBottomWidth: 2,
              borderBottomColor: selectedTab === 'episodes' ? colors.ui.accent : 'transparent',
            }}
            onPress={() => setSelectedTab('episodes')}
          >
            <GlobalText
              style={[
                typography.bodyText,
                {
                  textAlign: 'center',
                  color: colors.text.primary,
                  fontWeight: selectedTab === 'episodes' ? '600' : '400',
                },
              ]}
            >
              {t('episode_modal.episodes', 'Episodes')}
            </GlobalText>
          </TouchableOpacity>
        </View>

        {/* Tab Content */}
        <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 16 }}>
          {selectedTab === 'synopsis' ? (
            <SynopsisTab
              showData={showData}
              totalEpisodes={totalEpisodes}
              isRefreshing={isRefreshing}
              onRefresh={() => fetchShowEpisodes(true)}
              onShowPress={onShowPress}
              onBeforeNavigate={onClose}
            />
          ) : (
            <EpisodesTab
              currentSeason={currentSeason}
              selectedSeasonNumber={selectedSeasonNumber}
              totalSeasons={displaySeasons.length}
              isRefreshing={isRefreshing}
              isLoading={isLoading}
              hasError={hasError}
              showData={showData}
              coinSystemEnabled={coinSystemEnabled}
              onRefresh={() => fetchShowEpisodes(true)}
              onRetry={() => fetchShowEpisodes(false)}
              onEpisodePress={handleEpisodePress}
              seasons={displaySeasons}
              onSeasonChange={handleSelectSeason}
            />
          )}

          {/* Rating Bottom Sheet - rendered inside BottomSheet's Modal so absolute positioning covers full screen */}
          <BottomSheetRating
            visible={ratingModalVisible}
            showId={showId}
            onClose={() => setRatingModalVisible(false)}
            onSubmitSuccess={fetchRatingStats}
          />

          {/* Rating gate toast */}
          {ratingGateToastMessage !== '' && (
            <Animated.View
              style={{
                position: 'absolute',
                bottom: 20,
                left: 20,
                right: 20,
                backgroundColor: colors.background.input,
                borderRadius: 12,
                padding: 14,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.25,
                shadowRadius: 3.84,
                elevation: 5,
                zIndex: 9999,
                opacity: ratingGateToastOpacity,
                transform: [
                  {
                    translateY: ratingGateToastOpacity.interpolate({
                      inputRange: [0, 1],
                      outputRange: [20, 0],
                    }),
                  },
                ],
              }}
            >
              <GlobalText
                style={[typography.smallText, { color: colors.text.primary, textAlign: 'center' }]}
              >
                {ratingGateToastMessage}
              </GlobalText>
            </Animated.View>
          )}
        </View>
      </BottomSheet>
    </>
  );
};

export default EpisodesModalEnhanced;
