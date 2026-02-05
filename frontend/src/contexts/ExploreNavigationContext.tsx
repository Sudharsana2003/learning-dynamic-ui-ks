import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

interface ExploreNavigationState {
  showId?: number;
  trailerId?: number;
}

interface ExploreNavigationContextType {
  navigationState: ExploreNavigationState;
  setExploreNavigation: (state: ExploreNavigationState) => void;
  clearExploreNavigation: () => void;
}

const ExploreNavigationContext = createContext<ExploreNavigationContextType | undefined>(undefined);

export const ExploreNavigationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [navigationState, setNavigationState] = useState<ExploreNavigationState>({});

  const setExploreNavigation = useCallback((state: ExploreNavigationState) => {
    setNavigationState(state);
  }, []);

  const clearExploreNavigation = useCallback(() => {
    setNavigationState({});
  }, []);

  return (
    <ExploreNavigationContext.Provider
      value={{ navigationState, setExploreNavigation, clearExploreNavigation }}
    >
      {children}
    </ExploreNavigationContext.Provider>
  );
};

export const useExploreNavigation = () => {
  const context = useContext(ExploreNavigationContext);
  if (!context) {
    throw new Error('useExploreNavigation must be used within ExploreNavigationProvider');
  }
  return context;
};
