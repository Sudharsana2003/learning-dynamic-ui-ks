/**
 * Debugging utilities for video player audio-only issues
 * These help track when and why video might play audio without video
 */

export interface VideoPlayerState {
  episodeId: number;
  isActive: boolean;
  isPlaying: boolean;
  hasSource: boolean;
  source: string | null;
  loadingStream: boolean;
  userPaused: boolean;
  isLocked: boolean;
  playerExists: boolean;
  playerPlaying: boolean;
}

export class VideoDebugLogger {
  private static instance: VideoDebugLogger;
  private logs: Array<{ timestamp: Date; state: VideoPlayerState; action: string }> = [];

  static getInstance(): VideoDebugLogger {
    if (!VideoDebugLogger.instance) {
      VideoDebugLogger.instance = new VideoDebugLogger();
    }
    return VideoDebugLogger.instance;
  }

  logPlayerState(action: string, state: VideoPlayerState) {
    const logEntry = {
      timestamp: new Date(),
      state: { ...state },
      action
    };
    
    this.logs.push(logEntry);
    
    // Keep only last 50 logs to prevent memory issues
    if (this.logs.length > 50) {
      this.logs = this.logs.slice(-50);
    }

    // Log audio-only conditions
    if (state.playerExists && state.playerPlaying && (!state.hasSource || state.loadingStream)) {
      console.warn("🚨 AUDIO-ONLY DETECTED:", {
        action,
        episodeId: state.episodeId,
        hasSource: state.hasSource,
        source: state.source,
        loadingStream: state.loadingStream,
        isActive: state.isActive
      });
    }

    // Debug log
    console.log(`🎬 ${action}:`, {
      episodeId: state.episodeId,
      isActive: state.isActive,
      playerPlaying: state.playerPlaying,
      hasSource: state.hasSource,
      loadingStream: state.loadingStream
    });
  }

  getRecentLogs(count: number = 10) {
    return this.logs.slice(-count);
  }

  exportLogs() {
    return JSON.stringify(this.logs, null, 2);
  }

  clearLogs() {
    this.logs = [];
  }
}

/**
 * Hook to track video player state changes for debugging
 */
export const useVideoPlayerDebug = (
  episodeId: number,
  player: any,
  isActive: boolean,
  isPlaying: boolean,
  loadingStream: boolean,
  userPaused: boolean,
  isLocked: boolean,
  streamData: any
) => {
  const logger = VideoDebugLogger.getInstance();

  const logState = (action: string) => {
    const state: VideoPlayerState = {
      episodeId,
      isActive,
      isPlaying,
      hasSource: !!(streamData?.stream_url), // Check stream data instead of player.source
      source: streamData?.stream_url || null,
      loadingStream,
      userPaused,
      isLocked,
      playerExists: !!player,
      playerPlaying: player?.playing ?? false
    };

    logger.logPlayerState(action, state);
  };

  return { logState };
};