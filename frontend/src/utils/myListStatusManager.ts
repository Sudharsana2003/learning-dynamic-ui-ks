/**
 * MyList Status Cache Utility
 * 
 * Provides non-blocking MyList status checks with smart caching
 * and background updates to improve perceived performance.
 */

interface MyListCache {
  [episodeId: string]: {
    isInList: boolean;
    lastChecked: number;
  };
}

export class MyListStatusManager {
  private static instance: MyListStatusManager;
  private cache: MyListCache = {};
  private pendingRequests: Set<string> = new Set();
  private readonly CACHE_DURATION = 10 * 60 * 1000; // 10 minutes - longer cache for non-critical data

  public static getInstance(): MyListStatusManager {
    if (!MyListStatusManager.instance) {
      MyListStatusManager.instance = new MyListStatusManager();
    }
    return MyListStatusManager.instance;
  }

  /**
   * Gets MyList status with smart caching and non-blocking updates
   * 
   * @param episodeId - Episode ID to check
   * @param checkStatus - API function to check status
   * @returns Object with immediate status and update promise
   */
  public getStatus(
    episodeId: string,
    checkStatus: (id: string) => Promise<{ data?: { in_list?: boolean } }>
  ): {
    immediate: boolean | null;
    update: Promise<boolean>;
  } {
    const cacheKey = episodeId.toString();
    const cached = this.cache[cacheKey];
    const now = Date.now();

    // Return cached value immediately if available and recent
    const immediate = cached && (now - cached.lastChecked < this.CACHE_DURATION) 
      ? cached.isInList 
      : null;

    // Always trigger a background update unless already in progress
    const update = this.getStatusWithCache(episodeId, checkStatus);

    return { immediate, update };
  }

  /**
   * Non-blocking status update that manages cache and deduplicates requests
   */
  private async getStatusWithCache(
    episodeId: string,
    checkStatus: (id: string) => Promise<{ data?: { in_list?: boolean } }>
  ): Promise<boolean> {
    const cacheKey = episodeId.toString();

    // Deduplicate concurrent requests for the same episode
    if (this.pendingRequests.has(cacheKey)) {
      // Wait for existing request and return cached result
      while (this.pendingRequests.has(cacheKey)) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return this.cache[cacheKey]?.isInList ?? false;
    }

    this.pendingRequests.add(cacheKey);

    try {
      const response = await checkStatus(episodeId);
      const isInList = !!response.data?.in_list;

      // Update cache
      this.cache[cacheKey] = {
        isInList,
        lastChecked: Date.now()
      };

      console.log(`[MyListStatusManager] Updated status for episode ${episodeId}: ${isInList}`);
      return isInList;

    } catch (error) {
      console.error(`[MyListStatusManager] Error checking status for episode ${episodeId}:`, error);
      // Return cached value if available, otherwise false
      return this.cache[cacheKey]?.isInList ?? false;
    } finally {
      this.pendingRequests.delete(cacheKey);
    }
  }

  /**
   * Updates cache when user adds/removes episode from list
   */
  public updateCache(episodeId: string, isInList: boolean): void {
    const cacheKey = episodeId.toString();
    this.cache[cacheKey] = {
      isInList,
      lastChecked: Date.now()
    };
    console.log(`[MyListStatusManager] Cache updated for episode ${episodeId}: ${isInList}`);
  }

  /**
   * Clears cache for testing or memory management
   */
  public clearCache(): void {
    this.cache = {};
    console.log('[MyListStatusManager] Cache cleared');
  }

  /**
   * Clears old cache entries to prevent memory leaks
   */
  public cleanupOldEntries(): void {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    Object.keys(this.cache).forEach(key => {
      if (now - this.cache[key].lastChecked > maxAge) {
        delete this.cache[key];
      }
    });

    console.log('[MyListStatusManager] Old cache entries cleaned up');
  }
}