import * as SecureStore from 'expo-secure-store';
import apiClient from '../api/apiClient';

const NOTIFICATION_ENABLED_KEY = 'notificationsEnabled';

/**
 * Notification preference management utilities
 * Handles local storage and server synchronization of notification settings
 */

export interface NotificationPreferences {
  enabled: boolean;
}

/**
 * Get notification preference from local secure storage
 * Returns true by default if no preference is set
 */
export const getNotificationPreference = async (): Promise<boolean> => {
  try {
    const stored = await SecureStore.getItemAsync(NOTIFICATION_ENABLED_KEY);
    if (stored === null) {
      return true; // Default to enabled
    }
    return stored === 'true';
  } catch (error) {
    console.error('Error reading notification preference:', error);
    return true; // Default to enabled on error
  }
};

/**
 * Save notification preference to local secure storage
 */
export const setNotificationPreference = async (enabled: boolean): Promise<void> => {
  try {
    await SecureStore.setItemAsync(NOTIFICATION_ENABLED_KEY, enabled.toString());
  } catch (error) {
    console.error('Error saving notification preference:', error);
    throw error;
  }
};

/**
 * Toggle notification preference both locally and on server
 * The server automatically handles token activation/deactivation
 * Optimistically updates local storage first for immediate UI response
 */
export const toggleNotificationPreference = async (
  enabled: boolean
): Promise<{ message: string; tokens_updated: number }> => {
  try {
    // Save locally first
    await setNotificationPreference(enabled);

    // Then sync to server (which automatically handles token activation/deactivation)
    const response = await apiClient.patch('/notifications/preferences/', {
      notifications_enabled: enabled,
    });

    return response.data;
  } catch (error) {
    console.error('Failed to toggle notification preference:', error);
    throw error;
  }
};

/**
 * Get notification preference from server
 */
export const getNotificationPreferenceFromServer = async (): Promise<boolean> => {
  try {
    const response = await apiClient.get('/notifications/preferences/');
    return response.data.notifications_enabled;
  } catch (error) {
    console.error('Error getting notification preference from server:', error);
    throw error;
  }
};

export const syncNotificationPreferenceFromServer = async (): Promise<boolean> => {
  try {
    const serverPreference = await getNotificationPreferenceFromServer();
    await setNotificationPreference(serverPreference);
    return serverPreference;
  } catch (error) {
    return await getNotificationPreference();
  }
};
