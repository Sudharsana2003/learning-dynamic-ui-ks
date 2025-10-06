import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getUserPaymentDashboard } from '../api/payment';

/**
 * UserBalanceContext - Global state management for user coin balance
 * 
 * Provides centralized balance management with:
 * - Automatic caching (5-minute TTL)
 * - Persistent storage (AsyncStorage fallback)
 * - Optimistic updates for spend operations
 * - Network error resilience
 */

interface UserBalanceContextType {
  balance: number | null;
  isLoading: boolean;
  error: string | null;
  refreshBalance: (forceRefresh?: boolean) => Promise<void>;
  updateBalance: (newBalance: number) => void;
  spendCoins: (amount: number) => void;
}

const UserBalanceContext = createContext<UserBalanceContextType | undefined>(undefined);

const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
const FALLBACK_CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours for error fallback
const STORAGE_KEY = 'userBalance';

interface CachedBalance {
  balance: number;
  timestamp: number;
}

export const UserBalanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [balance, setBalance] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<number>(0);
  
  // Use refs to track current values without causing re-renders or dependency issues
  const balanceRef = useRef<number | null>(null);
  const lastFetchRef = useRef<number>(0);
  
  // Keep refs in sync with state
  useEffect(() => {
    balanceRef.current = balance;
  }, [balance]);
  
  useEffect(() => {
    lastFetchRef.current = lastFetch;
  }, [lastFetch]);
  
  /**
   * Refresh balance from API with intelligent caching
   * 
   * @param forceRefresh - Skip cache and force API call
   */
  const refreshBalance = useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    
    // Use cached balance if recent and not forced (read from refs for stability)
    if (!forceRefresh && balanceRef.current !== null && (now - lastFetchRef.current) < CACHE_DURATION) {
      console.log('[Balance] Using cached balance:', balanceRef.current);
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      console.log('[Balance] Fetching from API...');
      const response = await getUserPaymentDashboard();
      const newBalance = response.data.current_coins || 0;
      
      setBalance(newBalance);
      setLastFetch(now);
      
      // Persist to AsyncStorage for offline access
      try {
        const cached: CachedBalance = {
          balance: newBalance,
          timestamp: now
        };
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
        console.log('[Balance] Cached to storage:', newBalance);
      } catch (storageError) {
        console.warn('[Balance] Failed to cache balance:', storageError);
      }
      
    } catch (err: any) {
      console.error('[Balance] API fetch error:', err);
      setError('Failed to fetch balance');
      
      // Fallback to cached balance on network error
      try {
        const cached = await AsyncStorage.getItem(STORAGE_KEY);
        if (cached) {
          const { balance: cachedBalance, timestamp }: CachedBalance = JSON.parse(cached);
          
          // Accept cached balance up to 24 hours old on error
          if ((now - timestamp) < FALLBACK_CACHE_DURATION) {
            setBalance(cachedBalance);
            setError(null); // Clear error since we have fallback data
            console.log('[Balance] Using fallback cached balance:', cachedBalance);
          }
        }
      } catch (cacheError) {
        console.warn('[Balance] Failed to load cached balance:', cacheError);
      }
    } finally {
      setIsLoading(false);
    }
  }, []); // Empty deps - function should be stable and not recreate
  
  /**
   * Update balance directly (e.g., after purchase)
   * 
   * @param newBalance - New balance value
   */
  const updateBalance = useCallback((newBalance: number) => {
    console.log('[Balance] Direct update:', newBalance);
    setBalance(newBalance);
    setLastFetch(Date.now());
    
    // Update cache
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
      balance: newBalance,
      timestamp: Date.now()
    })).catch(err => console.warn('[Balance] Failed to cache updated balance:', err));
  }, []);
  
  /**
   * Optimistically deduct coins (e.g., after episode unlock)
   * 
   * @param amount - Coins to deduct
   */
  const spendCoins = useCallback((amount: number) => {
    if (balance !== null) {
      const newBalance = Math.max(0, balance - amount);
      console.log('[Balance] Spending coins:', amount, '→', newBalance);
      setBalance(newBalance);
      
      // Update cache
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
        balance: newBalance,
        timestamp: Date.now()
      })).catch(err => console.warn('[Balance] Failed to cache spent balance:', err));
    }
  }, [balance]);
  
  /**
   * Load cached balance on mount, then refresh if stale
   */
  useEffect(() => {
    const loadCachedBalance = async () => {
      try {
        const cached = await AsyncStorage.getItem(STORAGE_KEY);
        if (cached) {
          const { balance: cachedBalance, timestamp }: CachedBalance = JSON.parse(cached);
          const now = Date.now();
          
          // Use cached balance immediately
          setBalance(cachedBalance);
          setLastFetch(timestamp);
          console.log('[Balance] Loaded from cache:', cachedBalance);
          
          // Check if cache is stale
          if ((now - timestamp) >= CACHE_DURATION) {
            console.log('[Balance] Cache stale, refreshing...');
            refreshBalance(true);
          }
          return;
        }
      } catch (error) {
        console.warn('[Balance] Failed to load cached balance:', error);
      }
      
      // No cache found, fetch fresh balance
      console.log('[Balance] No cache, fetching fresh...');
      refreshBalance(true);
    };
    
    loadCachedBalance();
  }, []); // Only run on mount
  
  return (
    <UserBalanceContext.Provider value={{
      balance,
      isLoading,
      error,
      refreshBalance,
      updateBalance,
      spendCoins
    }}>
      {children}
    </UserBalanceContext.Provider>
  );
};

/**
 * Hook to access user balance context
 * 
 * @throws Error if used outside UserBalanceProvider
 */
export const useUserBalance = () => {
  const context = useContext(UserBalanceContext);
  if (context === undefined) {
    throw new Error('useUserBalance must be used within a UserBalanceProvider');
  }
  return context;
};
