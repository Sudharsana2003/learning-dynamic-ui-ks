import { useEffect, useRef, useCallback, useState } from "react";
import { InteractionManager } from "react-native";

type QueuedCommand = () => void;

interface SafeVideoControls {
  safePlay: () => void;
  safePause: () => void;
  safeReplay: () => void;
  safeSeek: (timeInSeconds: number) => void;
  isReady: boolean;
}

/**
 * Custom hook for safe execution of expo-video player commands.
 *
 * Prevents "Cannot use shared object that was already released" errors by:
 * - Wrapping all commands in InteractionManager.runAfterInteractions
 * - Using requestAnimationFrame for additional safety
 * - Tracking player readiness and queueing commands until ready
 * - Gracefully handling released/stale player references
 * - Enhanced error handling for player.replace() scenarios
 *
 * @param player - The video player object from useVideoPlayer hook
 * @returns Object with safe control functions (safePlay, safePause, safeReplay, safeSeek)
 */
export const useSafeExpoVideoControls = (player: any): SafeVideoControls => {
  const [isReady, setIsReady] = useState(false);
  const commandQueueRef = useRef<QueuedCommand[]>([]);
  const playerRef = useRef(player);
  const readinessCheckedRef = useRef(false);

  // Keep player ref up to date
  useEffect(() => {
    playerRef.current = player;
    // Reset readiness when player changes
    readinessCheckedRef.current = false;
    setIsReady(false);
  }, [player]);

  /**
   * Core utility function that wraps player commands in multiple safety layers:
   * 1. InteractionManager.runAfterInteractions - waits for animations/interactions
   * 2. requestAnimationFrame - ensures execution on next frame
   * 3. Try-catch - gracefully handles released player errors
   */
  const runSafely = useCallback((command: () => void) => {
    InteractionManager.runAfterInteractions(() => {
      requestAnimationFrame(() => {
        try {
          // Verify player still exists and hasn't been released
          const currentPlayer = playerRef.current;
          if (currentPlayer && typeof currentPlayer.play === "function") {
            // Additional check to ensure player is not in a released state
            try {
              // Try to access a property - if player is released, this will throw
              const _ = currentPlayer.playing;
              command();
            } catch (accessError) {
              // Player is in released/invalid state, skip command
              console.log("Player in invalid state, skipping command");
            }
          }
        } catch (error: any) {
          // Silently handle "shared object already released" errors
          // This can happen during quality changes, episode switches, or unmounting
          if (
            error?.message?.includes("released") ||
            error?.message?.includes("cast")
          ) {
            console.log(
              "Player command skipped (player released or unavailable)"
            );
          } else {
            console.log("Player command failed:", error?.message || error);
          }
        }
      });
    });
  }, []);

  /**
   * Monitor player readiness status
   * When player becomes ready, process any queued commands
   */
  useEffect(() => {
    if (!player) {
      setIsReady(false);
      return;
    }

    let cancelled = false;
    let checkInterval: NodeJS.Timeout;

    const checkReadiness = () => {
      if (cancelled) return;

      try {
        // Check if player has essential properties available
        // A ready player should have duration available (or at least not throw)
        if (player && typeof player.play === "function") {
          // Try to safely access a player property to verify it's not released
          const _ = player.playing; // Just accessing, not using

          // Only set ready once
          if (!readinessCheckedRef.current) {
            readinessCheckedRef.current = true;
            setIsReady(true);

            // Process any queued commands
            if (commandQueueRef.current.length > 0) {
              const commands = [...commandQueueRef.current];
              commandQueueRef.current = [];
              commands.forEach((cmd) => runSafely(cmd));
            }
          }
        }
      } catch (error) {
        // Player might be in transition or released
        if (readinessCheckedRef.current) {
          readinessCheckedRef.current = false;
          setIsReady(false);
        }
      }
    };

    // Check readiness immediately
    checkReadiness();

    // Poll for readiness (fallback in case immediate check doesn't work)
    checkInterval = setInterval(checkReadiness, 500);

    return () => {
      cancelled = true;
      clearInterval(checkInterval);
    };
  }, [player, runSafely]);

  /**
   * Queues a command if player is not ready, or executes immediately if ready
   */
  const enqueueOrExecute = useCallback(
    (command: () => void) => {
      if (!readinessCheckedRef.current) {
        commandQueueRef.current.push(command);
      } else {
        runSafely(command);
      }
    },
    [runSafely]
  );

  /**
   * Safe wrapper for player.play() with source validation
   */
  const safePlay = useCallback(() => {
    enqueueOrExecute(() => {
      const currentPlayer = playerRef.current;
      if (
        currentPlayer &&
        typeof currentPlayer.play === "function" &&
        !currentPlayer.playing
      ) {
        // Additional check: try to verify player has valid content
        try {
          // Attempt to access player properties to ensure it's in valid state
          const duration = currentPlayer.duration;
          currentPlayer.play();
        } catch (error) {
          console.log(
            "⚠️ Skipped play command - player not ready or no source"
          );
        }
      }
    });
  }, [enqueueOrExecute]);

  /**
   * Safe wrapper for player.pause()
   */
  const safePause = useCallback(() => {
    enqueueOrExecute(() => {
      const currentPlayer = playerRef.current;
      if (
        currentPlayer &&
        typeof currentPlayer.pause === "function" &&
        currentPlayer.playing
      ) {
        currentPlayer.pause();
      }
    });
  }, [enqueueOrExecute]);

  /**
   * Safe wrapper for player.replay()
   */
  const safeReplay = useCallback(() => {
    enqueueOrExecute(() => {
      const currentPlayer = playerRef.current;
      if (!currentPlayer) return;

      const attemptFallback = () => {
        try {
          if (
            currentPlayer &&
            typeof currentPlayer.play === "function" &&
            !currentPlayer.playing
          ) {
            // Force seek + play as a reliable restart
            try {
              currentPlayer.currentTime = 0;
            } catch {}
            currentPlayer.play();
          }
        } catch (e) {
          console.log("Replay fallback failed", e);
        }
      };

      try {
        if (currentPlayer.replay) {
          currentPlayer.replay();
          // Verify replay actually started; if not, fallback
          setTimeout(() => {
            try {
              if (!currentPlayer.playing) {
                attemptFallback();
              }
            } catch {
              attemptFallback();
            }
          }, 120);
        } else {
          attemptFallback();
        }
      } catch (e) {
        // Last resort
        attemptFallback();
      }
    });
  }, [enqueueOrExecute]);

  /**
   * Safe wrapper for player.currentTime = value
   * @param timeInSeconds - Target playback position in seconds
   */
  const safeSeek = useCallback(
    (timeInSeconds: number) => {
      enqueueOrExecute(() => {
        const currentPlayer = playerRef.current;
        if (
          currentPlayer &&
          typeof currentPlayer.currentTime !== "undefined" &&
          currentPlayer.duration &&
          currentPlayer.duration > 0 &&
          timeInSeconds >= 0 &&
          timeInSeconds <= currentPlayer.duration
        ) {
          currentPlayer.currentTime = timeInSeconds;
        }
      });
    },
    [enqueueOrExecute]
  );

  return {
    safePlay,
    safePause,
    safeReplay,
    safeSeek,
    isReady,
  };
};
