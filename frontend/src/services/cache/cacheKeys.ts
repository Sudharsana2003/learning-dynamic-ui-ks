/**
 * Purpose: Centralized cache key builders for bundles.
 * Keeps key formats consistent across storage, ETag usage, and invalidation.
 */
export interface CacheScope {
  language: string;
  userId?: string | number | null;
}

const CACHE_PREFIX = 'ks_cache_v1';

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
};
