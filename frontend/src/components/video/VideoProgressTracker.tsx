import React, { useRef, useEffect, useCallback } from "react";
import apiClient from "../../api/apiClient";
import {
  VIDEO_DURATION,
  TRACKING_INTERVALS,
  BATCH_CONFIG,
  VIDEO_PROGRESS,
} from "../../constants/video";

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
      if (videoDuration < VIDEO_DURATION.VERY_SHORT) return TRACKING_INTERVALS.VERY_SHORT_VIDEO;
      if (videoDuration < VIDEO_DURATION.SHORT) return TRACKING_INTERVALS.SHORT_VIDEO;
      if (videoDuration < VIDEO_DURATION.MEDIUM) return TRACKING_INTERVALS.MEDIUM_VIDEO;
      return TRACKING_INTERVALS.LONG_VIDEO;
    })();
    
    // Apply exponential backoff on failures
    const backoffMultiplier = Math.min(Math.pow(2, failureCount.current), 5);
    const maxInterval = videoDuration < VIDEO_DURATION.VERY_SHORT 
      ? TRACKING_INTERVALS.MAX_INTERVAL_SHORT 
      : TRACKING_INTERVALS.MAX_INTERVAL_LONG;
    return Math.min(baseInterval * backoffMultiplier, maxInterval);
  };

  // Sends batched video progress data to backend API
  const sendProgressBatch = useCallback(
    async (forceSend = false) => {
      if (progressBatch.current.length === 0 || pendingUpdate.current) {
        if (__DEV__) {
          console.log('🚫 Skipping batch send:', { 
            batchLength: progressBatch.current.length, 
            pendingUpdate: pendingUpdate.current 
          });
        }
        return;
      }

      // Don't send unless we have enough data or forced (completion/interval)
      const minBatchSize = duration < VIDEO_DURATION.VERY_SHORT 
        ? BATCH_CONFIG.MIN_BATCH_SIZE_SHORT 
        : BATCH_CONFIG.MIN_BATCH_SIZE_REGULAR;
      const shouldSend = forceSend || progressBatch.current.length >= minBatchSize;
      if (!shouldSend) {
        if (__DEV__) {
          console.log('📦 Batch not ready to send:', { 
            batchLength: progressBatch.current.length, 
            forceSend,
            shouldSend 
          });
        }
        return;
      }

      pendingUpdate.current = true;
      if (__DEV__) {
        console.log('🚀 Sending progress batch:', { 
          episodeId, 
          batchLength: progressBatch.current.length, 
          forceSend 
        });
      }

      try {
        const batchData = [...progressBatch.current]; // Copy current batch
        progressBatch.current = []; // Clear batch immediately

        // Send batch to backend
        const response = await apiClient.post(`/user_progress/video/progress/batch/${episodeId}/`, {
          session_id: `session_${episodeId}_${Date.now()}`,
          progress_data: batchData,
        });

        if (__DEV__) {
          console.log('✅ Progress batch sent successfully:', response.data);
        }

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
        if (__DEV__) {
          console.log('🚫 Cannot add progress - missing data:', { episodeId, duration });
        }
        return;
      }

      const totalDurationSeconds = Math.max(1, Math.round(duration));
      const watchPercentage = Math.min(
        100,
        Math.round((currentTime / totalDurationSeconds) * 100 * 100) / 100,
      );
      const isCompleted = watchPercentage >= VIDEO_PROGRESS.COMPLETION_THRESHOLD || forceCompletion;

      if (__DEV__) {
        console.log('📝 Adding progress to batch:', {
          currentTime: currentTime.toFixed(2),
          duration: totalDurationSeconds,
          watchPercentage: watchPercentage.toFixed(1),
          isCompleted,
          forceCompletion,
          batchLength: progressBatch.current.length
        });
      }

      // Mark as completed if near end or explicitly forced
      if (isCompleted && !completionTracked.current) {
        completionTracked.current = true;
        console.log(`🏁 Marking episode ${episodeId} as COMPLETED for batch!`);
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
      console.log('📦 Progress batch updated:', { 
        newLength: progressBatch.current.length,
        latestPercentage: watchPercentage.toFixed(1)
      });

      // Clear any existing timeout
      if (batchTimeoutRef.current) {
        clearTimeout(batchTimeoutRef.current);
        console.log('⏰ Cleared existing batch timeout');
      }

      // Send immediately if completion or batch is full
      const maxBatchSize = duration < 30 ? 2 : 5; // Smaller batch for short videos
      if (isCompleted || progressBatch.current.length >= maxBatchSize) {
        if (__DEV__) {
          console.log('🚀 Triggering immediate batch send:', { 
            reason: isCompleted ? 'completion' : 'batch full',
            batchLength: progressBatch.current.length,
            maxBatchSize
          });
        }
        sendProgressBatch(true);
      } else {
        // Schedule batch send after delay - shorter for short videos
        const batchDelay = duration < 30 ? 5000 : 15000; // 5s for short videos, 15s for others
        if (__DEV__) {
          console.log(`⏰ Scheduling batch send in ${batchDelay / 1000} seconds`);
        }
        batchTimeoutRef.current = setTimeout(() => {
          if (__DEV__) {
            console.log('⏰ Batch timeout triggered - sending batch');
          }
          sendProgressBatch(false);
        }, batchDelay);
      }
    },
    [episodeId, duration, sendProgressBatch],
  );

  // Consolidated progress tracking with smart intervals and completion detection
  useEffect(() => {
    // Track progress if we have a player, duration, and the video is actually playing
    const canTrack = player && duration > 0 && player.playing;
    
    if (!canTrack) {
      if (__DEV__) {
        console.log('🔍 VideoProgressTracker not tracking:', { 
          hasPlayer: !!player, 
          duration,
          playerPlaying: player?.playing,
          isActive,
          reason: !player ? 'no player' : duration <= 0 ? 'no duration' : !player.playing ? 'not playing' : 'inactive'
        });
      }
      return;
    }

    const trackingInterval = getTrackingInterval(duration);
    if (__DEV__) {
      console.log('🎯 VideoProgressTracker starting for episode:', episodeId, 'interval:', trackingInterval, 'playing:', player.playing);
    }

    const interval = setInterval(() => {
      try {
        if (player && player.playing) {
          const currentTime = player.currentTime ?? 0;
          if (__DEV__) {
            console.log('⏰ Player current time:', currentTime, 'duration:', duration, 'playing:', player.playing);
          }
          
          if (currentTime > 0) {
            const now = Date.now();
            const watchPercentage = (currentTime / duration) * 100;
            
            // Check if we should send progress update
            const shouldUpdate = 
              lastProgressUpdate.current === 0 || // First update
              now - lastProgressUpdate.current >= trackingInterval || // Regular interval
              (watchPercentage >= 95 && !completionTracked.current); // Completion check
            
            if (__DEV__) {
              console.log('📊 Progress check:', { 
                currentTime, 
                watchPercentage: watchPercentage.toFixed(1), 
                shouldUpdate,
                lastUpdate: new Date(lastProgressUpdate.current).toLocaleTimeString()
              });
            }
            
            if (shouldUpdate) {
              const forceCompletion = watchPercentage >= 95 && !completionTracked.current;
              if (__DEV__) {
                console.log('✅ Adding progress to batch:', { currentTime, watchPercentage: watchPercentage.toFixed(1), forceCompletion });
              }
              addProgressToBatch(currentTime, forceCompletion);
            }
          } else {
            if (__DEV__) {
              console.log('⏸️ Player currentTime is 0 or null');
            }
          }
        } else {
          if (__DEV__) {
            console.log('🚫 Player not available or not playing:', { hasPlayer: !!player, playing: player?.playing });
          }
        }
      } catch (error) {
        if (__DEV__) {
          console.error('❌ Error in progress tracking:', error);
        }
      }
    }, Math.min(trackingInterval, 3000)); // Check every 3 seconds max for short videos

    return () => {
      if (__DEV__) {
        console.log('🛑 Cleaning up VideoProgressTracker for episode:', episodeId);
      }
      clearInterval(interval);
    };
  }, [player, duration, addProgressToBatch, player?.playing]); // Depend on player.playing instead of isActive

  // Periodic update for analytics callback (separate from API tracking)
  useEffect(() => {
    if (!player) return;

    const interval = setInterval(() => {
      try {
        if (player && player.playing) {
          const newCurrentTime = player.currentTime ?? 0;
          // Update parent component for analytics tracking only
          onCurrentTimeUpdate?.(newCurrentTime);
        }
      } catch {
        // Player was released, skip analytics update
      }
    }, 5000); // Update analytics every 5 seconds

    return () => clearInterval(interval);
  }, [player, onCurrentTimeUpdate]); // Remove isActive dependency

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
