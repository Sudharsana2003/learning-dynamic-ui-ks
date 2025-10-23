import { useState, useEffect, useRef, useCallback } from 'react';
import { FlatList, ViewToken } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Episode } from './useEpisodeData';

export const useVideoFeedNavigation = (episodes: Episode[], selectedEpisodeId?: number) => {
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
      console.log(`🎯 Setting initial episode ${selectedEpisodeId} at index ${selectedIndex}`);
      setActiveIndex(selectedIndex);
      hasInitialized.current = true;
    } else if (selectedEpisodeId && selectedIndex === -1) {
      console.warn(
        `⚠️ Deep link: Episode ${selectedEpisodeId} not found in show`
      );
    }
  }, [episodes, selectedEpisodeId]);

  const handleSelectEpisode = useCallback((episodeId: number) => {
    const index = episodes.findIndex((e) => e.id === episodeId);
    if (index >= 0) {
      const currentIndex = activeIndex;
      const distance = Math.abs(index - currentIndex);
      
      // Only animate if target is adjacent (1 episode away)
      // For larger jumps, instant scroll prevents long animations
      const shouldAnimate = distance <= 1;
      
      console.log(`👆 Manual episode selection: ${episodeId} at index ${index} (distance: ${distance}, animated: ${shouldAnimate})`);
      
      flatListRef.current?.scrollToIndex({ 
        index, 
        animated: shouldAnimate 
      });
      setActiveIndex(index);
    }
  }, [episodes, activeIndex]);

  const onViewableItemsChanged = useCallback((info: { viewableItems: ViewToken[]; changed: ViewToken[]; }) => {
    if (info.viewableItems.length > 0 && info.viewableItems[0].index !== undefined && info.viewableItems[0].index !== null) {
      const newIndex = info.viewableItems[0].index;
      console.log(`👀 Viewable item changed to index: ${newIndex}`);
      
      // Provide haptic feedback when swiping to a new episode
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      
      setActiveIndex(newIndex);
    }
  }, []);

  const viewabilityConfig = {
    itemVisiblePercentThreshold: 80,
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