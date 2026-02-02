import React, { useEffect } from 'react';
import { View, ActivityIndicator, Text, Platform } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getTrailerPlayback } from 'api/trailer';
import { trackEvent } from '@/services/posthog';
import { TrailerEntryRouteParams } from '@/types/types';

const TrailerEntryScreen: React.FC = () => {
  const route = useRoute();
  const navigation = useNavigation<any>();
  const { trailerId } = route.params as TrailerEntryRouteParams;

  useEffect(() => {
    let cancelled = false;

    const forward = () => {
      if (cancelled) return;
      navigation.navigate('Root', {
        screen: 'Explore',
        params: { trailerId: trailerId },
      });
    };

    const resolveAndForward = async () => {
      if (!trailerId) {
        if (!cancelled) {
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
          console.warn('Trailer playback returned no show id for trailer', trailerId);
          navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
        }
      } catch (e) {
        console.warn('Failed to resolve showId for trailer', trailerId, e);
        navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
      }
    };

    if (trailerId) {
      resolveAndForward();
    } else {
      navigation.reset({ index: 0, routes: [{ name: 'Root' }] });
    }

    return () => {
      cancelled = true;
    };
  }, [trailerId, navigation]);

  return (
    <View
      style={{ flex: 1, backgroundColor: 'black', alignItems: 'center', justifyContent: 'center' }}
    >
      <ActivityIndicator color="#fff" />
      {!trailerId && <Text style={{ color: 'white', marginTop: 12 }}>Redirecting…</Text>}
    </View>
  );
};

export default TrailerEntryScreen;
