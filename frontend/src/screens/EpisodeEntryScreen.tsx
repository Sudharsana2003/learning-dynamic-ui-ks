import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  ActivityIndicator,
  Text,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getEpisodeDetail } from 'api/video';
import { trackEvent } from '@/services/posthog';
import { useTheme } from '../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import CancelIcon from '@/assets/buyCoins/Cancel Icon.svg';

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
  const [showUnavailableModal, setShowUnavailableModal] = useState(false);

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
          setShowUnavailableModal(true);
          return;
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

      {/* Show Unavailable Modal */}
      {showUnavailableModal && (
        <View style={styles.overlay}>
          <Pressable
            style={styles.backdrop}
            onPress={() => {
              setShowUnavailableModal(false);
              navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
            }}
          />
          <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
            {/* Close button */}
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => {
                setShowUnavailableModal(false);
                navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
              }}
              hitSlop={8}
            >
              <CancelIcon width={28} height={28} />
            </TouchableOpacity>

            {/* Icon */}
            <View style={styles.iconWrapper}>
              <View style={styles.iconCircleOuter}>
                <View style={[styles.iconCircleInner, { backgroundColor: colors.brand.primary }]}>
                  <Text style={styles.iconExclaim}>!</Text>
                </View>
              </View>
            </View>

            {/* Title */}
            <Text style={[styles.title, { color: colors.text.primary }]}>
              {t('entry_screen.show_unavailable_title')}
            </Text>

            {/* Message */}
            <Text style={[styles.message, { color: colors.text.muted }]}>
              {t('entry_screen.show_unavailable_message')}
            </Text>

            {/* CTA Button */}
            <TouchableOpacity
              style={styles.ctaWrapper}
              activeOpacity={0.85}
              onPress={() => {
                setShowUnavailableModal(false);
                navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
              }}
            >
              <LinearGradient
                colors={[
                  colors.brand.gradientStart,
                  colors.brand.gradientMid,
                  colors.brand.gradientEnd,
                ]}
                locations={[0, 0.3, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ctaBtn}
              >
                <Text style={styles.ctaBtnText}>{t('entry_screen.go_home')}</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 300,
    elevation: 300,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  container: {
    width: '85%',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 32,
    alignItems: 'center',
  },
  closeBtn: {
    alignSelf: 'flex-end',
    marginBottom: 4,
  },
  iconWrapper: {
    marginTop: 8,
    marginBottom: 20,
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  message: {
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  ctaWrapper: {
    width: '100%',
    borderRadius: 37,
    overflow: 'hidden',
  },
  ctaBtn: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  iconCircleOuter: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(231, 31, 44, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconExclaim: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 32,
  },
});

export default EpisodeEntryScreen;
