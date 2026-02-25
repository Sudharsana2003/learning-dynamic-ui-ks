import React, { useEffect, useRef } from 'react';
import { View, ActivityIndicator, Text, Platform } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getEpisodeDetail } from 'api/video';
import { trackEvent } from '@/services/posthog';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

/**
 * This lightweight gate screen is the deep link target for paths like /video/:episodeId.
 * It looks up the episode's showId using the backend Episode Detail API, then seamlessly
 * forwards the user to the real VideoFeedScreen with both showId and episodeId provided.
 *
 * Keeping this resolution outside VideoFeedScreen honors the requirement to not modify
 * the main feed screen and ensures navigation always supplies showId.
 */

type RouteParams = {
  episodeId?: number;
  showId?: number; // If provided internally, we bypass fetch
  rewindSeconds?: number; // Seconds to rewind on arrival (from notification tap)
};

const EpisodeEntryScreen: React.FC = () => {
  const route = useRoute();
  const navigation = useNavigation<any>();
  const { episodeId, showId, rewindSeconds } = route.params as RouteParams;
  const { colors } = useTheme();
  const { t } = useTranslation();
  const hasNavigated = useRef(false);

  useEffect(() => {
    if (hasNavigated.current) return;
    let cancelled = false;

    const forward = (resolvedShowId: number) => {
      if (cancelled || hasNavigated.current) return;
      hasNavigated.current = true;
      navigation.reset({
        index: 1,
        routes: [
          { name: 'Root' },
          { name: 'VideoFeedScreen', params: { showId: resolvedShowId, episodeId, rewindSeconds } },
        ],
      });
    };

    const resolveAndForward = async () => {
      if (!episodeId) {
        if (!cancelled && !hasNavigated.current) {
          hasNavigated.current = true;
          // Missing episode id entirely – send user to Root
          navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
        }
        return;
      }
      try {
        const res = await getEpisodeDetail(episodeId);

        if (!res || !res.data) {
          console.warn('Episode detail returned no data for episode', episodeId);
          navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
          return;
        }

        // Support both possible backend shapes: show:{id: X} or show_id: X
        const sid = res?.data?.show?.id ?? res?.data?.show_id;
        if (sid) {
          // Track episode detail view via deep link
          await trackEvent('episode_detail_viewed', {
            episode_id: episodeId,
            show_id: sid,
            entry_point: 'deep_link',
            platform: Platform.OS,
          });

          forward(sid);
        } else {
          console.warn('Episode detail returned no show id for episode', episodeId);
          if (!hasNavigated.current) {
            hasNavigated.current = true;
            navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
          }
        }
      } catch (e: any) {
        console.warn('Failed to resolve showId for episode', episodeId, e);

        if (e?.response?.status === 403) {
          console.log('Show is not available (inactive or coming soon)');
        }

        navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
      }
    };

    if (showId && episodeId) {
      forward(showId);
    } else if (episodeId) {
      resolveAndForward();
    } else if (!hasNavigated.current) {
      hasNavigated.current = true;
      navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
    }

    return () => {
      cancelled = true;
    };
  }, [episodeId, showId, rewindSeconds]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <ActivityIndicator color={colors.text.primary} />
      {!episodeId && (
        <Text style={{ color: colors.background.primary, marginTop: 12 }}>
          {t('entry_screen.redirecting')}
        </Text>
      )}
    </View>
  );
};

export default EpisodeEntryScreen;
