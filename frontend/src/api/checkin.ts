import apiClient from './apiClient';
import type { AxiosRequestConfig } from 'axios';
import type { CheckInStatusData, CheckInResponse, RewardConfig } from '@/types/checkin';

export const getCheckInStatus = async (config?: AxiosRequestConfig) => {
  return await apiClient.get<{ success: boolean; data: CheckInStatusData }>(
    '/daily-checkin/status/',
    config
  );
};

export const performCheckIn = async (config?: AxiosRequestConfig) => {
  return await apiClient.post<{
    success: boolean;
    message: string;
    data: CheckInResponse;
  }>('/daily-checkin/checkin/', {}, config);
};

export const getRewardConfig = async (config?: AxiosRequestConfig) => {
  return await apiClient.get<{ success: boolean; data: { rewards: RewardConfig } }>(
    '/daily-checkin/rewards/',
    config
  );
};
