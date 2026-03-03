/**
 * Purpose: Centralized cache key builders for bundles.
 * Keeps key formats consistent across storage, ETag usage, and invalidation.
 */
import { mmkvCache } from './MMKVStorage';

export interface CacheScope {
  language: string;
  userId?: string | number | null;
}

const CACHE_PREFIX = 'ks_cache_v1';
const SCOPE_KEY = `${CACHE_PREFIX}:persisted_scope`;

/** Persist the current cache scope so background tasks can read it. */
export function persistScope(scope: CacheScope): void {
  try {
    mmkvCache.set(
      SCOPE_KEY,
      JSON.stringify({ language: scope.language, userId: scope.userId ?? null })
    );
  } catch {
    // Best-effort — don't crash if MMKV write fails
  }
}

/** Read the persisted scope written by the foreground app. Falls back to Tamil/anon. */
export function getPersistedScope(): CacheScope {
  try {
    const raw = mmkvCache.getString(SCOPE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.language === 'string') {
        return { language: parsed.language, userId: parsed.userId ?? null };
      }
    }
  } catch {
    // Fall through to default
  }
  return { language: 'ta' };
}

const normalizeScope = (scope: CacheScope) => {
  const language = scope.language || 'en';
  const userKey = scope.userId ?? 'anon';
  return { language, userKey };
};

const normalizeGenreKey = (genreId: number | null | undefined) =>
  genreId === null || genreId === undefined ? 'new' : String(genreId);

export const cacheKeys = {
  homeGenres: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:home:genres:lang=${language}:user=${userKey}`;
  },
  homeBundle: (scope: CacheScope, genreId: number | null | undefined, limit: number) => {
    const { language, userKey } = normalizeScope(scope);
    const genreKey = normalizeGenreKey(genreId);
    return `${CACHE_PREFIX}:home:bundle:genre=${genreKey}:limit=${limit}:lang=${language}:user=${userKey}`;
  },
  homeContinueWatching: (
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit: number,
    seriesLimit: number
  ) => {
    const { language, userKey } = normalizeScope(scope);
    const genreKey = normalizeGenreKey(genreId);
    return `${CACHE_PREFIX}:home:continue-watching:genre=${genreKey}:epLimit=${episodeLimit}:seriesLimit=${seriesLimit}:lang=${language}:user=${userKey}`;
  },
  homeWatchAgain: (
    scope: CacheScope,
    genreId: number | null | undefined,
    episodeLimit: number,
    seriesLimit: number
  ) => {
    const { language, userKey } = normalizeScope(scope);
    const genreKey = normalizeGenreKey(genreId);
    return `${CACHE_PREFIX}:home:watch-again:genre=${genreKey}:epLimit=${episodeLimit}:seriesLimit=${seriesLimit}:lang=${language}:user=${userKey}`;
  },
  myListFollowing: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:mylist:following:lang=${language}:user=${userKey}`;
  },
  myListReserved: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:mylist:reserved:lang=${language}:user=${userKey}`;
  },
  myListHistory: (scope: CacheScope, page: number) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:mylist:history:page=${page}:lang=${language}:user=${userKey}`;
  },
  myListComingSoon: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:mylist:coming-soon:lang=${language}:user=${userKey}`;
  },
  showEpisodes: (scope: CacheScope, showId: number) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:show:episodes:showId=${showId}:lang=${language}:user=${userKey}`;
  },
  showTrailers: (scope: CacheScope, showId: number) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:show:trailers:showId=${showId}:lang=${language}:user=${userKey}`;
  },
  profileTransactions: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:profile:transactions:lang=${language}:user=${userKey}`;
  },
  profileConsumption: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:profile:consumption:lang=${language}:user=${userKey}`;
  },
  profileCoinPackages: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:profile:coin-packages:lang=${language}:user=${userKey}`;
  },
  profileRewardHistory: (scope: CacheScope) => {
    const { language, userKey } = normalizeScope(scope);
    return `${CACHE_PREFIX}:profile:reward-history:lang=${language}:user=${userKey}`;
  },
};
