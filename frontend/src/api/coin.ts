import apiClient from 'api/apiClient';

// Get user's current coin balance
export const getCoinBalance = () => apiClient.get('/coins/account/balance/');

// Get user's coin transaction history
export const getCoinTransactions = () => apiClient.get('/coins/account/transactions/');

// User: Spend coins to unlock an episode
export const spendCoins = (episode_id: number, coin_cost: number) =>
  apiClient.post('/coins/account/user_spend_coins/', {
    episode_id,
    amount: coin_cost,
  });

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

export const getConsumptionRecords = () => apiClient.get('/coins/account/consumption-records/');
