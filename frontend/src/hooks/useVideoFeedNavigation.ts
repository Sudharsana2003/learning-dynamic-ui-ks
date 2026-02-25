import { useState, useEffect, useRef, useCallback } from 'react';
import {
  FlatList,
  ViewToken,
  Dimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import type { Episode } from './useEpisodeData';
import { useScrollRestriction } from './useScrollRestriction';

export const useVideoFeedNavigation = (episodes: Episode[], selectedEpisodeId?: number) => {
  // Calculate initial index synchronously to prevent flickering
  const getInitialIndex = () => {
    if (episodes.length === 0 || !selectedEpisodeId) return 0;
    const index = episodes.findIndex((e) => e.id === selectedEpisodeId);
    return index >= 0 ? index : 0;
  };

  const [activeIndex, setActiveIndex] = useState(() => getInitialIndex());
  const isPinchingShared = useSharedValue(false);
  const flatListRef = useRef<FlatList<Episode>>(null);
  const hasInitialized = useRef(false);
  const isInitialScrolling = useRef(false);
  const scrollActiveIndexRef = useRef(activeIndex);
  const [isReadyForInteraction, setIsReadyForInteraction] = useState(false);

  // Gate pinch on whether the active video has loaded.
  // Users can always scroll freely — pinch still needs video loaded.
  const [activeVideoLoaded, setActiveVideoLoaded] = useState(false);

  // Reset loaded state when active episode changes
  useEffect(() => {
    setActiveVideoLoaded(false);
  }, [activeIndex]);

  const handleVideoLoaded = useCallback(() => {
    setActiveVideoLoaded(true);
  }, []);

  // SharedValue gate for pinch — mirrors activeVideoLoaded on UI thread
  const pinchAllowedShared = useSharedValue(false);
  useEffect(() => {
    pinchAllowedShared.value = activeVideoLoaded;
  }, [activeVideoLoaded, pinchAllowedShared]);

  useEffect(() => {
    isInitialScrolling.current = false;
  }, [selectedEpisodeId]);

  // Update activeIndex when episodes load (only runs once)
  useEffect(() => {
    if (episodes.length === 0 || hasInitialized.current) {
      return;
    }

    // If no specific episode selected, start from index 0
    if (!selectedEpisodeId) {
      hasInitialized.current = true;
      setIsReadyForInteraction(true);
      return;
    }

    const selectedIndex = episodes.findIndex((e) => e.id === selectedEpisodeId);

    if (selectedIndex !== -1) {
      // Mark as initialized IMMEDIATELY to prevent metadata fetch for wrong episode
      hasInitialized.current = true;
      isInitialScrolling.current = true;

      // Only update if different to prevent unnecessary re-render
      if (activeIndex !== selectedIndex) {
        setActiveIndex(selectedIndex);
      }

      // Enable interactions immediately so metadata fetch can proceed with correct index
      setIsReadyForInteraction(true);

      // Scroll to it after a short delay for UI stability
      setTimeout(() => {
        flatListRef.current?.scrollToIndex({
          index: selectedIndex,
          animated: false,
        });

        setTimeout(() => {
          isInitialScrolling.current = false;
        }, 300);
      }, 500);
    }
  }, [episodes, selectedEpisodeId, activeIndex]);

  // Keep scrollActiveIndexRef in sync when activeIndex changes externally
  useEffect(() => {
    scrollActiveIndexRef.current = activeIndex;
  }, [activeIndex]);

  const handleSelectEpisode = useCallback(
    (episodeId: number) => {
      const index = episodes.findIndex((e) => e.id === episodeId);
      if (index >= 0) {
        const currentIndex = activeIndex;
        const distance = Math.abs(index - currentIndex);

        const shouldAnimate = distance <= 1;

        scrollActiveIndexRef.current = index;
        flatListRef.current?.scrollToIndex({
          index,
          animated: shouldAnimate,
        });
        setActiveIndex(index);
      }
    },
    [episodes, activeIndex]
  );

  const onViewableItemsChanged = useCallback(
    (info: { viewableItems: ViewToken[]; changed: ViewToken[] }) => {
      if (!isReadyForInteraction || info.viewableItems.length === 0) {
        return;
      }

      if (isInitialScrolling.current) {
        console.log('[useVideoFeedNavigation] Ignoring viewability change during initial scroll');
        return;
      }

      const viewableItem = info.viewableItems[0];
      if (viewableItem.index !== null && viewableItem.index !== activeIndex) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setActiveIndex(viewableItem.index);
      }
    },
    [activeIndex, isReadyForInteraction]
  );

  const viewabilityConfig = {
    itemVisiblePercentThreshold: 80, // Keep strict threshold
    minimumViewTime: 150, // Add minimum view time
    waitForInteraction: false,
  };

  // Calculate item height for scroll restriction
  const { height } = Dimensions.get('window');
  const itemHeight = height;
  const headerHeight = itemHeight;

  // Use scroll restriction hook:
  // 1. Locked episode snap-back after momentum settles
  const { onScroll: onScrollRestriction, onMomentumScrollEnd: onMomentumScrollEndRestriction } =
    useScrollRestriction(
      episodes,
      activeIndex,
      flatListRef,
      (episode) => episode.locked === true, // Only restrict forward for locked episodes
      itemHeight,
      headerHeight
    );

  // Midpoint-based active index switching (Instagram Reels behavior).
  // Computes which video occupies the center of the screen during scroll
  // and updates activeIndex immediately at the 50% boundary.
  // Debounced to prevent rapid isNextVideo flipping that causes concurrent
  // replaceAsync calls on multiple players → native OOM crash on Android.
  const pendingIndexRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Run scroll restriction logic first
      onScrollRestriction(event);

      // Skip during initial programmatic scroll
      if (isInitialScrolling.current) return;

      const scrollY = event.nativeEvent.contentOffset.y;

      // Clamp scroll so user only sees the text half of boundary pages.
      // Header: text is in bottom half → allow scrolling down to headerHeight/2
      // Footer: text is in top half → allow scrolling up to last episode + half page
      const minScroll = headerHeight / 4;
      const maxScroll = headerHeight + (episodes.length - 1) * itemHeight + headerHeight / 4;
      if (scrollY < minScroll || scrollY > maxScroll) {
        flatListRef.current?.scrollToOffset({
          offset: Math.max(minScroll, Math.min(scrollY, maxScroll)),
          animated: false,
        });
        return;
      }

      const midpointIndex = Math.round((scrollY - headerHeight) / itemHeight);
      const clampedIndex = Math.max(0, Math.min(midpointIndex, episodes.length - 1));

      if (clampedIndex === scrollActiveIndexRef.current) return;

      // Only allow ±1 transitions — pagingEnabled handles single-page snapping
      if (Math.abs(clampedIndex - scrollActiveIndexRef.current) > 1) return;

      scrollActiveIndexRef.current = clampedIndex;

      // Debounce the React state update so rapid scrolling doesn't flip
      // isNextVideo across multiple VideoScreen instances simultaneously.
      if (pendingIndexRef.current) clearTimeout(pendingIndexRef.current);
      pendingIndexRef.current = setTimeout(() => {
        pendingIndexRef.current = null;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setActiveIndex(clampedIndex);
      }, 80);
    },
    [onScrollRestriction, episodes.length, itemHeight, headerHeight]
  );

  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Run locked-episode restriction first
      onMomentumScrollEndRestriction(event);

      const scrollY = event.nativeEvent.contentOffset.y;

      // Snap back immediately if paging landed on a boundary page
      if (scrollY < headerHeight) {
        flatListRef.current?.scrollToIndex({ index: 0, animated: true });
        return;
      }

      const lastEpisodeOffset = headerHeight + (episodes.length - 1) * itemHeight;
      if (scrollY > lastEpisodeOffset) {
        flatListRef.current?.scrollToIndex({
          index: Math.max(0, episodes.length - 1),
          animated: true,
        });
      }
    },
    [onMomentumScrollEndRestriction, headerHeight, episodes.length, itemHeight]
  );

  return {
    activeIndex,
    isPinchingShared,
    pinchAllowedShared,
    handleVideoLoaded,
    flatListRef,
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig,
    isInitializing: !hasInitialized.current,
    onScroll,
    onMomentumScrollEnd,
  };
};
