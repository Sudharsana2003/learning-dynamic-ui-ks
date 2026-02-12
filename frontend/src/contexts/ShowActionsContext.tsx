import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

interface ShowActionsContextType {
  // Reserved shows
  reservedShowIds: Set<number>;
  addReservedShow: (showId: number) => void;
  removeReservedShow: (showId: number) => void;
  isShowReserved: (showId: number) => boolean;
  setReservedShows: (showIds: number[]) => void;

  // Bookmarked shows
  bookmarkedShowIds: Set<number>;
  addBookmarkedShow: (showId: number) => void;
  removeBookmarkedShow: (showId: number) => void;
  isShowBookmarked: (showId: number) => boolean;
  setBookmarkedShows: (showIds: number[]) => void;
}

const ShowActionsContext = createContext<ShowActionsContextType | undefined>(undefined);

export const ShowActionsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [reservedShowIds, setReservedShowIds] = useState<Set<number>>(new Set());
  const [bookmarkedShowIds, setBookmarkedShowIds] = useState<Set<number>>(new Set());

  // Reserved show actions
  const addReservedShow = useCallback((showId: number) => {
    setReservedShowIds((prev) => new Set(prev).add(showId));
  }, []);

  const removeReservedShow = useCallback((showId: number) => {
    setReservedShowIds((prev) => {
      const next = new Set(prev);
      next.delete(showId);
      return next;
    });
  }, []);

  const isShowReserved = useCallback(
    (showId: number) => reservedShowIds.has(showId),
    [reservedShowIds]
  );

  const setReservedShows = useCallback((showIds: number[]) => {
    setReservedShowIds(new Set(showIds));
  }, []);

  // Bookmarked show actions
  const addBookmarkedShow = useCallback((showId: number) => {
    setBookmarkedShowIds((prev) => new Set(prev).add(showId));
  }, []);

  const removeBookmarkedShow = useCallback((showId: number) => {
    setBookmarkedShowIds((prev) => {
      const next = new Set(prev);
      next.delete(showId);
      return next;
    });
  }, []);

  const isShowBookmarked = useCallback(
    (showId: number) => bookmarkedShowIds.has(showId),
    [bookmarkedShowIds]
  );

  const setBookmarkedShows = useCallback((showIds: number[]) => {
    setBookmarkedShowIds(new Set(showIds));
  }, []);

  const value: ShowActionsContextType = {
    reservedShowIds,
    addReservedShow,
    removeReservedShow,
    isShowReserved,
    setReservedShows,
    bookmarkedShowIds,
    addBookmarkedShow,
    removeBookmarkedShow,
    isShowBookmarked,
    setBookmarkedShows,
  };

  return <ShowActionsContext.Provider value={value}>{children}</ShowActionsContext.Provider>;
};

export const useShowActions = () => {
  const context = useContext(ShowActionsContext);
  if (context === undefined) {
    throw new Error('useShowActions must be used within a ShowActionsProvider');
  }
  return context;
};
