/**
 * Purpose: Cache TTLs and foreground refresh policies.
 * Adjust these values to tune freshness, network usage, and UX behavior.
 */
export interface ForegroundRefreshPolicy {
  refreshOnFocus: boolean;
  refreshOnForeground: boolean;
  refreshOnIntervalMs?: number | null;
}

// Default refresh behavior while app is active (used by home screen).
export const DEFAULT_FOREGROUND_POLICY: ForegroundRefreshPolicy = {
  refreshOnFocus: true,
  refreshOnForeground: true,
  refreshOnIntervalMs: null, // Event-based refresh only while foregrounded
};

export const HOME_CACHE_TTLS = {
  // Genre list is fairly static; keep longer to reduce network.
  genres: 24 * 60 * 60 * 1000, // 24 hours
  // Home sections change more frequently; keep short for freshness.
  homeBundle: 10 * 60 * 1000, // 10 minutes
  // User progress should feel near-real-time.
  continueWatching: 5 * 60 * 1000, // 5 minutes
  // Watch-again is similar to progress; keep short.
  watchAgain: 5 * 60 * 1000, // 5 minutes
};

// Default page size for home sections (latest/soon/like).
export const HOME_SECTION_PAGE_LIMIT = 10;
// Max cards shown in Continue Watching row.
export const HOME_CONTINUE_WATCHING_LIMIT = 6;
// Max cards shown in Watch Again row.
export const HOME_WATCH_AGAIN_LIMIT = 6;

// MyList cache TTLs
export const MYLIST_CACHE_TTLS = {
  following: 5 * 60 * 1000, // 5 minutes
  reserved: 5 * 60 * 1000, // 5 minutes
  history: 3 * 60 * 1000, // 3 minutes
  comingSoon: 30 * 60 * 1000, // 30 minutes
};
