/**
 * Languages Context
 * 
 * Fetches available audio languages from backend once on app startup
 * and provides them globally to all video players.
 * No need to fetch per-episode since all videos support the same languages.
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
      
      console.log('[LanguagesContext] Fetched languages from backend:', fetchedLanguages);
      setLanguages(fetchedLanguages);
    } catch (err: any) {
      console.error('[LanguagesContext] Failed to fetch languages:', err);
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
        console.log('[LanguagesContext] fetchIfAuthenticated called - fetching languages...');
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
