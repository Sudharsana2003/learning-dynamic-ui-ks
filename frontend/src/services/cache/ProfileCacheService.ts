/**
 * Purpose: Profile and wallet data cache orchestration (transactions, consumption records, coin packages).
 * Handles ETag validation, TTL checks, and in-flight request de-duplication.
 */
import { getPurchaseHistory, getCoinPackages } from '../../api/payment';
import { getConsumptionRecords } from '../../api/coin';
import { getRewardHistory } from '../../api/rewards';
import { cacheStore, CacheState } from './CacheStore';
import { cacheKeys, CacheScope } from './cacheKeys';
import { buildEtagConfig } from './etag';
import { PROFILE_CACHE_TTLS } from './cachePolicies';

interface CacheFetchResult<T> {
  data: T | null;
  state: CacheState;
  fromCache: boolean;
  notModified?: boolean;
}

interface Transaction {
  order_id: string;
  package_name: string;
  amount: string;
  currency: string;
  coins_granted: number;
  status: string;
  created_at: string;
  completed_at: string | null;
}

interface ConsumptionRecord {
  id: number;
  episode_id: number;
  show_id: number;
  episode_title: string;
  show_title: string;
  episode_number: number;
  show_thumbnail: string;
  coins_spent: number;
  created_at: string;
}

interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins: number;
  price: string;
  currency: string;
  description: string;
  platform_store_id: string;
  is_active: boolean;
}

interface RewardTask {
  id: number;
  task_type: string;
  title: string;
  coin_reward: number;
  frequency: string;
  is_active: boolean;
  external_url: string | null;
}

interface UnifiedHistoryItem {
  id: string;
  type: 'reward' | 'checkin';
  title: string;
  date: string;
  coins_earned: number;
  task?: RewardTask | null;
  day_number?: number | null;
  streak_count?: number | null;
}

interface RewardHistoryResponse {
  history: UnifiedHistoryItem[];
  total_earned: number;
  total_count: number;
  has_next: boolean;
  page: number;
  page_size: number;
}

export class ProfileCacheService {
  private transactionsInFlight = new Map<string, Promise<CacheFetchResult<Transaction[]>>>();
  private consumptionInFlight = new Map<string, Promise<CacheFetchResult<ConsumptionRecord[]>>>();
  private coinPackagesInFlight = new Map<string, Promise<CacheFetchResult<CoinPackage[]>>>();
  private rewardHistoryInFlight = new Map<
    string,
    Promise<CacheFetchResult<RewardHistoryResponse>>
  >();

  // Reads cached transaction history
  async getCachedTransactions(scope: CacheScope) {
    const key = cacheKeys.profileTransactions(scope);
    return cacheStore.getEntry<Transaction[]>(key);
  }

  // Reads cached consumption records
  async getCachedConsumption(scope: CacheScope) {
    const key = cacheKeys.profileConsumption(scope);
    return cacheStore.getEntry<ConsumptionRecord[]>(key);
  }

  // Reads cached coin packages
  async getCachedCoinPackages(scope: CacheScope) {
    const key = cacheKeys.profileCoinPackages(scope);
    return cacheStore.getEntry<CoinPackage[]>(key);
  }

  // Reports staleness for transaction history
  async isTransactionsStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.profileTransactions(scope);
    const entry = await cacheStore.getEntry<Transaction[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for consumption records
  async isConsumptionStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.profileConsumption(scope);
    const entry = await cacheStore.getEntry<ConsumptionRecord[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Reports staleness for coin packages
  async isCoinPackagesStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.profileCoinPackages(scope);
    const entry = await cacheStore.getEntry<CoinPackage[]>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Fetches transaction history with ETag support and caches the result
  async fetchTransactions(
    scope: CacheScope,
    forceRefresh = false
  ): Promise<CacheFetchResult<Transaction[]>> {
    const key = cacheKeys.profileTransactions(scope);

    // De-duplicate in-flight requests
    if (this.transactionsInFlight.has(key)) {
      return this.transactionsInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<Transaction[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getPurchaseHistory(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, PROFILE_CACHE_TTLS.transactions);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const transactionData = Array.isArray(response.data)
          ? response.data
          : response.data?.transactions || [];

        const entry = {
          data: transactionData as Transaction[],
          etag,
          timestamp: Date.now(),
          ttlMs: PROFILE_CACHE_TTLS.transactions,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return {
          data: transactionData as Transaction[],
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<Transaction[]>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.transactionsInFlight.delete(key);
      }
    })();

    this.transactionsInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Fetches consumption records with ETag support and caches the result
  async fetchConsumptionRecords(
    scope: CacheScope,
    forceRefresh = false
  ): Promise<CacheFetchResult<ConsumptionRecord[]>> {
    const key = cacheKeys.profileConsumption(scope);

    // De-duplicate in-flight requests
    if (this.consumptionInFlight.has(key)) {
      return this.consumptionInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<ConsumptionRecord[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getConsumptionRecords(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, PROFILE_CACHE_TTLS.consumption);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const consumptionData = Array.isArray(response.data)
          ? response.data
          : response.data?.records || [];

        const entry = {
          data: consumptionData as ConsumptionRecord[],
          etag,
          timestamp: Date.now(),
          ttlMs: PROFILE_CACHE_TTLS.consumption,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return {
          data: consumptionData as ConsumptionRecord[],
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<ConsumptionRecord[]>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.consumptionInFlight.delete(key);
      }
    })();

    this.consumptionInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Invalidate transaction cache (call after purchase completion)
  async invalidateTransactions(scope: CacheScope): Promise<void> {
    const key = cacheKeys.profileTransactions(scope);
    await cacheStore.remove(key);
  }

  // Invalidate consumption cache (call after coin spend/episode unlock)
  async invalidateConsumption(scope: CacheScope): Promise<void> {
    const key = cacheKeys.profileConsumption(scope);
    await cacheStore.remove(key);
  }

  // Fetches coin packages with ETag support and caches the result
  async fetchCoinPackages(
    scope: CacheScope,
    forceRefresh = false
  ): Promise<CacheFetchResult<CoinPackage[]>> {
    const key = cacheKeys.profileCoinPackages(scope);

    // De-duplicate in-flight requests
    if (this.coinPackagesInFlight.has(key)) {
      return this.coinPackagesInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<CoinPackage[]>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          console.log('[ProfileCache] Coin packages from cache (6-hour TTL)');
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getCoinPackages(buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          console.log('[ProfileCache] Coin packages not modified (ETag 304)');
          await cacheStore.touch(key, PROFILE_CACHE_TTLS.coinPackages);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const packagesData = Array.isArray(response.data)
          ? response.data
          : response.data?.packages || [];

        const entry = {
          data: packagesData as CoinPackage[],
          etag,
          timestamp: Date.now(),
          ttlMs: PROFILE_CACHE_TTLS.coinPackages,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);
        console.log('[ProfileCache] Coin packages cached for 6 hours');

        return {
          data: packagesData as CoinPackage[],
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<CoinPackage[]>(key);
        if (cached) {
          console.log('[ProfileCache] Coin packages from cache (network error fallback)');
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.coinPackagesInFlight.delete(key);
      }
    })();

    this.coinPackagesInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Invalidate coin packages cache (call after admin updates pricing)
  async invalidateCoinPackages(scope: CacheScope): Promise<void> {
    const key = cacheKeys.profileCoinPackages(scope);
    await cacheStore.remove(key);
    console.log('[ProfileCache] Coin packages cache invalidated');
  }

  // Reads cached reward history
  async getCachedRewardHistory(scope: CacheScope) {
    const key = cacheKeys.profileRewardHistory(scope);
    return cacheStore.getEntry<RewardHistoryResponse>(key);
  }

  // Reports staleness for reward history
  async isRewardHistoryStale(scope: CacheScope): Promise<boolean> {
    const key = cacheKeys.profileRewardHistory(scope);
    const entry = await cacheStore.getEntry<RewardHistoryResponse>(key);
    return cacheStore.getState(entry) !== 'fresh';
  }

  // Fetches reward history with ETag support and caches the result
  async fetchRewardHistory(
    scope: CacheScope,
    forceRefresh = false
  ): Promise<CacheFetchResult<RewardHistoryResponse>> {
    const key = cacheKeys.profileRewardHistory(scope);

    // De-duplicate in-flight requests
    if (this.rewardHistoryInFlight.has(key)) {
      return this.rewardHistoryInFlight.get(key)!;
    }

    const fetchPromise = (async () => {
      try {
        const cached = await cacheStore.getEntry<RewardHistoryResponse>(key);
        const cachedState = cacheStore.getState(cached);

        if (!forceRefresh && cachedState === 'fresh' && cached) {
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }

        const response = await getRewardHistory(1, 20, buildEtagConfig(cached?.etag));

        if (response.status === 304 && cached) {
          await cacheStore.touch(key, PROFILE_CACHE_TTLS.rewardHistory);
          return {
            data: cached.data,
            state: 'fresh' as CacheState,
            fromCache: true,
            notModified: true,
          };
        }

        const etag = response.headers?.etag || '';
        const rewardData = response.data as RewardHistoryResponse;

        const entry = {
          data: rewardData,
          etag,
          timestamp: Date.now(),
          ttlMs: PROFILE_CACHE_TTLS.rewardHistory,
          version: 1,
        };

        await cacheStore.setEntry(key, entry);

        return {
          data: rewardData,
          state: 'fresh' as CacheState,
          fromCache: false,
        };
      } catch (error) {
        const cached = await cacheStore.getEntry<RewardHistoryResponse>(key);
        if (cached) {
          const cachedState = cacheStore.getState(cached);
          return { data: cached.data, state: cachedState as CacheState, fromCache: true };
        }
        throw error;
      } finally {
        this.rewardHistoryInFlight.delete(key);
      }
    })();

    this.rewardHistoryInFlight.set(key, fetchPromise);
    return fetchPromise;
  }

  // Invalidate reward history cache (call after claiming a reward or daily check-in)
  async invalidateRewardHistory(scope: CacheScope): Promise<void> {
    const key = cacheKeys.profileRewardHistory(scope);
    await cacheStore.remove(key);
  }

  // Invalidate all profile caches (call after logout or major state change)
  async invalidateAll(scope: CacheScope): Promise<void> {
    await Promise.all([
      this.invalidateTransactions(scope),
      this.invalidateConsumption(scope),
      this.invalidateCoinPackages(scope),
      this.invalidateRewardHistory(scope),
    ]);
  }
}

export const profileCacheService = new ProfileCacheService();
