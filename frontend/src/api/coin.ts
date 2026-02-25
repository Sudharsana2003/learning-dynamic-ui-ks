import apiClient from 'api/apiClient';
import type { AxiosRequestConfig } from 'axios';

// Get user's current coin balance
export const getCoinBalance = async (config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get('/coins/account/balance/', config);
  } catch (error: any) {
    if (error.response?.data?.code === 'coin_system_disabled') {
      throw new Error('COIN_SYSTEM_DISABLED');
    }
    throw error;
  }
};

// Get user's coin transaction history
export const getCoinTransactions = async (config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get('/coins/account/transactions/', config);
  } catch (error: any) {
    if (error.response?.data?.code === 'coin_system_disabled') {
      throw new Error('COIN_SYSTEM_DISABLED');
    }
    throw error;
  }
};

// User: Spend coins to unlock an episode. Returns stream_data for immediate playback.
export const spendCoins = async (episode_id: number, coin_cost: number, language_code?: string) => {
  try {
    const response = await apiClient.post('/coins/account/user_spend_coins/', {
      episode_id,
      amount: coin_cost,
      language_code: language_code || undefined,
    });
    return response;
  } catch (error: any) {
    // Check for coin system disabled error
    if (error.response?.data?.code === 'coin_system_disabled') {
      throw new Error('COIN_SYSTEM_DISABLED');
    }
    throw error;
  }
};

// User: Add coins to own account
export const addCoins = (amount: number, description?: string) =>
  apiClient.post('/coins/account/add_coins/', { amount, description });

// Admin: Adjust user coin balance
export const adminUpdateBalance = (
  user_id: number,
  amount: number,
  description: string,
  transaction_type: string
) =>
  apiClient.post('/coins/account/admin_update/', {
    user_id,
    amount,
    description,
    transaction_type,
  });

export const getConsumptionRecords = async (config?: AxiosRequestConfig) => {
  try {
    return await apiClient.get('/coins/account/consumption-records/', config);
  } catch (error: any) {
    if (error.response?.data?.code === 'coin_system_disabled') {
      throw new Error('COIN_SYSTEM_DISABLED');
    }
    throw error;
  }
};
