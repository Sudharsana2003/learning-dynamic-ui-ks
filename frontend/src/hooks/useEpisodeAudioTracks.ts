/**
 * Episode Audio Tracks Hook
 * 
 * Dynamically fetches available audio tracks per episode from backend metadata API.
 * 
 * Features:
 * - Episode-specific audio track fetching
 * - Loading and error states
 * 
 * Note: Caching temporarily disabled for debugging
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { getEpisodeMetadata } from '../api/video';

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
 * @param shouldFetch - Whether to automatically fetch metadata (default: true)
 */
export function useEpisodeAudioTracks(episodeId: number | null, shouldFetch: boolean = true): UseEpisodeAudioTracksResult {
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
      console.log(`[AudioTracks] Already fetching episode ${episodeId}, skipping...`);
      return;
    }

    try {
      currentFetchRef.current = episodeId;
      setIsLoading(true);
      setError(null);

      console.log(`[AudioTracks] Fetching audio tracks for episode ${episodeId}...`);
      const response = await getEpisodeMetadata(episodeId);
      const metadata = response.data;

      if (!isMountedRef.current) return;

      const tracks = metadata.audio_tracks || [];
      const languages = metadata.available_languages || [];
      const defaultLang = metadata.default_language || (languages.length > 0 ? languages[0] : null);

      setAudioTracks(tracks);
      setAvailableLanguages(languages);
      setDefaultLanguage(defaultLang);
      setMetadata(metadata); // Store full metadata for resume position, etc.
      setIsLoading(false);

      console.log(`[AudioTracks] Fetched ${tracks.length} audio tracks for episode ${episodeId}`);
    } catch (err: any) {
      if (!isMountedRef.current) return;

      console.error(`[AudioTracks] Failed to fetch audio tracks for episode ${episodeId}:`, err);
      setError(err.message || 'Failed to load audio tracks');
      setAudioTracks([]);
      setAvailableLanguages([]);
      setDefaultLanguage(null);
      setIsLoading(false);
    } finally {
      currentFetchRef.current = null;
    }
  }, [episodeId]);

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
