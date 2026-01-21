/**
 * useAudioTrackSelection Hook - EVENT-DRIVEN VERSION
 *
 * Uses expo-video's availableAudioTracksChange event instead of polling.
 * This is significantly more efficient and eliminates the need for checking every 100ms.
 *
 * Features:
 * - Event-driven audio track detection
 * - Automatic language matching with multiple strategies
 * - Fallback timeout protection (2 seconds)
 * - Analytics integration
 *
 * @example
 * const { isReady, selectedTrack } = useAudioTrackSelection({
 *   player,
 *   selectedLanguage: 'ta',
 *   onReady: () => console.log('Audio ready!'),
 *   onNoMatch: () => Alert.alert('Audio not available')
 * });
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useEventListener } from 'expo';
import type { VideoPlayer, AudioTrack } from 'expo-video';
import AnalyticsService from '@/services/AnalyticsService';

export interface UseAudioTrackSelectionOptions {
  /** expo-video player instance */
  player: VideoPlayer | null;

  /** User's selected language code (e.g., 'ta', 'ml', 'en') */
  selectedLanguage: string;

  /** Is this episode currently active/visible? */
  isActive?: boolean;

  /** Episode ID for analytics */
  episodeId?: number;

  /** Timeout in ms before giving up (default: 2000ms) */
  timeout?: number;

  /** Callback when audio track is ready */
  onReady?: (track: AudioTrack) => void;

  /** Callback when no matching track found */
  onNoMatch?: (availableTracks: AudioTrack[]) => void;

  /** Callback on selection error */
  onError?: (error: Error) => void;
}

export interface UseAudioTrackSelectionReturn {
  /** Are audio tracks detected and correct track selected? */
  isReady: boolean;

  /** Currently selected audio track */
  selectedTrack: AudioTrack | null;
}

export const useAudioTrackSelection = ({
  player,
  selectedLanguage,
  isActive = true,
  episodeId,
  timeout = 2000,
  onReady,
  onNoMatch,
  onError,
}: UseAudioTrackSelectionOptions): UseAudioTrackSelectionReturn => {
  const [isReady, setIsReady] = useState(false);
  const [selectedTrack, setSelectedTrack] = useState<AudioTrack | null>(null);
  const hasProcessedRef = useRef(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastPlayerRef = useRef<VideoPlayer | null>(null);
  const lastLanguageRef = useRef<string>('');

  /**
   * Find matching audio track using multiple strategies
   */
  const findMatchingTrack = useCallback(
    (tracks: AudioTrack[], language: string): AudioTrack | null => {
      const normalizedLang = language.toLowerCase();

      console.log(
        `🔍 Searching for audio track: "${normalizedLang}" among ${tracks.length} tracks`
      );

      // Strategy 1: Label starts with language code (most reliable)
      const trackByLabelPrefix = tracks.find((track) => {
        const trackLabel = track.label?.toLowerCase() || '';
        return trackLabel.startsWith(normalizedLang + ' ');
      });

      if (trackByLabelPrefix) {
        console.log(`✅ Found track by label prefix: "${trackByLabelPrefix.label}"`);
        return trackByLabelPrefix;
      }

      // Strategy 2: Track ID contains language code (Android)
      const trackById = tracks.find((track) => {
        const trackId = track.id?.toLowerCase() || '';
        return trackId.includes(normalizedLang);
      });

      if (trackById) {
        console.log(`✅ Found track by ID: "${trackById.id}"`);
        return trackById;
      }

      // Strategy 3: Language field matches
      const trackByLanguage = tracks.find((track) => {
        const trackLanguage = track.language?.toLowerCase() || '';
        return trackLanguage === normalizedLang || trackLanguage.startsWith(normalizedLang + '-');
      });

      if (trackByLanguage) {
        console.log(`✅ Found track by language field: "${trackByLanguage.language}"`);
        return trackByLanguage;
      }

      // Strategy 4: Label contains language code (fallback)
      const trackByLabelContains = tracks.find((track) => {
        const trackLabel = track.label?.toLowerCase() || '';
        return trackLabel.includes(normalizedLang);
      });

      if (trackByLabelContains) {
        console.log(`✅ Found track by label contains: "${trackByLabelContains.label}"`);
        return trackByLabelContains;
      }

      console.warn(`⚠️ No matching track found for language: "${language}"`);
      console.log(
        'Available tracks:',
        tracks.map((t) => ({
          id: t.id,
          label: t.label,
          language: t.language,
        }))
      );

      return null;
    },
    []
  );

  /**
   * Attempt to select the correct audio track
   */
  const selectAudioTrack = useCallback(
    (tracks: AudioTrack[]): boolean => {
      if (!player || tracks.length === 0) {
        return false;
      }

      try {
        const targetTrack = findMatchingTrack(tracks, selectedLanguage);

        if (targetTrack) {
          // Set the audio track
          player.audioTrack = targetTrack;
          setSelectedTrack(targetTrack);
          setIsReady(true);

          console.log(`✅ Audio track selected: "${targetTrack.label || targetTrack.language}"`);

          // Track analytics
          if (episodeId) {
            AnalyticsService.logAudioTrackChange(
              episodeId.toString(),
              'default',
              selectedLanguage,
              player.currentTime || 0
            );
          }

          // Notify callback
          onReady?.(targetTrack);

          return true;
        } else {
          // No matching track found
          onNoMatch?.(tracks);

          // Still mark as ready to prevent infinite waiting
          setIsReady(true);

          return false;
        }
      } catch (error) {
        const err = error instanceof Error ? error : new Error('Failed to set audio track');
        console.error('❌ Error setting audio track:', err);
        onError?.(err);
        setIsReady(true);
        return false;
      }
    },
    [player, selectedLanguage, findMatchingTrack, episodeId, onReady, onNoMatch, onError]
  );

  /**
   * Listen to availableAudioTracksChange event
   */
  useEffect(() => {
    if (!player) return;

    const handleTracksChange = ({ availableAudioTracks }: any) => {
      // Only process once per player/language combination
      if (hasProcessedRef.current || !selectedLanguage) {
        return;
      }

      if (availableAudioTracks && availableAudioTracks.length > 0) {
        console.log(`🎵 Audio tracks available: ${availableAudioTracks.length} tracks`);

        // Clear timeout since we got tracks
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }

        // Mark as processed
        hasProcessedRef.current = true;

        // Select the appropriate track
        selectAudioTrack(availableAudioTracks);
      }
    };

    const subscription = player.addListener('availableAudioTracksChange', handleTracksChange);

    return () => {
      subscription.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, selectedLanguage]);

  /**
   * Initialize and setup fallback timeout
   */
  useEffect(() => {
    // Skip audio selection for inactive episodes (preloaded but not visible)
    if (!isActive) {
      console.log(`⏭️ Skipping audio selection - episode not active`);
      return;
    }

    if (!player || !selectedLanguage) return;

    // Check if player or language has actually changed
    const playerChanged = lastPlayerRef.current !== player;
    const languageChanged = lastLanguageRef.current !== selectedLanguage;

    if (playerChanged || languageChanged) {
      // Cancel any existing timeout from previous player/language
      if (timeoutRef.current) {
        console.log(`⏱️ Cancelling previous timeout: ${timeoutRef.current}`);
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      // Reset for new player/language
      lastPlayerRef.current = player;
      lastLanguageRef.current = selectedLanguage;
      hasProcessedRef.current = false;
      setIsReady(false);
      setSelectedTrack(null);
    }

    // Only run once per player/language combination
    if (hasProcessedRef.current) return;

    console.log(`🎯 Starting audio track selection for language: ${selectedLanguage}`);

    // Check immediately if tracks are already available
    if (player.availableAudioTracks && player.availableAudioTracks.length > 0) {
      console.log(
        `⚡ Audio tracks already available: ${player.availableAudioTracks.length} tracks`
      );
      hasProcessedRef.current = true;
      selectAudioTrack(player.availableAudioTracks);
      return;
    }

    // Fallback timeout - if event doesn't fire within timeout period
    const currentTimeoutId = setTimeout(() => {
      console.log(
        `⏱️ Timeout callback executing - hasProcessed: ${hasProcessedRef.current}, currentId: ${currentTimeoutId}, storedId: ${timeoutRef.current}`
      );

      // Only warn if we still haven't processed AND this timeout wasn't cleared
      if (!hasProcessedRef.current && timeoutRef.current === currentTimeoutId) {
        console.warn(`⏰ Audio track selection timed out after ${timeout}ms`);

        // Check one last time
        const tracks = player.availableAudioTracks || [];
        if (tracks.length > 0) {
          selectAudioTrack(tracks);
        } else {
          // No tracks available, mark as ready anyway
          setIsReady(true);
          onError?.(new Error('Audio track selection timeout'));
        }

        hasProcessedRef.current = true;
        timeoutRef.current = null;
      } else {
        console.log(`⏱️ Timeout callback skipped - already processed or cleared`);
      }
    }, timeout);

    timeoutRef.current = currentTimeoutId;
    console.log(`⏱️ Scheduled timeout with ID: ${currentTimeoutId}`);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, selectedLanguage, timeout]);

  return {
    isReady,
    selectedTrack,
  };
};
