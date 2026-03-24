import apiClient from 'api/apiClient';
import type { AxiosRequestConfig } from 'axios';

export const getUserProfile = (config?: AxiosRequestConfig) =>
  apiClient.get('/user/profile/', config);

export const updateUserProfile = (profileData: {
  full_name?: string;
  image?: string;
  date_of_birth?: string;
}) => apiClient.patch('/user/profile/update/', profileData);

export const updateThemePreference = (theme: 'system' | 'light' | 'dark') =>
  apiClient.patch('/user/update_theme/', { theme_preference: theme });

export const deleteUserAccount = () => apiClient.delete('/user/delete_account/');
