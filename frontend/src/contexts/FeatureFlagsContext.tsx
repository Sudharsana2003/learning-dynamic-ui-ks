import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { FeatureFlagsResponse, DEFAULT_FEATURE_FLAGS } from '@/types/featureFlags';
import { featureFlagsApi } from '@/api/featureFlagsApi';

interface FeatureFlagsContextType {
  flags: FeatureFlagsResponse;
  isLoading: boolean;
  refreshFlags: () => Promise<void>;
}

const FeatureFlagsContext = createContext<FeatureFlagsContextType | null>(null);

export const useFeatureFlags = (): FeatureFlagsContextType => {
  const context = useContext(FeatureFlagsContext);
  if (!context) {
    throw new Error('useFeatureFlags must be used within FeatureFlagsProvider');
  }
  return context;
};

interface FeatureFlagsProviderProps {
  children: ReactNode;
  flagKeys?: string[];
}

export const FeatureFlagsProvider: React.FC<FeatureFlagsProviderProps> = ({
  children,
  flagKeys = [],
}) => {
  const [flags, setFlags] = useState<FeatureFlagsResponse>(DEFAULT_FEATURE_FLAGS);
  const [isLoading, setIsLoading] = useState(true);

  const refreshFlags = async () => {
    if (flagKeys.length === 0) {
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const fetchedFlags = await featureFlagsApi.getFeatureFlags(flagKeys);
      setFlags(fetchedFlags);
    } catch (error) {
      console.error('Failed to fetch feature flags, using defaults:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshFlags();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <FeatureFlagsContext.Provider value={{ flags, isLoading, refreshFlags }}>
      {children}
    </FeatureFlagsContext.Provider>
  );
};
