/**
 * useVideoPlayback Hook
 * 
 * Orchestrates video playback based on multiple conditions.
 * Single source of truth for "should the video be playing?"
 * 
 * Features:
 * - Memoized playback decision (performance)
 * - Automatic play/pause based on conditions
 * - Detailed blocking reason (for debugging)
 * - Safe player command execution
 * 
 * @example
 * const { shouldPlay, isPlaying, blockReason } = useVideoPlayback({
 *   player,
 *   isActive: true,
 *   isReady: true,
 *   userPaused: false,
 *   isLocked: false,
 *   streamAvailable: true
 * });
 */

import { useEffect, useMemo, useState } from 'react';
import type { VideoPlayer } from 'expo-video';

export interface PlaybackConditions {
  /** expo-video player instance */
  player: VideoPlayer | null;
  
  /** Is this episode visible in viewport? */
  isActive: boolean;
  
  /** Is player ready and audio track selected? */
  isReady: boolean;
  
  /** Has user manually paused? */
  userPaused: boolean;
  
  /** Is episode locked/requires unlock? */
  isLocked: boolean;
  
  /** Is stream URL available? */
  streamAvailable: boolean;
  
  /** Is stream currently loading? */
  isLoading?: boolean;
}

type BlockReason = 
  | 'not_active' 
  | 'not_ready' 
  | 'user_paused' 
  | 'locked' 
  | 'no_stream' 
  | 'loading'
  | null;

export interface UseVideoPlaybackReturn {
  /** Should video be playing based on all conditions? */
  shouldPlay: boolean;
  
  /** Is video currently playing? */
  isPlaying: boolean;
  
  /** Reason why playback is blocked (null if should play) */
  blockReason: BlockReason;
  
  /** Human-readable explanation of block reason */
  blockReasonText: string;
}

export const useVideoPlayback = ({
  player,
  isActive,
  isReady,
  userPaused,
  isLocked,
  streamAvailable,
  isLoading = false
}: PlaybackConditions): UseVideoPlaybackReturn => {
  
  const [isPlaying, setIsPlaying] = useState(false);

  /**
   * Determine if video should be playing
   * Memoized for performance - only recalculates when dependencies change
   */
  const shouldPlay = useMemo(() => {
    return (
      isActive &&
      isReady &&
      !userPaused &&
      !isLocked &&
      streamAvailable &&
      !isLoading
    );
  }, [isActive, isReady, userPaused, isLocked, streamAvailable, isLoading]);

  /**
   * Get the reason why playback is blocked
   * Useful for debugging and user feedback
   */
  const blockReason: BlockReason = useMemo(() => {
    if (!isActive) return 'not_active';
    if (!isReady) return 'not_ready';
    if (userPaused) return 'user_paused';
    if (isLocked) return 'locked';
    if (!streamAvailable) return 'no_stream';
    if (isLoading) return 'loading';
    return null;
  }, [isActive, isReady, userPaused, isLocked, streamAvailable, isLoading]);

  /**
   * Human-readable explanation of block reason
   */
  const blockReasonText = useMemo(() => {
    switch (blockReason) {
      case 'not_active':
        return 'Episode not in viewport';
      case 'not_ready':
        return 'Player or audio track not ready';
      case 'user_paused':
        return 'User paused playback';
      case 'locked':
        return 'Episode is locked';
      case 'no_stream':
        return 'Stream URL not available';
      case 'loading':
        return 'Stream is loading';
      default:
        return 'Ready to play';
    }
  }, [blockReason]);

  /**
   * Track player playing state
   */
  useEffect(() => {
    if (!player) return;

    // Update isPlaying state when player changes
    const checkPlaying = () => {
      try {
        setIsPlaying(player.playing);
      } catch (error) {
        // Player might be released
        setIsPlaying(false);
      }
    };

    // Check immediately
    checkPlaying();

    // Check periodically (player.playing can change externally)
    const interval = setInterval(checkPlaying, 100);

    return () => clearInterval(interval);
  }, [player]);

  /**
   * Control playback based on shouldPlay condition
   */
  useEffect(() => {
    if (!player) return;

    try {
      // Verify player is not released
      const _ = player.playing;

      if (shouldPlay && !player.playing) {
        console.log('▶️ Starting playback');
        player.play();
      } else if (!shouldPlay && player.playing) {
        console.log(`⏸️ Pausing playback: ${blockReasonText}`);
        player.pause();
      }
    } catch (error) {
      // Player is released or in invalid state
      console.log('⚠️ Playback control skipped - player unavailable');
    }
  }, [shouldPlay, player, blockReasonText]);

  return {
    shouldPlay,
    isPlaying,
    blockReason,
    blockReasonText
  };
};
