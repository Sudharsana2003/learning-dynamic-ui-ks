import axios from "axios";
import { API_BASE_URL } from "../config/apiConfig";

// Create a separate axios instance for network checking without auth interceptors
const networkClient = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  timeout: 8000, // 8 seconds timeout for network check
  headers: {
    "Content-Type": "application/json",
  },
});

export interface NetworkCheckResult {
  isConnected: boolean;
  error?: string;
}

/**
 * Check network connectivity by calling the ping pong API
 * @returns Promise<NetworkCheckResult>
 */
export const checkNetworkConnectivity = async (): Promise<NetworkCheckResult> => {
  try {
    const response = await networkClient.get("/ping/");
    
    // Check if response is successful and contains expected ping pong response
    if (response.status === 200 && response.data?.message === "pong") {
      return { isConnected: true };
    } else {
      return { 
        isConnected: false, 
        error: "Invalid response from server" 
      };
    }
  } catch (error: any) {
    console.error("Network connectivity check failed:", error);
    
    // Determine error type
    let errorMessage = "Network connection failed";
    
    if (error.code === "ENOTFOUND" || error.code === "ENETUNREACH") {
      errorMessage = "No internet connection";
    } else if (error.code === "ETIMEDOUT") {
      errorMessage = "Connection timeout";
    } else if (error.response?.status) {
      errorMessage = `Server error: ${error.response.status}`;
    }
    
    return { 
      isConnected: false, 
      error: errorMessage 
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
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  
  return { isConnected: false, error: "Max retries exceeded" };
};