import { useState, useEffect, useRef, useCallback } from 'react';
import { FlatList, ViewToken } from 'react-native';
import type { Episode } from './useEpisodeData';

export const useVideoFeedNavigation = (episodes: Episode[], selectedEpisodeId?: number) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasOpenModal, setHasOpenModal] = useState(false);
  const flatListRef = useRef<FlatList<Episode>>(null);

  // Handle initial navigation to selected episode
  useEffect(() => {
    if (episodes.length === 0 || !selectedEpisodeId) return;

    const selectedIndex = episodes.findIndex((e) => e.id === selectedEpisodeId);
    
    if (selectedIndex >= 0) {
      console.log(`🎯 Navigating to selected episode ${selectedEpisodeId} at index ${selectedIndex}`);
      setActiveIndex(selectedIndex);
      
      // Smooth scroll to selected episode
      try {
        flatListRef.current?.scrollToIndex({
          index: selectedIndex,
          animated: false,
        });
      } catch {
        // Fallback: timeout if item not yet measured
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({
            index: selectedIndex,
            animated: false,
          });
        }, 100);
      }
    } else if (selectedEpisodeId && selectedIndex === -1) {
      console.warn(
        `⚠️ Deep link: Episode ${selectedEpisodeId} not found in show`
      );
    }
  }, [episodes, selectedEpisodeId]);

  const handleSelectEpisode = useCallback((episodeId: number) => {
    const index = episodes.findIndex((e) => e.id === episodeId);
    if (index >= 0) {
      console.log(`👆 Manual episode selection: ${episodeId} at index ${index}`);
      flatListRef.current?.scrollToIndex({ index, animated: true });
      setActiveIndex(index);
    }
  }, [episodes]);

  const onViewableItemsChanged = useCallback((info: { viewableItems: ViewToken[]; changed: ViewToken[]; }) => {
    if (info.viewableItems.length > 0 && info.viewableItems[0].index !== undefined && info.viewableItems[0].index !== null) {
      const newIndex = info.viewableItems[0].index;
      console.log(`👀 Viewable item changed to index: ${newIndex}`);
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