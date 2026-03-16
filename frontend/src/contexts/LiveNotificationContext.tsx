import React, { createContext, useContext, useState, useCallback } from 'react';

/**
 * LiveNotificationContext
 *
 * Manages auto-play state for deep-link navigation into the video feed.
 */

interface LiveNotificationContextType {
  /** Episode ID that should auto-play (set when returning from deep link) */
  autoPlayEpisodeId: number | null;
  /** Request auto-play for an episode */
  requestAutoPlay: (episodeId: number) => void;
  /** Clear auto-play request after handling */
  consumeAutoPlay: () => void;
}

const LiveNotificationContext = createContext<LiveNotificationContextType | undefined>(undefined);

export const LiveNotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [autoPlayEpisodeId, setAutoPlayEpisodeId] = useState<number | null>(null);

  const requestAutoPlay = useCallback((episodeId: number) => {
    setAutoPlayEpisodeId(episodeId);
  }, []);

  const consumeAutoPlay = useCallback(() => {
    setAutoPlayEpisodeId(null);
  }, []);

  return (
    <LiveNotificationContext.Provider
      value={{
        autoPlayEpisodeId,
        requestAutoPlay,
        consumeAutoPlay,
      }}
    >
      {children}
    </LiveNotificationContext.Provider>
  );
};

/**
 * Access the live notification context.
 * Must be used within LiveNotificationProvider.
 */
export const useLiveNotification = () => {
  const context = useContext(LiveNotificationContext);
  if (context === undefined) {
    throw new Error('useLiveNotification must be used within a LiveNotificationProvider');
  }
  return context;
};
