import React, { useRef, useEffect, useCallback } from "react";
import apiClient from "../../api/apiClient";

interface VideoProgressTrackerProps {
  player: any;
  episodeId: number;
  duration: number;
  isActive: boolean;
  onCurrentTimeUpdate?: (time: number) => void;
}

/**
 * Component that tracks video viewing progress and sends data to backend API.
 * Dynamically adjusts tracking intervals based on video duration and handles completion status.
 */
const VideoProgressTracker: React.FC<VideoProgressTrackerProps> = ({
  player,
  episodeId,
  duration,
  isActive,
  onCurrentTimeUpdate,
}) => {
  const lastProgressUpdate = useRef(0);
  const completionTracked = useRef(false);

  // Reset completion tracking when episode changes
  useEffect(() => {
    completionTracked.current = false;
    lastProgressUpdate.current = 0;
  }, [episodeId]);

  // Calculates appropriate tracking interval based on video duration
  const getTrackingInterval = (videoDuration: number) => {
    if (videoDuration < 30) return 5000; // Track every 5 seconds for very short videos
    if (videoDuration < 120) return 10000; // Track every 10 seconds for short videos
    return 30000; // Track every 30 seconds for normal/long videos
  };

  // Sends video progress data to backend API with completion detection
  const trackVideoProgress = useCallback(
    async (currentTime: number, forceCompletion = false) => {
      if (!episodeId || duration <= 0) {
        return;
      }

      const totalDurationSeconds = duration; // Duration is already in seconds
      const watchPercentage = Math.min(
        (currentTime / totalDurationSeconds) * 100,
        100,
      );
      const isCompleted = watchPercentage >= 95 || forceCompletion;

      // Mark as completed if near end or explicitly forced
      if (isCompleted && !completionTracked.current) {
        completionTracked.current = true;
        console.log(`Marking episode ${episodeId} as COMPLETED!`);
      }

      try {
        await apiClient.post(`/user_progress/video/progress/${episodeId}/`, {
          current_time: currentTime,
          total_duration: totalDurationSeconds,
          percentage_watched: watchPercentage,
          completed: isCompleted,
          session_id: `session_${episodeId}_${Date.now()}`,
        });

        lastProgressUpdate.current = Date.now();

        if (isCompleted) {
          console.info(
            `Video episode ${episodeId} marked as completed at ${watchPercentage.toFixed(1)}%`,
          );
        }
      } catch (error) {
        console.error("Failed to track video progress:", error);
      }
    },
    [episodeId, duration],
  );

  // Tracks video progress when user starts watching
  useEffect(() => {
    try {
      if (
        player &&
        player.playing &&
        duration > 0 &&
        player.currentTime > 0 &&
        isActive
      ) {
        const now = Date.now();
        if (lastProgressUpdate.current === 0) {
          trackVideoProgress(player.currentTime);
        }
      }
    } catch (error) {
      // Player was released, skip tracking
    }
  }, [
    player?.playing,
    duration,
    player?.currentTime,
    trackVideoProgress,
    isActive,
  ]);

  // Handles video completion when video ends or user seeks to end
  useEffect(() => {
    try {
      if (player && duration > 0 && isActive) {
        const currentTime = player.currentTime ?? 0;
        const watchPercentage = (currentTime / duration) * 100;
        // Mark as completed if video reaches 95% or actually ends
        if (watchPercentage >= 95 && !completionTracked.current) {
          trackVideoProgress(currentTime, true); // Force completion
        }
      }
    } catch (error) {
      // Player was released, skip completion tracking
    }
  }, [player?.currentTime, duration, trackVideoProgress, isActive]);

  // Tracks progress with dynamic intervals based on video duration for API calls only
  useEffect(() => {
    if (!isActive) return;

    const trackingInterval = getTrackingInterval(duration);

    const interval = setInterval(() => {
      try {
        if (player) {
          const newCurrentTime = player.currentTime ?? 0;

          // Send progress data to API based on dynamic interval while video is playing
          if (player.playing && duration > 0 && newCurrentTime > 0) {
            const now = Date.now();

            if (
              lastProgressUpdate.current === 0 ||
              now - lastProgressUpdate.current >= trackingInterval
            ) {
              trackVideoProgress(newCurrentTime);
            }
          }
        }
      } catch (error) {
        // Player was released, skip this interval
      }
    }, trackingInterval);

    return () => clearInterval(interval);
  }, [player, duration, trackVideoProgress, isActive]);

  // Periodic update for analytics callback (separate from API tracking)
  useEffect(() => {
    if (!isActive) return;

    const interval = setInterval(() => {
      try {
        if (player) {
          const newCurrentTime = player.currentTime ?? 0;
          // Update parent component for analytics tracking only
          onCurrentTimeUpdate?.(newCurrentTime);
        }
      } catch (error) {
        // Player was released, skip analytics update
      }
    }, 5000); // Update analytics every 5 seconds

    return () => clearInterval(interval);
  }, [player, isActive, onCurrentTimeUpdate]);

  // Component handles tracking logic without rendering any UI
  return null;
};

export default VideoProgressTracker;
