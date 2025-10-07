import { useState, useCallback } from "react";
import { checkNetworkConnectivity, NetworkCheckResult } from "../services/networkService";

export interface UseNetworkCheckResult {
  isChecking: boolean;
  networkError: string | null;
  isConnected: boolean | null;
  checkNetwork: (timeout?: number) => Promise<boolean>;
  resetNetworkState: () => void;
}

/**
 * Custom hook for checking network connectivity using the ping pong API
 */
export const useNetworkCheck = (): UseNetworkCheckResult => {
  const [isChecking, setIsChecking] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean | null>(null);

  const checkNetwork = useCallback(async (timeout?: number): Promise<boolean> => {
    setIsChecking(true);
    setNetworkError(null);

    try {
      const result: NetworkCheckResult = await checkNetworkConnectivity(timeout);
      
      setIsConnected(result.isConnected);
      
      if (!result.isConnected) {
        setNetworkError(result.error || "Network connection failed");
      }
      
      return result.isConnected;
    } catch (error: any) {
      console.error("Network check error:", error);
      setIsConnected(false);
      setNetworkError("Unexpected error occurred");
      return false;
    } finally {
      setIsChecking(false);
    }
  }, []);

  const resetNetworkState = useCallback(() => {
    setIsChecking(false);
    setNetworkError(null);
    setIsConnected(null);
  }, []);

  return {
    isChecking,
    networkError,
    isConnected,
    checkNetwork,
    resetNetworkState,
  };
};