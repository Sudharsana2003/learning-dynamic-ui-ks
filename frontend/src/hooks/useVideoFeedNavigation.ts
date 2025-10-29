import { useState, useEffect, useRef, useCallback } from "react";
import { FlatList, ViewToken } from "react-native";
import * as Haptics from "expo-haptics";
import type { Episode } from "./useEpisodeData";

export const useVideoFeedNavigation = (
  episodes: Episode[],
  selectedEpisodeId?: number
) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasOpenModal, setHasOpenModal] = useState(false);
  const flatListRef = useRef<FlatList<Episode>>(null);
  const hasInitialized = useRef(false);

  // Set initial active index for selected episode
  // Note: FlatList's initialScrollIndex handles the actual scrolling
  // Only run on initial mount to avoid resetting during episodes refresh
  useEffect(() => {
    if (episodes.length === 0 || !selectedEpisodeId) return;

    // Only set initial index once
    if (hasInitialized.current) return;

    const selectedIndex = episodes.findIndex((e) => e.id === selectedEpisodeId);

    if (selectedIndex >= 0) {
      console.log(
        `🎯 Setting initial episode ${selectedEpisodeId} at index ${selectedIndex}`
      );
      setActiveIndex(selectedIndex);
      hasInitialized.current = true;
    } else if (selectedEpisodeId && selectedIndex === -1) {
      console.warn(
        `⚠️ Deep link: Episode ${selectedEpisodeId} not found in show`
      );
    }
  }, [episodes, selectedEpisodeId]);

  const handleSelectEpisode = useCallback(
    (episodeId: number) => {
      const index = episodes.findIndex((e) => e.id === episodeId);
      if (index >= 0) {
        const currentIndex = activeIndex;
        const distance = Math.abs(index - currentIndex);

        // Only animate if target is adjacent (1 episode away)
        // For larger jumps, instant scroll prevents long animations
        const shouldAnimate = distance <= 1;

        console.log(
          `👆 Manual episode selection: ${episodeId} at index ${index} (distance: ${distance}, animated: ${shouldAnimate})`
        );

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
      if (info.viewableItems.length === 0) return;

      // Get all valid viewable indices
      const viewableIndices = info.viewableItems
        .map((item) => item.index)
        .filter(
          (index): index is number => index !== null && index !== undefined
        )
        .sort((a, b) => a - b);

      if (viewableIndices.length === 0) return;

      console.log(
        `👁️ Viewable episodes: ${viewableIndices
          .map((i) => i + 1)
          .join(", ")} (current: ${activeIndex + 1})`
      );

      // SMART SELECTION: Find the closest episode to current position
      let bestIndex = viewableIndices[0];
      let minDistance = Math.abs(viewableIndices[0] - activeIndex);

      for (const index of viewableIndices) {
        const distance = Math.abs(index - activeIndex);
        if (distance < minDistance) {
          minDistance = distance;
          bestIndex = index;
        }
      }

      // SAFETY CHECK: Reject suspicious large jumps (virtualization bugs)
      if (minDistance > 2) {
        console.log(
          `🚨 REJECTING suspicious jump from Episode ${
            activeIndex + 1
          } to Episode ${bestIndex + 1} (distance: ${minDistance})`
        );
        return;
      }

      // Only update if different
      if (bestIndex !== activeIndex) {
        console.log(
          `📍 Smart navigation: Episode ${activeIndex + 1} → Episode ${
            bestIndex + 1
          }`
        );

        // Provide haptic feedback when swiping to a new episode
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        setActiveIndex(bestIndex);
      }
    },
    [activeIndex]
  );

  const viewabilityConfig = {
    itemVisiblePercentThreshold: 80, // Keep strict threshold
    minimumViewTime: 150, // Add minimum view time
    waitForInteraction: false,
  };

  return {
    activeIndex,
    hasOpenModal,
    setHasOpenModal,
    flatListRef,
    handleSelectEpisode,
    onViewableItemsChanged,
    viewabilityConfig,
  };
};
