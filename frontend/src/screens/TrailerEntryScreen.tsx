import React, { useEffect, useRef } from 'react';
import { View, ActivityIndicator, Text, Platform } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getTrailerPlayback } from 'api/trailer';
import { trackEvent } from '@/services/posthog';
import { TrailerEntryRouteParams } from '@/types/types';
import { useExploreNavigation } from '@/contexts/ExploreNavigationContext';
import { useTranslation } from 'react-i18next';

const TrailerEntryScreen: React.FC = () => {
  const route = useRoute();
  const navigation = useNavigation<any>();
  const { trailerId } = route.params as TrailerEntryRouteParams;
  const { setExploreNavigation } = useExploreNavigation();
  const { t } = useTranslation();
  const hasNavigated = useRef(false);

  useEffect(() => {
    if (hasNavigated.current) {
      return;
    }
    let cancelled = false;

    const forward = () => {
      if (cancelled || hasNavigated.current) return;
      hasNavigated.current = true;
      setExploreNavigation({ trailerId });
      // Navigate directly to Root > Explore in one call
      navigation.navigate('Root', { screen: 'Explore' });
    };

    const resolveAndForward = async () => {
      if (!trailerId) {
        if (!cancelled && !hasNavigated.current) {
          hasNavigated.current = true;
          navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
        }
        return;
      }
      try {
        const res = await getTrailerPlayback(trailerId);
        const sid = res?.data?.show?.id ?? res?.data?.show_id;

        if (sid) {
          await trackEvent('trailer_detail_viewed', {
            trailer_id: trailerId,
            show_id: sid,
            entry_point: 'deep_link',
            platform: Platform.OS,
          });

          forward();
        } else {
          console.warn(
            '[TrailerEntry] Trailer playback returned no show id for trailer',
            trailerId
          );
          if (!hasNavigated.current) {
            hasNavigated.current = true;
            navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
          }
        }
      } catch (e) {
        console.warn('[TrailerEntry] Failed to resolve showId for trailer', trailerId, e);
        if (!hasNavigated.current) {
          hasNavigated.current = true;
          navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
        }
      }
    };

    if (trailerId) {
      resolveAndForward();
    } else if (!hasNavigated.current) {
      hasNavigated.current = true;
      navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
    }

    return () => {
      cancelled = true;
    };
  }, [trailerId]);

  return (
    <View
      style={{ flex: 1, backgroundColor: 'black', alignItems: 'center', justifyContent: 'center' }}
    >
      <ActivityIndicator color="#fff" />
      {!trailerId && (
        <Text style={{ color: 'white', marginTop: 12 }}>{t('entry_screen.redirecting')}</Text>
      )}
    </View>
  );
};

export default TrailerEntryScreen;
