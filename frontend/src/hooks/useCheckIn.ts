import { useState, useRef, useEffect } from 'react';
import type { CheckInStatusData } from '@/types/checkin';
import { getCheckInStatus, performCheckIn } from '@/api/checkin';
import { useUserBalance } from '@/contexts/UserBalanceContext';
import { trackEvent } from '@/services/posthog';

interface UseCheckInOptions {
  source: 'popup' | 'rewards_screen';
  onSuccess?: (coinsEarned: number) => void;
}

export const useCheckIn = ({ source, onSuccess }: UseCheckInOptions) => {
  const { refreshBalance } = useUserBalance();

  const [checkInStatus, setCheckInStatus] = useState<CheckInStatusData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const rewardsPopupTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (rewardsPopupTimeoutRef.current) {
        clearTimeout(rewardsPopupTimeoutRef.current);
      }
    };
  }, []);

  const fetchCheckInStatus = async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const response = await getCheckInStatus({
        signal: abortControllerRef.current.signal,
      });

      if (response.data.success) {
        setCheckInStatus(response.data.data);
      }
    } catch (err: any) {
      if (err.name === 'AbortError' || err.code === 'ERR_CANCELED') {
        return;
      }

      console.error('Failed to fetch check-in status:', err);
      setError('Failed to load check-in status');
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleCheckIn = async () => {
    if (!checkInStatus?.can_checkin || isCheckingIn) {
      return;
    }

    setIsCheckingIn(true);
    setError(null);

    try {
      const response = await performCheckIn();

      if (response.data.success) {
        const { coins_earned, current_streak, day_number } = response.data.data;

        // Track analytics
        await trackEvent('daily_checkin_completed', {
          coins_earned,
          streak: current_streak,
          day_number,
          source,
        });

        await Promise.all([refreshBalance(true), fetchCheckInStatus()]);
        if (onSuccess) {
          onSuccess(coins_earned);
        }
      }
    } catch (err: any) {
      console.error('Check-in failed:', err);
      const errorMessage = err.response?.data?.message || 'Check-in failed';
      setError(errorMessage);

      await trackEvent('daily_checkin_error', {
        error: errorMessage,
        source,
      });
    } finally {
      setIsCheckingIn(false);
    }
  };

  const retryFetch = () => {
    fetchCheckInStatus();
  };

  const clearError = () => {
    setError(null);
  };

  return {
    checkInStatus,
    isLoading,
    isCheckingIn,
    error,
    fetchCheckInStatus,
    handleCheckIn,
    retryFetch,
    clearError,
    rewardsPopupTimeoutRef,
  };
};
