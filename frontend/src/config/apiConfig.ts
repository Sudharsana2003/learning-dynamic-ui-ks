import Constants from 'expo-constants';

// --- Raw URLs from .env ---
const RAW = {
  DEV: process.env.EXPO_PUBLIC_API_URL_DEV,
  STAGING: process.env.EXPO_PUBLIC_API_URL_STAGING,
  PROD: process.env.EXPO_PUBLIC_API_URL_PROD,
  DEV_AUTODETECT: process.env.EXPO_PUBLIC_DEV_API_AUTODETECT,
};

// --- Dev auto-detect helper ---
const getLocalApiBaseUrl = () => {
  if (RAW.DEV_AUTODETECT?.toLowerCase() === 'true') {
    const hostUri = Constants.expoConfig?.hostUri;
    if (hostUri) {
      const host = hostUri.split(':')[0];
      return `http://${host}:8000`;
    }
  }
  return RAW.DEV ?? 'http://127.0.0.1:8000';
};

// --- URL resolver (single source of truth) ---
export function getApiBaseUrlForEnv(env: 'local' | 'staging' | 'production'): string {
  switch (env) {
    case 'local':
      return getLocalApiBaseUrl();
    case 'staging':
      return RAW.STAGING || 'https://kadhaishortstest.azurewebsites.net';
    case 'production':
      return RAW.PROD || 'https://kadhaishortsprod-endpoint-dghvbqcse5fgcfdh.z03.azurefd.net';
    default:
      return RAW.PROD || 'https://kadhaishortsprod-endpoint-dghvbqcse5fgcfdh.z03.azurefd.net';
  }
}

// --- Default matches EnvironmentSwitchProvider's DEFAULT_ENV ---
const DEFAULT_ENV: 'local' | 'production' = __DEV__ ? 'local' : 'production';
export const API_BASE_URL = getApiBaseUrlForEnv(DEFAULT_ENV);
