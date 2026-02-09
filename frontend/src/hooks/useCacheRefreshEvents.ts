/**
 * Purpose: Hook to refresh cached data when the screen regains focus or app returns
 * to the foreground, honoring a refresh policy and avoiding duplicate refreshes.
 */
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { ForegroundRefreshPolicy } from '../services/cache/cachePolicies';

interface UseCacheRefreshEventsParams {
  isFocused: boolean;
  isEnabled?: boolean;
  policy?: ForegroundRefreshPolicy;
  isStale: () => boolean | Promise<boolean>;
  onRefresh: (reason: 'focus' | 'foreground') => void | Promise<void>;
}

export const useCacheRefreshEvents = ({
  isFocused,
  isEnabled = true,
  policy,
  isStale,
  onRefresh,
}: UseCacheRefreshEventsParams) => {
  const refreshInFlight = useRef(false);
  const focusRef = useRef(isFocused);

  useEffect(() => {
    focusRef.current = isFocused;
  }, [isFocused]);

  const runRefresh = useCallback(
    async (reason: 'focus' | 'foreground') => {
      if (!isEnabled || refreshInFlight.current) return;
      const stale = await Promise.resolve(isStale());
      if (!stale) return;

      refreshInFlight.current = true;
      try {
        await onRefresh(reason);
      } finally {
        refreshInFlight.current = false;
      }
    },
    [isEnabled, isStale, onRefresh]
  );

  useEffect(() => {
    if (!isEnabled) return;
    if (policy?.refreshOnFocus === false) return;
    if (isFocused) {
      runRefresh('focus');
    }
  }, [isEnabled, isFocused, policy?.refreshOnFocus, runRefresh]);

  useEffect(() => {
    if (!isEnabled) return;
    if (policy?.refreshOnForeground === false) return;

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && focusRef.current) {
        runRefresh('foreground');
      }
    });

    return () => subscription.remove();
  }, [isEnabled, policy?.refreshOnForeground, runRefresh]);

  useEffect(() => {
    if (!isEnabled) return;
    const intervalMs = policy?.refreshOnIntervalMs;
    if (!intervalMs || intervalMs <= 0) return;

    const interval = setInterval(() => {
      if (AppState.currentState === 'active' && focusRef.current) {
        runRefresh('foreground');
      }
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isEnabled, policy?.refreshOnIntervalMs, runRefresh]);
};
