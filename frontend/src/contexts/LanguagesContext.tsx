/**
 * Languages Context
 * 
 * Hybrid language management system:
 * 1. Global languages: Fetched once for app language selection (Settings, etc.)
 * 2. Episode-specific audio tracks: Dynamically fetched per episode for video playback
 * 
 * Architecture:
 * - Global languages used for: App language settings, general UI
 * - Episode audio tracks used for: Video player language selection (via useEpisodeAudioTracks hook)
 * 
 * For video playback, use useEpisodeAudioTracks hook instead of this context
 * to get episode-specific available audio tracks.
 */

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { getLanguages } from '../api/auth';
import { authManager } from '../utils/AuthManager';
import { TokenManagerEvent } from '../types/tokenManager';

export type Language = {
  code: string;
  name: string;
  native_name: string;
  image?: string;
};

type LanguagesContextType = {
  /** Global languages for app language selection (Settings, etc.) */
  languages: Language[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  fetchIfAuthenticated: () => Promise<void>;
};

const LanguagesContext = createContext<LanguagesContextType | undefined>(undefined);

export const LanguagesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [languages, setLanguages] = useState<Language[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const fetchLanguages = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getLanguages();
      const fetchedLanguages = response.data || [];
      
      console.log('[LanguagesContext] Fetched global languages from backend:', fetchedLanguages);
      setLanguages(fetchedLanguages);
    } catch (err: any) {
      console.error('[LanguagesContext] Failed to fetch global languages:', err);
      setError(err.message || 'Failed to load languages');
      
      // Fallback to empty array - let app handle gracefully
      setLanguages([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Initialize with not loading if no initial auth check needed
  useEffect(() => {
    // Don't fetch immediately on mount - wait for AuthSync to trigger fetchIfAuthenticated
    setIsLoading(false);
    console.log('[LanguagesContext] Context initialized, waiting for authentication trigger...');
  }, []);

  // Public method to fetch languages if user is authenticated
  const fetchIfAuthenticated = async () => {
    try {
      const token = await authManager.getValidToken();
      if (token && languages.length === 0) {
        console.log('[LanguagesContext] fetchIfAuthenticated called - fetching global languages...');
        await fetchLanguages();
      }
    } catch (error) {
      console.error('[LanguagesContext] Error in fetchIfAuthenticated:', error);
    }
  };

  return (
    <LanguagesContext.Provider value={{ languages, isLoading, error, refetch: fetchLanguages, fetchIfAuthenticated }}>
      {children}
    </LanguagesContext.Provider>
  );
};

export const useLanguages = () => {
  const context = useContext(LanguagesContext);
  if (context === undefined) {
    throw new Error('useLanguages must be used within a LanguagesProvider');
  }
  return context;
};
