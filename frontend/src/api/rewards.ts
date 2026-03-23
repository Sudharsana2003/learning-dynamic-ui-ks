import apiClient from 'api/apiClient';
import type { AxiosRequestConfig } from 'axios';

export const getRewardHistory = async (page = 1, pageSize = 20, config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get(`/rewards/history/?page=${page}&page_size=${pageSize}`, config);
  } catch (error: any) {
    console.error('Error fetching reward history:', error);
    throw error;
  }
};

export const getAvailableRewards = async (config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get('/rewards/available/', config);
  } catch (error: any) {
    console.error('Error fetching available rewards:', error);
    throw error;
  }
};

export const claimReward = async (taskType: string) => {
  try {
    return await apiClient.post('/rewards/claim/', { task_type: taskType });
  } catch (error: any) {
    console.error('Error claiming reward:', error);
    throw error;
  }
};

export const getReferralStats = async (config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get('/rewards/referrals/stats/', config);
  } catch (error: any) {
    console.error('Error fetching referral stats:', error);
    throw error;
  }
};
