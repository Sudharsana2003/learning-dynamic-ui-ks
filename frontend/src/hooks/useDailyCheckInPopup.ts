import { useEffect, useState, useRef } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCheckInStatus } from '@/api/checkin';

const DAILY_CHECKIN_POPUP_KEY = 'dailyCheckInPopupLastShown';

export const useDailyCheckInPopup = (enabled: boolean = true) => {
  const [shouldShowPopup, setShouldShowPopup] = useState(false);
  const appState = useRef(AppState.currentState);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;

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
  }, [enabled]);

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

      // Use today's date string (from server) as the dismiss key
      const todayDate = last_checkin_date || new Date().toISOString().split('T')[0];
      const lastDismissedDate = await AsyncStorage.getItem(DAILY_CHECKIN_POPUP_KEY);

      // Already dismissed or checked in today — don't show again
      if (lastDismissedDate === todayDate) {
        console.log('[DailyCheckIn] Popup already dismissed for today');
        return;
      }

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
      // Store today's date so popup won't show again today (even if unclaimed)
      const today = new Date().toISOString().split('T')[0];
      await AsyncStorage.setItem(DAILY_CHECKIN_POPUP_KEY, today);
      console.log(`[DailyCheckIn] Popup dismissed for today: ${today}`);
    } catch (error) {
      console.error('[DailyCheckIn] Error marking popup as dismissed:', error);
    }
  };

  const forceShowPopup = () => {
    setShouldShowPopup(true);
  };

  return {
    shouldShowPopup,
    hidePopup,
    forceShowPopup,
  };
};
