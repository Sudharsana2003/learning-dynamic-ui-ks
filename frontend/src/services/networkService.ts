import axios from 'axios';
import { API_BASE_URL, getApiBaseUrlForEnv } from '../config/apiConfig';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Create a separate axios instance for network checking without auth interceptors
const networkClient = axios.create({
  baseURL: `${API_BASE_URL.replace(/\/$/, '')}/api`, // Remove trailing slash to prevent double slashes
  timeout: 5000, // 5 seconds timeout for network check
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Update networkClient base URL to match the saved environment.
 * Called before the first ping so we hit the correct backend.
 */
const ensureNetworkClientEnv = async () => {
  try {
    const envKey = __DEV__ ? 'KS_BACKEND_ENVIRONMENT_DEV' : 'KS_BACKEND_ENVIRONMENT';
    const savedEnv = await AsyncStorage.getItem(envKey);
    if (savedEnv === 'local' || savedEnv === 'staging' || savedEnv === 'production') {
      const url = getApiBaseUrlForEnv(savedEnv);
      networkClient.defaults.baseURL = `${url.replace(/\/$/, '')}/api`;
    }
  } catch {
    // Fall back to default URL
  }
};

export interface NetworkCheckResult {
  isConnected: boolean;
  error?: string;
}

/**
 * Check network connectivity by calling the ping pong API
 * @param timeout Optional timeout in milliseconds (default: 5000)
 * @returns Promise<NetworkCheckResult>
 */
export const checkNetworkConnectivity = async (
  timeout: number = 5000
): Promise<NetworkCheckResult> => {
  try {
    // Ensure networkClient points to the saved environment (staging/production)
    await ensureNetworkClientEnv();

    console.log(
      `[NetworkService] Attempting to connect to: ${networkClient.defaults.baseURL}/ping/ (timeout: ${timeout}ms)`
    );
    const response = await networkClient.get('/ping/', { timeout });

    console.log(`[NetworkService] Response status: ${response.status}`);
    console.log(`[NetworkService] Response data:`, response.data);

    // Check if response is successful and contains expected ping pong response
    if (response.status === 200 && response.data?.message === 'pong') {
      return { isConnected: true };
    } else {
      return {
        isConnected: false,
        error: 'Invalid response from server',
      };
    }
  } catch (error: any) {
    console.error('Network connectivity check failed:', error);
    console.error('Error details:', {
      code: error.code,
      status: error.response?.status,
      statusText: error.response?.statusText,
      data: error.response?.data,
      url: error.config?.url,
      baseURL: error.config?.baseURL,
    });

    // Determine error type
    let errorMessage = 'Network connection failed';

    if (error.code === 'ENOTFOUND' || error.code === 'ENETUNREACH') {
      errorMessage = 'No internet connection';
    } else if (error.code === 'ETIMEDOUT') {
      errorMessage = 'Connection timeout';
    } else if (error.response?.status === 404) {
      errorMessage = 'API endpoint not found - backend may not be deployed correctly';
    } else if (error.response?.status === 500) {
      errorMessage = 'Server error - backend deployment issue';
    } else if (error.response?.status) {
      errorMessage = `Server error: ${error.response.status}`;
    }

    return {
      isConnected: false,
      error: errorMessage,
    };
  }
};

/**
 * Retry network check with exponential backoff
 * @param maxRetries Maximum number of retries
 * @param initialDelay Initial delay in milliseconds
 * @returns Promise<NetworkCheckResult>
 */
export const checkNetworkWithRetry = async (
  maxRetries: number = 3,
  initialDelay: number = 1000
): Promise<NetworkCheckResult> => {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const result = await checkNetworkConnectivity();

    if (result.isConnected) {
      return result;
    }

    // If this is the last attempt, return the failed result
    if (attempt === maxRetries) {
      return result;
    }

    // Wait before next attempt with exponential backoff
    const delay = initialDelay * Math.pow(2, attempt);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  return { isConnected: false, error: 'Max retries exceeded' };
};
