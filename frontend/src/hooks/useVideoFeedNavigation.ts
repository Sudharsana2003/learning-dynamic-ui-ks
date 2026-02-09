import { useState, useEffect, useRef, useCallback } from 'react';
import { FlatList, ViewToken, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const [hasOpenModal, setHasOpenModal] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const flatListRef = useRef<FlatList<Episode>>(null);
  const hasInitialized = useRef(false);
  const isInitialScrolling = useRef(false);
  const [isReadyForInteraction, setIsReadyForInteraction] = useState(false);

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

  const handleSelectEpisode = useCallback(
    (episodeId: number) => {
      const index = episodes.findIndex((e) => e.id === episodeId);
      if (index >= 0) {
        const currentIndex = activeIndex;
        const distance = Math.abs(index - currentIndex);

        const shouldAnimate = distance <= 1;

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
  const insets = useSafeAreaInsets();
  const { height } = Dimensions.get('window');
  const itemHeight = height - insets.top - insets.bottom;

  // Use scroll restriction hook:
  // 1. Prevent multi-episode swiping for ALL episodes (one swipe = one episode max)
  // 2. Block forward navigation completely if current episode is locked
  const { onScroll, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd } =
    useScrollRestriction(
      episodes,
      activeIndex,
      flatListRef,
      (episode) => episode.locked === true, // Only restrict forward for locked episodes
      itemHeight
    );

  return {
    activeIndex,
    hasOpenModal,
    setHasOpenModal,
    isPinching,
    handlePinchStart: () => setIsPinching(true),
    handlePinchEnd: () => setIsPinching(false),
    flatListRef,
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig,
    isInitializing: !hasInitialized.current,
    onScroll,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
  };
};
