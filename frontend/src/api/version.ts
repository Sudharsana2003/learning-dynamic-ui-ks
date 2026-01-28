/**
 * App Version API Module
 *
 * Handles version checking against the backend to determine if the user
 * needs to update their app.
 */

import apiClient from './apiClient';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export interface VersionCheckResponse {
  needs_update: boolean;
  update_type: 'none' | 'dismissable' | 'force';
  latest_version: string;
  current_version: string;
  platform: string;
}

/**
 * Check if the current app version requires an update.
 *
 * @returns Promise with version check result
 */
export const checkAppVersion = async (): Promise<VersionCheckResponse> => {
  const appVersion = Constants.expoConfig?.version || '0.0.0';
  const platform = Platform.OS; // 'ios' or 'android'

  const response = await apiClient.post<VersionCheckResponse>('/user/version/check/', {
    app_version: appVersion,
    platform: platform,
  });

  return response.data;
};
