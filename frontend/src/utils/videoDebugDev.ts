/**
 * Development utility for debugging audio-only video issues
 * Add this to your dev tools console to track video player states
 */

declare global {
  interface Window {
    debugVideoPlayer?: {
      getLogs: () => any[];
      exportLogs: () => string;
      clearLogs: () => void;
      forceAnalyzeCurrentState: () => void;
    };
  }
}

// Development utility - only available in __DEV__ mode
if (__DEV__) {
  const VideoDebugLogger = require('./videoDebugUtils').VideoDebugLogger;

  window.debugVideoPlayer = {
    getLogs: () => VideoDebugLogger.getInstance().getRecentLogs(20),
    exportLogs: () => VideoDebugLogger.getInstance().exportLogs(),
    clearLogs: () => VideoDebugLogger.getInstance().clearLogs(),
    forceAnalyzeCurrentState: () => {
      console.log('🔍 Current Video Debug State:');
      const logs = VideoDebugLogger.getInstance().getRecentLogs(5);
      logs.forEach((log: any, index: number) => {
        console.log(`${index + 1}. ${log.action}:`, log.state);
      });
    },
  };

  console.log('🎬 Video Debug Utils loaded. Use window.debugVideoPlayer in console:');
  console.log('- window.debugVideoPlayer.getLogs() - Get recent logs');
  console.log('- window.debugVideoPlayer.exportLogs() - Export all logs');
  console.log('- window.debugVideoPlayer.clearLogs() - Clear all logs');
  console.log('- window.debugVideoPlayer.forceAnalyzeCurrentState() - Analyze current state');
}

export {};
