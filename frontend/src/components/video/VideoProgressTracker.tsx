import React, { useRef, useEffect, useCallback } from "react";
import apiClient from "../../api/apiClient";

interface ProgressDataPoint {
  current_time: number;
  total_duration: number;
  percentage_watched: number;
  completed: boolean;
  timestamp: number;
}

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
  const pendingUpdate = useRef(false); // Prevent overlapping API calls
  const failureCount = useRef(0); // Track consecutive failures for backoff
  const progressBatch = useRef<ProgressDataPoint[]>([]); // Batch progress updates
  const batchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Reset completion tracking when episode changes
  useEffect(() => {
    completionTracked.current = false;
    lastProgressUpdate.current = 0;
    pendingUpdate.current = false; // Reset pending state
    failureCount.current = 0; // Reset failure count
    progressBatch.current = []; // Clear batch
    
    // Clear any pending batch timeout
    if (batchTimeoutRef.current) {
      clearTimeout(batchTimeoutRef.current);
      batchTimeoutRef.current = null;
    }
  }, [episodeId]);

  // Calculates appropriate tracking interval based on video duration and failure count
  const getTrackingInterval = (videoDuration: number) => {
    const baseInterval = (() => {
      if (videoDuration < 30) return 10000; // Track every 10 seconds for very short videos
      if (videoDuration < 120) return 15000; // Track every 15 seconds for short videos
      if (videoDuration < 300) return 30000; // Track every 30 seconds for medium videos
      return 45000; // Track every 45 seconds for long videos
    })();
    
    // Apply exponential backoff on failures (max 5 minutes)
    const backoffMultiplier = Math.min(Math.pow(2, failureCount.current), 10);
    return Math.min(baseInterval * backoffMultiplier, 300000);
  };

  // Sends batched video progress data to backend API
  const sendProgressBatch = useCallback(
    async (forceSend = false) => {
      if (progressBatch.current.length === 0 || pendingUpdate.current) {
        return;
      }

      // Don't send unless we have enough data or forced (completion/interval)
      const shouldSend = forceSend || progressBatch.current.length >= 3;
      if (!shouldSend) return;

      pendingUpdate.current = true;

      try {
        const batchData = [...progressBatch.current]; // Copy current batch
        progressBatch.current = []; // Clear batch immediately

        // Send batch to backend
        await apiClient.post(`/user_progress/video/progress/batch/${episodeId}/`, {
          session_id: `session_${episodeId}_${Date.now()}`,
          progress_data: batchData,
        });

        lastProgressUpdate.current = Date.now();
        failureCount.current = 0; // Reset failure count on success

        console.log(`📊 Sent progress batch: ${batchData.length} data points for episode ${episodeId}`);
        
        // Log completion if any data point is completed
        const hasCompletion = batchData.some(data => data.completed);
        if (hasCompletion) {
          console.info(`✅ Video episode ${episodeId} marked as completed in batch`);
        }
      } catch (error: any) {
        failureCount.current += 1;
        console.error(`Failed to send progress batch (attempt ${failureCount.current}):`, error);
        
        // Log specific error types for debugging
        if (error?.response?.status === 503) {
          console.warn(`Server overload detected. Will retry batch in ${getTrackingInterval(duration)/1000}s`);
        }
        
        // On failure, we've already cleared the batch, so data is lost
        // This is acceptable as we prioritize not overwhelming the server
      } finally {
        pendingUpdate.current = false;
      }
    },
    [episodeId, duration],
  );

  // Adds progress data to batch and schedules sending
  const addProgressToBatch = useCallback(
    (currentTime: number, forceCompletion = false) => {
      if (!episodeId || duration <= 0) {
        return;
      }

      const totalDurationSeconds = duration;
      const watchPercentage = Math.min(
        (currentTime / totalDurationSeconds) * 100,
        100,
      );
      const isCompleted = watchPercentage >= 95 || forceCompletion;

      // Mark as completed if near end or explicitly forced
      if (isCompleted && !completionTracked.current) {
        completionTracked.current = true;
        console.log(`Marking episode ${episodeId} as COMPLETED for batch!`);
      }

      // Add to batch
      const progressData: ProgressDataPoint = {
        current_time: currentTime,
        total_duration: totalDurationSeconds,
        percentage_watched: watchPercentage,
        completed: isCompleted,
        timestamp: Date.now(),
      };

      progressBatch.current.push(progressData);

      // Clear any existing timeout
      if (batchTimeoutRef.current) {
        clearTimeout(batchTimeoutRef.current);
      }

      // Send immediately if completion or batch is full
      if (isCompleted || progressBatch.current.length >= 5) {
        sendProgressBatch(true);
      } else {
        // Schedule batch send after delay
        batchTimeoutRef.current = setTimeout(() => {
          sendProgressBatch(false);
        }, 30000); // Send batch every 30 seconds max
      }
    },
    [episodeId, duration, sendProgressBatch],
  );

  // Consolidated progress tracking with smart intervals and completion detection
  useEffect(() => {
    if (!isActive || !player || duration <= 0) return;

    const trackingInterval = getTrackingInterval(duration);

    const interval = setInterval(() => {
      try {
        if (player && player.playing) {
          const currentTime = player.currentTime ?? 0;
          
          if (currentTime > 0) {
            const now = Date.now();
            const watchPercentage = (currentTime / duration) * 100;
            
            // Check if we should send progress update
            const shouldUpdate = 
              lastProgressUpdate.current === 0 || // First update
              now - lastProgressUpdate.current >= trackingInterval || // Regular interval
              (watchPercentage >= 95 && !completionTracked.current); // Completion check
            
            if (shouldUpdate) {
              const forceCompletion = watchPercentage >= 95 && !completionTracked.current;
              addProgressToBatch(currentTime, forceCompletion);
            }
          }
        }
      } catch (error) {
        // Player was released, skip this interval
      }
    }, Math.min(trackingInterval, 10000)); // Check more frequently but only send based on interval

    return () => clearInterval(interval);
  }, [player, duration, addProgressToBatch, isActive]);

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

  // Cleanup effect to send final batch on unmount
  useEffect(() => {
    return () => {
      // Send any remaining batch data before unmounting
      if (progressBatch.current.length > 0) {
        sendProgressBatch(true);
      }
      
      // Clear timeout
      if (batchTimeoutRef.current) {
        clearTimeout(batchTimeoutRef.current);
      }
    };
  }, [sendProgressBatch]);

  // Component handles tracking logic without rendering any UI
  return null;
};

export default VideoProgressTracker;
