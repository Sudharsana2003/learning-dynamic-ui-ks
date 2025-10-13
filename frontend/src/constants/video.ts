/**
 * Video Player and Progress Tracking Constants
 * 
 * Centralized configuration for video playback behavior,
 * progress tracking, and resume functionality.
 */

/**
 * Progress tracking and resume thresholds
 */
export const VIDEO_PROGRESS = {
  /** Minimum watch percentage to show in Continue Watching (5%) */
  MIN_RESUME_PERCENTAGE: 5,
  
  /** Maximum watch percentage to show in Continue Watching (95%) */
  MAX_RESUME_PERCENTAGE: 95,
  
  /** Percentage threshold to mark episode as completed (95%) */
  COMPLETION_THRESHOLD: 95,
  
  /** Percentage threshold for resume state completion (95%) */
  RESUME_COMPLETION_THRESHOLD: 95,
  
  /** Debounce time for watch progress API updates (milliseconds) */
  UPDATE_DEBOUNCE: 2000,
  
  /** Minimum position difference to trigger progress update (seconds) */
  MIN_POSITION_CHANGE: 10,
};

/**
 * Video tracking intervals based on video duration
 */
export const TRACKING_INTERVALS = {
  /** Very short videos (<30s) - track every 3 seconds */
  VERY_SHORT_VIDEO: 3000,
  
  /** Short videos (<2min) - track every 8 seconds */
  SHORT_VIDEO: 8000,
  
  /** Medium videos (<5min) - track every 15 seconds */
  MEDIUM_VIDEO: 15000,
  
  /** Long videos (>5min) - track every 30 seconds */
  LONG_VIDEO: 30000,
  
  /** Maximum interval with backoff (2 min for short, 5 min for long) */
  MAX_INTERVAL_SHORT: 120000,
  MAX_INTERVAL_LONG: 300000,
  
  /** Analytics callback update frequency */
  ANALYTICS_UPDATE: 5000,
};

/**
 * Video duration thresholds for categorization
 */
export const VIDEO_DURATION = {
  /** Threshold for very short videos (seconds) */
  VERY_SHORT: 30,
  
  /** Threshold for short videos (seconds) */
  SHORT: 120,
  
  /** Threshold for medium videos (seconds) */
  MEDIUM: 300,
};

/**
 * Batch processing configuration
 */
export const BATCH_CONFIG = {
  /** Minimum batch size for short videos */
  MIN_BATCH_SIZE_SHORT: 1,
  
  /** Minimum batch size for regular videos */
  MIN_BATCH_SIZE_REGULAR: 3,
  
  /** Maximum batch size for short videos */
  MAX_BATCH_SIZE_SHORT: 2,
  
  /** Maximum batch size for regular videos */
  MAX_BATCH_SIZE_REGULAR: 5,
  
  /** Batch send delay for short videos (milliseconds) */
  BATCH_DELAY_SHORT: 5000,
  
  /** Batch send delay for regular videos (milliseconds) */
  BATCH_DELAY_REGULAR: 15000,
};

/**
 * Default video quality settings
 */
export const DEFAULT_QUALITY = 'auto';

/**
 * Quality to bandwidth mapping (kbps)
 */
export const QUALITY_BANDWIDTH_MAP: Record<string, number> = {
  '240p': 300,
  '360p': 700,
  '480p': 1500,
  '720p': 3000,
  '1080p': 6000,
  '1440p': 10000,
  '2160p': 20000,
  'auto': 0, // Auto quality
};
