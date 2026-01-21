/**
 * Resume Position Hook
 *
 * Manages resume position state and automatic video position restoration.
 * Handles progress updates and cross-device synchronization.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { continueWatchingAPI, WatchProgressUpdate } from '../api/continueWatching';

interface UseResumePositionResult {
  resumePosition: number;
  watchPercentage: number;
  isLoading: boolean;
  updateProgress: (position: number, duration?: number) => Promise<void>;
  setInitialPosition: (position: number, percentage: number) => void;
  canResume: boolean;
}

export const useResumePosition = (
  episodeId: number,
  deviceType = 'mobile'
): UseResumePositionResult => {
  const [resumePosition, setResumePosition] = useState(0);
  const [watchPercentage, setWatchPercentage] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [canResume, setCanResume] = useState(false);

  // Debounce progress updates to avoid too many API calls
  const updateTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastUpdateRef = useRef<number>(0);

  const setInitialPosition = useCallback((position: number, percentage: number) => {
    setResumePosition(position);
    setWatchPercentage(percentage);
    setCanResume(percentage > 5 && percentage < 95);
  }, []);

  const updateProgress = useCallback(
    async (position: number, duration?: number): Promise<void> => {
      // Clear any pending update
      if (updateTimeoutRef.current) {
        clearTimeout(updateTimeoutRef.current);
      }

      // Calculate percentage if duration is available
      const percentage = duration ? (position / duration) * 100 : watchPercentage;

      // Update local state immediately for responsive UI
      setResumePosition(position);
      setWatchPercentage(percentage);
      setCanResume(percentage > 5 && percentage < 95);

      // Debounce API calls - only send if position changed significantly
      const positionDiff = Math.abs(position - lastUpdateRef.current);
      const shouldUpdate = positionDiff >= 10; // Update every 10 seconds of progress

      if (!shouldUpdate) return;

      updateTimeoutRef.current = setTimeout(async () => {
        try {
          setIsLoading(true);

          const updateData: WatchProgressUpdate = {
            episode_id: episodeId,
            position_seconds: Math.round(position),
            duration_seconds: duration ? Math.round(duration) : undefined,
            device_type: deviceType,
          };

          await continueWatchingAPI.updateWatchProgress(updateData);
          lastUpdateRef.current = position;
        } catch (error) {
          console.error('Failed to update watch progress:', error);
          // Could show a toast notification here
        } finally {
          setIsLoading(false);
        }
      }, 2000); // Wait 2 seconds before sending update
    },
    [episodeId, deviceType, watchPercentage]
  );

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (updateTimeoutRef.current) {
        clearTimeout(updateTimeoutRef.current);
      }
    };
  }, []);

  return {
    resumePosition,
    watchPercentage,
    isLoading,
    updateProgress,
    setInitialPosition,
    canResume,
  };
};
