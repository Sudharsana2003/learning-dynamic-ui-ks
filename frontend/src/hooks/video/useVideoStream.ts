/**
 * useVideoStream Hook
 * 
 * Manages video stream URL fetching, caching, and expiration handling.
 * Single responsibility: Provide valid stream data for video playback.
 * 
 * Features:
 * - Automatic fetching when needed
 * - Cache integration
 * - Expiration handling
 * - Error handling with retry
 * - Loading states
 * 
 * @example
 * const { streamData, isLoading, error, refetch } = useVideoStream({
 *   episodeId: 123,
 *   isActive: true,
 *   cachedStream: parentCache,
 *   getValidStreamData: fetchWithExpiry,
 *   onCache: (id, data) => cache.set(id, data)
 * });
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { getVideoStream } from '@/api/video';

export interface UseVideoStreamOptions {
  /** Episode ID to fetch stream for */
  episodeId: number;
  
  /** Only fetch when episode is active/visible */
  isActive: boolean;
  
  /** Pre-fetched stream data from parent cache */
  cachedStream?: StreamData | null;
  
  /** Optional expiration-aware fetcher from parent */
  getValidStreamData?: (id: number) => Promise<StreamData>;
  
  /** Callback to cache fetched data */
  onCache?: (episodeId: number, data: StreamData) => void;
  
  /** Has user unlocked this episode? */
  hasAccess?: boolean;
}

export interface StreamData {
  stream_url: string;
  thumbnail_url: string;
  video_duration_seconds: number;
  available_qualities: string[];
  expires_at?: string;
  provider?: 'cloudflare' | 'bunny' | string;
  url_type?: 'cloudflare_manifest' | 'bunny_playlist' | string;
  // ... other metadata
}

export interface UseVideoStreamReturn {
  /** Current stream data (null if not fetched) */
  streamData: StreamData | null;
  
  /** Is stream data being fetched? */
  isLoading: boolean;
  
  /** Error if fetch failed */
  error: Error | null;
  
  /** Manually trigger refetch */
  refetch: () => Promise<StreamData | null>;
  
  /** Is stream expired and needs refresh? */
  isExpired: boolean;
}

export const useVideoStream = ({
  episodeId,
  isActive,
  cachedStream,
  getValidStreamData,
  onCache,
  hasAccess = true
}: UseVideoStreamOptions): UseVideoStreamReturn => {
  const [streamData, setStreamData] = useState<StreamData | null>(cachedStream ?? null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  
  // Track if we've fetched for this episode already
  const fetchedEpisodesRef = useRef(new Set<number>());
  const abortControllerRef = useRef<AbortController | null>(null);

  /**
   * Check if stream data is expired
   */
  const checkExpiration = useCallback((data: StreamData | null): boolean => {
    if (!data?.expires_at) return false;
    
    const expiresAt = new Date(data.expires_at);
    const now = new Date();
    const bufferMs = 5 * 60 * 1000; // 5 minute buffer before expiry
    
    return expiresAt.getTime() - now.getTime() < bufferMs;
  }, []);

  const isExpired = checkExpiration(streamData);

  /**
   * Fetch stream data from API
   */
  const fetchStream = useCallback(async (): Promise<StreamData | null> => {
    // Don't fetch if no access
    if (!hasAccess) {
      console.log('⏸️ Stream fetch skipped - episode locked');
      return null;
    }

    // Cancel previous request if still pending
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();
    
    setIsLoading(true);
    setError(null);

    try {
      console.log(`📡 Fetching stream for episode ${episodeId}`);
      const startTime = Date.now();

      let data: StreamData;

      // Use parent's expiration-aware fetcher if available
      if (getValidStreamData) {
        data = await getValidStreamData(episodeId);
      } else {
        // Fallback to direct API call
        const response = await getVideoStream({ 
          episode_id: episodeId 
        });
        data = response.data.stream_data;
      }

      const fetchTime = Date.now() - startTime;
      console.log(`✅ Stream fetched in ${fetchTime}ms for episode ${episodeId}`);

      setStreamData(data);
      fetchedEpisodesRef.current.add(episodeId);
      
      // Cache the result
      onCache?.(episodeId, data);
      
      return data;
    } catch (err) {
      // Ignore abort errors
      if (err instanceof Error && err.name === 'AbortError') {
        console.log('Stream fetch aborted');
        return null;
      }

      const error = err instanceof Error ? err : new Error('Failed to fetch stream');
      setError(error);
      console.error('❌ Stream fetch failed:', error);
      return null;
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  }, [episodeId, getValidStreamData, onCache, hasAccess]);

  /**
   * Auto-fetch when conditions are met
   */
  useEffect(() => {
    // Don't fetch if not active
    if (!isActive) return;
    
    // Don't fetch if we already have valid data
    if (streamData?.stream_url && !checkExpiration(streamData)) {
      console.log(`⚡ Using cached stream for episode ${episodeId}`);
      return;
    }

    // Don't fetch twice for same episode
    if (fetchedEpisodesRef.current.has(episodeId)) {
      console.log(`⏭️ Already fetched stream for episode ${episodeId}`);
      return;
    }

    fetchStream();
  }, [isActive, episodeId, streamData, fetchStream, checkExpiration]);

  /**
   * Cleanup on unmount
   */
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  /**
   * Reset state when episode changes
   */
  useEffect(() => {
    // Use cached stream if available for new episode
    if (cachedStream && cachedStream !== streamData) {
      console.log(`🔄 Switching to cached stream for episode ${episodeId}`);
      setStreamData(cachedStream);
    }
  }, [episodeId, cachedStream]);

  return {
    streamData,
    isLoading,
    error,
    refetch: fetchStream,
    isExpired
  };
};
