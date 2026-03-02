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

// Show detail cache TTLs
export const SHOW_CACHE_TTLS = {
  episodes: 30 * 60 * 1000, // 30 minutes
  trailers: 60 * 60 * 1000, // 1 hour
};

// Adaptive TTL based on playback context.
// During active playback, Continue Watching changes rapidly so use shorter TTL.
export const getAdaptiveTTL = (
  category: keyof typeof HOME_CACHE_TTLS,
  context?: { isActivePlayback?: boolean }
): number => {
  if (category === 'genres') return HOME_CACHE_TTLS.genres;
  if (category === 'continueWatching' && context?.isActivePlayback) {
    return 2 * 60 * 1000; // 2 minutes during playback
  }
  return HOME_CACHE_TTLS[category];
};

// Profile cache TTLs (industry-standard approach)
export const PROFILE_CACHE_TTLS = {
  // Financial/transactional data: 2-3 minutes (industry standard for real-time financial data)
  transactions: 2 * 60 * 1000, // 2 minutes - purchase history needs to feel current
  // User activity data: 3-5 minutes (industry standard for activity logs)
  consumption: 3 * 60 * 1000, // 3 minutes - episode consumption records
  // Reward history: 3 minutes (similar to consumption - user activity data)
  rewardHistory: 3 * 60 * 1000, // 3 minutes - reward claims and daily check-ins
  // Admin-controlled pricing: 6-12 hours (industry standard for rarely-changing data)
  coinPackages: 6 * 60 * 60 * 1000, // 6 hours - coin packages rarely change, admin updates only
};
