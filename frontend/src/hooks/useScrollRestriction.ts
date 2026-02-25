import { useCallback } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, FlatList } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Episode } from './useEpisodeData';

/**
 * Scroll restriction hook for vertical video feed.
 *
 * With `pagingEnabled={true}` on the FlatList, native iOS/Android paging
 * guarantees single-page snapping — no need for multi-episode correction.
 *
 * This hook handles:
 * - Locked episode snap-back: after momentum settles, snap back if the user
 *   scrolled forward onto a locked episode.
 *
 * Boundary feedback is handled by the header/footer boundary pages, not here.
 */
export const useScrollRestriction = <T extends Episode>(
  items: T[],
  activeIndex: number,
  flatListRef: React.RefObject<FlatList<T> | null>,
  shouldRestrict: (item: T) => boolean,
  itemHeight: number,
  headerHeight: number
) => {
  /**
   * Continuous scroll monitoring — no-op now that boundary haptics are removed.
   * Kept as a pass-through so callers don't need conditional wiring.
   */
  const onScroll = useCallback((_event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Boundary haptics removed — handled by boundary pages
  }, []);

  /**
   * Post-momentum: snap back if momentum carried the user onto a locked episode.
   * This fires after the gesture + deceleration have fully settled, so it won't
   * fight the user's finger or `pagingEnabled`'s native deceleration.
   */
  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentScrollY = event.nativeEvent.contentOffset.y;
      const targetIndex = Math.round((currentScrollY - headerHeight) / itemHeight);
      const currentItem = items[activeIndex];

      // Locked episode — momentum carried past current, snap back
      if (currentItem && shouldRestrict(currentItem) && targetIndex > activeIndex) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        flatListRef.current?.scrollToIndex({
          index: activeIndex,
          animated: true,
        });
      }
    },
    [items, activeIndex, shouldRestrict, flatListRef, itemHeight, headerHeight]
  );

  return {
    onScroll,
    onMomentumScrollEnd,
  };
};
