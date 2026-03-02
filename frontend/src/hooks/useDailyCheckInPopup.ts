import { useEffect, useState, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCheckInStatus } from '@/api/checkin';

const DAILY_CHECKIN_POPUP_KEY = 'dailyCheckInPopupLastShown';

export const useDailyCheckInPopup = () => {
  const [shouldShowPopup, setShouldShowPopup] = useState(false);
  const appState = useRef(AppState.currentState);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // Check on mount
    checkAndShowPopup();

    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log('[DailyCheckIn] App came to foreground - checking popup');
        checkAndShowPopup();
      }
      appState.current = nextAppState;
    });

    return () => {
      subscription.remove();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const checkAndShowPopup = async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();

    try {
      const response = await getCheckInStatus({
        signal: abortControllerRef.current.signal,
      });

      if (!response.data.success) {
        return;
      }

      const { has_checked_in_today, can_checkin, last_checkin_date } = response.data.data;

      const lastShownDate = await AsyncStorage.getItem(DAILY_CHECKIN_POPUP_KEY);

      if (lastShownDate === last_checkin_date && has_checked_in_today) {
        console.log('[DailyCheckIn] Popup already shown for today (server date)');
        return;
      }

      // Show popup only if:
      // 1. User hasn't checked in today (per server timezone)
      // 2. User can check in
      // 3. Popup hasn't been shown for this check-in cycle
      if (!has_checked_in_today && can_checkin) {
        console.log('[DailyCheckIn] Showing popup - user has not checked in today');
        setShouldShowPopup(true);
      } else {
        console.log(
          `[DailyCheckIn] Not showing popup - checked_in: ${has_checked_in_today}, can_checkin: ${can_checkin}`
        );
      }
    } catch (error: any) {
      if (error.name === 'AbortError' || error.code === 'ERR_CANCELED') {
        return;
      }
      console.error('[DailyCheckIn] Error checking popup status:', error);
    } finally {
      abortControllerRef.current = null;
    }
  };

  const hidePopup = async () => {
    setShouldShowPopup(false);
    try {
      const response = await getCheckInStatus();
      if (response.data.success) {
        const { last_checkin_date } = response.data.data;
        if (last_checkin_date) {
          await AsyncStorage.setItem(DAILY_CHECKIN_POPUP_KEY, last_checkin_date);
          console.log(`[DailyCheckIn] Marked as shown for server date: ${last_checkin_date}`);
        }
      }
    } catch (error) {
      console.error('[DailyCheckIn] Error marking popup as shown:', error);
    }
  };

  return {
    shouldShowPopup,
    hidePopup,
  };
};
