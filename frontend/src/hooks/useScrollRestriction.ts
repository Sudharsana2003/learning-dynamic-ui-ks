import { useRef, useCallback } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, FlatList } from "react-native";
import * as Haptics from "expo-haptics";
import type { Episode } from "./useEpisodeData";

/**
 * Custom hook to restrict forward scrolling when current item meets certain conditions.
 * Useful for preventing users from swiping to next episode when current episode is locked.
 * 
 * @param episodes - Array of episodes
 * @param activeIndex - Current active episode index
 * @param flatListRef - Reference to FlatList component
 * @param shouldRestrict - Function to determine if scroll should be restricted
 * @param itemHeight - Height of each item in the list (for calculating scroll boundaries)
 * @returns Scroll event handlers for FlatList
 */
export const useScrollRestriction = <T extends Episode>(
  items: T[],
  activeIndex: number,
  flatListRef: React.RefObject<FlatList<T> | null>,
  shouldRestrict: (item: T) => boolean,
  itemHeight: number
) => {
  // Track scroll state
  const lastScrollY = useRef(0);
  const initialScrollY = useRef(0);
  const hasShownFeedback = useRef(false);
  const isRestrictedScroll = useRef(false);

  /**
   * Actively monitor and prevent multi-episode scrolling
   * Also blocks forward scrolling completely for restricted items (locked episodes)
   */
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentScrollY = event.nativeEvent.contentOffset.y;
      const currentItem = items[activeIndex];
      const scrollDelta = currentScrollY - initialScrollY.current;
      
      // Calculate which episode user is trying to scroll to
      const targetIndex = Math.round(currentScrollY / itemHeight);
      const indexDelta = Math.abs(targetIndex - activeIndex);
      
      // PREVENT MULTI-EPISODE SWIPING: Only allow scrolling to adjacent episode (±1)
      if (indexDelta > 1) {
        isRestrictedScroll.current = true;
        
        // Snap to the adjacent episode in the scroll direction
        const nextIndex = scrollDelta > 0 ? activeIndex + 1 : activeIndex - 1;
        const clampedIndex = Math.max(0, Math.min(nextIndex, items.length - 1));
        
        flatListRef.current?.scrollToIndex({
          index: clampedIndex,
          animated: false,
        });
        
        if (!hasShownFeedback.current) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          hasShownFeedback.current = true;
        }
      }
      // PREVENT FORWARD SCROLLING FOR LOCKED EPISODES
      else if (currentItem && shouldRestrict(currentItem)) {
        const forwardScrollThreshold = itemHeight * 0.3; // 30% of item height
        
        // If user is trying to scroll forward beyond threshold
        if (scrollDelta > forwardScrollThreshold) {
          isRestrictedScroll.current = true;
          
          // Immediately snap back to current position
          flatListRef.current?.scrollToIndex({
            index: activeIndex,
            animated: false,
          });
          
          // Provide warning haptic feedback
          if (!hasShownFeedback.current) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            hasShownFeedback.current = true;
          }
        }
      }
      
      lastScrollY.current = currentScrollY;
    },
    [items, activeIndex, shouldRestrict, flatListRef, itemHeight]
  );

  /**
   * Capture initial scroll position and reset feedback flag
   */
  const onScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      initialScrollY.current = event.nativeEvent.contentOffset.y;
      lastScrollY.current = event.nativeEvent.contentOffset.y;
      hasShownFeedback.current = false;
      isRestrictedScroll.current = false;
    },
    []
  );

  /**
   * Ensure final position is correct after drag ends
   * Handles any edge cases where scroll might have slipped through
   */
  const onScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentItem = items[activeIndex];
      
      // If restriction was applied, ensure we're at the correct position
      if (currentItem && shouldRestrict(currentItem) && isRestrictedScroll.current) {
        // Final snap to ensure we're at the exact position
        flatListRef.current?.scrollToIndex({
          index: activeIndex,
          animated: true,
        });
      }
      
      // Reset state
      hasShownFeedback.current = false;
      isRestrictedScroll.current = false;
    },
    [items, activeIndex, shouldRestrict, flatListRef]
  );

  /**
   * Handle momentum scroll end to ensure correct final position
   * Prevents multi-episode jumps from momentum
   */
  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentScrollY = event.nativeEvent.contentOffset.y;
      const targetIndex = Math.round(currentScrollY / itemHeight);
      const currentItem = items[activeIndex];
      
      // If we ended up more than 1 episode away, snap back to adjacent episode
      const indexDelta = Math.abs(targetIndex - activeIndex);
      if (indexDelta > 1) {
        const scrollDirection = targetIndex > activeIndex ? 1 : -1;
        const correctedIndex = activeIndex + scrollDirection;
        const clampedIndex = Math.max(0, Math.min(correctedIndex, items.length - 1));
        
        flatListRef.current?.scrollToIndex({
          index: clampedIndex,
          animated: true,
        });
      }
      // If current episode is locked and we tried to scroll forward, snap back
      else if (currentItem && shouldRestrict(currentItem) && targetIndex > activeIndex) {
        flatListRef.current?.scrollToIndex({
          index: activeIndex,
          animated: true,
        });
      }
    },
    [items, activeIndex, shouldRestrict, flatListRef, itemHeight]
  );

  return {
    onScroll,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
  };
};
