import Constants from "expo-constants";

export const ENV = {
  PRODUCTION: "production",
  STAGING: "staging",
  DEVELOPMENT: "development",
} as const;

export type Environment = typeof ENV[keyof typeof ENV];

// Change this to switch environment
export const CURRENT_ENV: Environment = ENV.DEVELOPMENT;

// Auto-detect local IP for development
const getLocalApiBaseUrl = () => {
  const debuggerHost = Constants.expoConfig?.hostUri;
  if (debuggerHost) {
    const host = debuggerHost.split(":")[0]; // Extract IP
    return `http://${host}:8000`; // Local backend port
  }
  return "http://127.0.0.1:8000"; // Fallback
};

// Define base URLs for each environment
const API_BASE_URLS: Record<Environment, string> = {
  [ENV.PRODUCTION]: "https://api.kadhaishorts.com",
  [ENV.STAGING]: "https://staging.kadhaishorts.com",
  [ENV.DEVELOPMENT]: getLocalApiBaseUrl(),
};

export const API_BASE_URL = API_BASE_URLS[CURRENT_ENV];
