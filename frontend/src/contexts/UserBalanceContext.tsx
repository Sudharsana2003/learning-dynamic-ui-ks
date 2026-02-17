import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { getUserPaymentDashboard } from '../api/payment';
import { trackEvent } from '../services/posthog';
import FeatureFlagService from '../services/FeatureFlagService';

/**
 * UserBalanceContext - Global state management for user coin balance
 *
 * Provides centralized balance management with:
 * - Automatic caching (5-minute TTL)
 * - Persistent storage (AsyncStorage fallback)
 * - Optimistic updates for spend operations
 * - Network error resilience
 * - Low balance warnings for churn prediction
 */

interface UserBalanceContextType {
  balance: number | null;
  isLoading: boolean;
  error: string | null;
  coinSystemEnabled: boolean;
  refreshBalance: (forceRefresh?: boolean) => Promise<void>;
  updateBalance: (newBalance: number) => void;
  spendCoins: (amount: number) => void;
}

const UserBalanceContext = createContext<UserBalanceContextType | undefined>(undefined);

const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
const FALLBACK_CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours for error fallback
const STORAGE_KEY = 'userBalance';
const LOW_BALANCE_THRESHOLD = 10; // Coins - warn when balance is low
const ZERO_BALANCE_TRACKED_KEY = 'zeroBalanceTracked'; // Prevent duplicate tracking

interface CachedBalance {
  balance: number;
  timestamp: number;
}

export const UserBalanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [balance, setBalance] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<number>(0);
  const [coinSystemEnabled, setCoinSystemEnabled] = useState(false);

  // Use refs to track current values without causing re-renders or dependency issues
  const balanceRef = useRef<number | null>(null);
  const lastFetchRef = useRef<number>(0);
  const lowBalanceWarningShown = useRef<boolean>(false);
  const zeroBalanceTracked = useRef<boolean>(false);

  // Keep refs in sync with state
  useEffect(() => {
    balanceRef.current = balance;
  }, [balance]);

  useEffect(() => {
    lastFetchRef.current = lastFetch;
  }, [lastFetch]);

  /**
   * Check coin system status on mount
   */
  useEffect(() => {
    const checkCoinSystemStatus = async () => {
      try {
        const enabled = await FeatureFlagService.isCoinSystemEnabled();
        setCoinSystemEnabled(enabled);
      } catch (error) {
        console.error('[Balance] Failed to check coin system status:', error);
        setCoinSystemEnabled(false);
      }
    };

    checkCoinSystemStatus();
  }, []);

  /**
   * Track balance status for churn prediction
   */
  const trackBalanceStatus = useCallback(
    async (newBalance: number, previousBalance: number | null) => {
      // Skip analytics when coin system is disabled
      if (!coinSystemEnabled) {
        return;
      }

      // Track zero balance (high churn risk)
      if (newBalance === 0 && !zeroBalanceTracked.current) {
        await trackEvent('zero_balance_reached', {
          previous_balance: previousBalance || 0,
          platform: Platform.OS,
          timestamp: new Date().toISOString(),
        });
        zeroBalanceTracked.current = true;
        AsyncStorage.setItem(ZERO_BALANCE_TRACKED_KEY, 'true');
        console.log('[Balance] 🚨 Zero balance tracked - churn risk high');
      }

      // Reset zero balance tracking when user gets coins again
      if (newBalance > 0 && zeroBalanceTracked.current) {
        zeroBalanceTracked.current = false;
        AsyncStorage.removeItem(ZERO_BALANCE_TRACKED_KEY);
        console.log('[Balance] ✅ Balance restored, churn risk reduced');
      }

      // Track low balance warning (once per session until they top up)
      if (
        newBalance > 0 &&
        newBalance <= LOW_BALANCE_THRESHOLD &&
        !lowBalanceWarningShown.current
      ) {
        await trackEvent('low_balance_warning', {
          current_balance: newBalance,
          threshold: LOW_BALANCE_THRESHOLD,
          balance_percentage: (newBalance / LOW_BALANCE_THRESHOLD) * 100,
          platform: Platform.OS,
          timestamp: new Date().toISOString(),
        });
        lowBalanceWarningShown.current = true;
        console.log(`[Balance] ⚠️ Low balance warning: ${newBalance} coins`);
      }

      // Reset low balance warning when user tops up significantly
      if (newBalance > LOW_BALANCE_THRESHOLD && lowBalanceWarningShown.current) {
        lowBalanceWarningShown.current = false;
        console.log('[Balance] ✅ Balance topped up, warning reset');
      }
    },
    [coinSystemEnabled]
  );

  /**
   * Refresh balance from API with intelligent caching
   *
   * @param forceRefresh - Skip cache and force API call
   */
  const refreshBalance = useCallback(
    async (forceRefresh = false) => {
      // Skip balance fetch if coin system is disabled
      if (!coinSystemEnabled) {
        console.log('[Balance] Skipping fetch - coin system disabled');
        setBalance(null);
        return;
      }

      const now = Date.now();

      // Use cached balance if recent and not forced (read from refs for stability)
      if (
        !forceRefresh &&
        balanceRef.current !== null &&
        now - lastFetchRef.current < CACHE_DURATION
      ) {
        console.log('[Balance] Using cached balance:', balanceRef.current);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        console.log('[Balance] Fetching from API...');
        const response = await getUserPaymentDashboard();
        const newBalance = response.data.current_coins || 0;

        const previousBalance = balanceRef.current;
        setBalance(newBalance);
        setLastFetch(now);

        // Track balance status changes
        trackBalanceStatus(newBalance, previousBalance);

        // Persist to AsyncStorage for offline access
        try {
          const cached: CachedBalance = {
            balance: newBalance,
            timestamp: now,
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
            if (now - timestamp < FALLBACK_CACHE_DURATION) {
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
    },
    [coinSystemEnabled]
  ); // Include coinSystemEnabled in deps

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
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        balance: newBalance,
        timestamp: Date.now(),
      })
    ).catch((err) => console.warn('[Balance] Failed to cache updated balance:', err));
  }, []);

  /**
   * Optimistically deduct coins (e.g., after episode unlock)
   *
   * @param amount - Coins to deduct
   */
  const spendCoins = useCallback(
    (amount: number) => {
      if (balance !== null) {
        const previousBalance = balance;
        const newBalance = Math.max(0, balance - amount);
        console.log('[Balance] Spending coins:', amount, '→', newBalance);
        setBalance(newBalance);

        // Track balance status after spending
        trackBalanceStatus(newBalance, previousBalance);

        // Update cache
        AsyncStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            balance: newBalance,
            timestamp: Date.now(),
          })
        ).catch((err) => console.warn('[Balance] Failed to cache spent balance:', err));
      }
    },
    [balance, trackBalanceStatus]
  );

  /**
   * Load cached balance on mount, then refresh if stale
   */
  useEffect(() => {
    const loadCachedBalance = async () => {
      try {
        // Load zero balance tracking flag
        const zeroTracked = await AsyncStorage.getItem(ZERO_BALANCE_TRACKED_KEY);
        if (zeroTracked === 'true') {
          zeroBalanceTracked.current = true;
        }

        const cached = await AsyncStorage.getItem(STORAGE_KEY);
        if (cached) {
          const { balance: cachedBalance, timestamp }: CachedBalance = JSON.parse(cached);
          const now = Date.now();

          // Use cached balance immediately
          setBalance(cachedBalance);
          setLastFetch(timestamp);
          console.log('[Balance] Loaded from cache:', cachedBalance);

          // Check if cache is stale
          if (now - timestamp >= CACHE_DURATION) {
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
    <UserBalanceContext.Provider
      value={{
        balance: coinSystemEnabled ? balance : null, // Hide balance when disabled
        isLoading,
        error,
        coinSystemEnabled,
        refreshBalance,
        updateBalance,
        spendCoins,
      }}
    >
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
