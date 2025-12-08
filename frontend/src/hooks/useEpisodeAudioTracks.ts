/**
 * Episode Audio Tracks Hook
 * 
 * Fetches and manages available audio tracks for episodes.
 * 
 * Features:
 * - Episode-specific audio track fetching with intelligent caching
 * - Integrates with shared video cache to prevent redundant API calls
 * - Provides loading and error states for UI feedback
 * - Returns complete metadata including resume position and watch percentage
 */

import { useState, useEffect, useCallback, useRef } from 'react';

export type AudioTrack = {
  language_code: string;
  language_name: string;
  track_label: string;
  is_default: boolean;
  is_ready: boolean;
  processing_status: string;
};

type UseEpisodeAudioTracksResult = {
  audioTracks: AudioTrack[];
  availableLanguages: string[];
  defaultLanguage: string | null;
  metadata: any | null; // Full metadata including resume_position, watch_percentage, etc.
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
};

/**
 * Hook to fetch and manage episode-specific audio tracks
 * @param episodeId - The episode ID to fetch metadata for
 * @param shouldFetch - Whether to automatically fetch metadata (default: true)
 * @param getMetadata - Cache-aware metadata fetcher from useVideoCache
 * @param getCachedMetadata - Direct cache access from useVideoCache
 */
export function useEpisodeAudioTracks(
  episodeId: number | null,
  shouldFetch: boolean = true,
  getMetadata?: (episodeId: number) => Promise<any>,
  getCachedMetadata?: (episodeId: number) => any | null
): UseEpisodeAudioTracksResult {
  const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]);
  const [availableLanguages, setAvailableLanguages] = useState<string[]>([]);
  const [defaultLanguage, setDefaultLanguage] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Track if component is mounted to prevent state updates after unmount
  const isMountedRef = useRef(true);
  const currentFetchRef = useRef<number | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchAudioTracks = useCallback(async () => {
    if (!episodeId) {
      setAudioTracks([]);
      setAvailableLanguages([]);
      setDefaultLanguage(null);
      setMetadata(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    // Prevent duplicate fetches for the same episode
    if (currentFetchRef.current === episodeId) {
      return;
    }

    try {
      currentFetchRef.current = episodeId;
      
      if (getCachedMetadata) {
        const cachedMetadata = getCachedMetadata(episodeId);
        if (cachedMetadata) {
          if (!isMountedRef.current) return;
          
          const tracks = cachedMetadata.audio_tracks || [];
          const languages = cachedMetadata.available_languages || [];
          const defaultLang = cachedMetadata.default_language || (languages.length > 0 ? languages[0] : null);

          setAudioTracks(tracks);
          setAvailableLanguages(languages);
          setDefaultLanguage(defaultLang);
          setMetadata(cachedMetadata);
          setIsLoading(false);
          setError(null);
          return;
        }
      }
      
      setIsLoading(true);
      setError(null);

      let metadata;
      if (getMetadata) {
        metadata = await getMetadata(episodeId);
      } else {
        // Fallback: Fetch directly from playback API when cache not available
        const { getVideoPlayback } = await import('../api/video');
        const response = await getVideoPlayback(episodeId);
        metadata = response.data;
      }

      if (!isMountedRef.current) return;

      const tracks = metadata.audio_tracks || [];
      const languages = metadata.available_languages || [];
      const defaultLang = metadata.default_language || (languages.length > 0 ? languages[0] : null);

      setAudioTracks(tracks);
      setAvailableLanguages(languages);
      setDefaultLanguage(defaultLang);
      setMetadata(metadata); // Store full metadata for resume position, etc.
      setIsLoading(false);

    } catch (err: any) {
      if (!isMountedRef.current) return;

      setError(err.message || 'Failed to load audio tracks');
      setAudioTracks([]);
      setAvailableLanguages([]);
      setDefaultLanguage(null);
      setIsLoading(false);
    } finally {
      currentFetchRef.current = null;
    }
  }, [episodeId, getMetadata, getCachedMetadata]);

  // Auto-fetch on episodeId change (only if shouldFetch is enabled)
  useEffect(() => {
    if (shouldFetch) {
      fetchAudioTracks();
    }
  }, [fetchAudioTracks, shouldFetch]);

  return {
    audioTracks,
    availableLanguages,
    defaultLanguage,
    metadata,
    isLoading,
    error,
    refetch: fetchAudioTracks,
  };
}
