import React, { useEffect } from 'react';

interface VideoProgressTrackerProps {
  player: any;
  episodeId: number;
  duration: number;
  isActive: boolean;
  onCurrentTimeUpdate?: (time: number) => void;
}

/**
 * Component that periodically reports the player's current time to the parent
 * for analytics tracking (PostHog) and autoplay detection.
 * Progress is NOT saved to the backend — episodes always start from 0.
 */
const VideoProgressTracker: React.FC<VideoProgressTrackerProps> = ({
  player,
  onCurrentTimeUpdate,
}) => {
  useEffect(() => {
    if (!player) return;

    const interval = setInterval(() => {
      try {
        if (player && player.playing) {
          const newCurrentTime = player.currentTime ?? 0;
          onCurrentTimeUpdate?.(newCurrentTime);
        }
      } catch {
        // Player was released, skip update
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [player, onCurrentTimeUpdate]);

  return null;
};

export default VideoProgressTracker;
