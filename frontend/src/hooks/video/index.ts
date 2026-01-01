/**
 * Video Hooks - Barrel Export
 *
 * Clean, composable hooks for video playback management.
 * Each hook has a single responsibility and can be tested independently.
 *
 * @example
 * import { useVideoStream, useAudioTrackSelection, useVideoPlayback } from '@/hooks/video';
 */

export { useVideoStream } from './useVideoStream';
export type { UseVideoStreamOptions, StreamData, UseVideoStreamReturn } from './useVideoStream';

export { useAudioTrackSelection } from './useAudioTrackSelection';
export type {
  UseAudioTrackSelectionOptions,
  UseAudioTrackSelectionReturn,
} from './useAudioTrackSelection';

export { useVideoPlayback } from './useVideoPlayback';
export type { PlaybackConditions, UseVideoPlaybackReturn } from './useVideoPlayback';
