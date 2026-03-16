import Constants from 'expo-constants';

export const ENV = {
  PRODUCTION: 'production',
  STAGING: 'staging',
  DEVELOPMENT: 'development',
} as const;

export type Environment = (typeof ENV)[keyof typeof ENV];

// --- Read from .env ---
const CURRENT_ENV = (process.env.EXPO_PUBLIC_ENV ?? ENV.DEVELOPMENT) as Environment;

const RAW = {
  DEV: process.env.EXPO_PUBLIC_API_URL_DEV,
  STAGING: process.env.EXPO_PUBLIC_API_URL_STAGING,
  PROD: process.env.EXPO_PUBLIC_API_URL_PROD,
  DEV_AUTODETECT: process.env.EXPO_PUBLIC_DEV_API_AUTODETECT,
};

// --- Dev auto-detect helper ---
const getLocalApiBaseUrl = () => {
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    return `http://${host}:8000`;
  }
  return RAW.DEV ?? 'http://127.0.0.1:8000';
};

// --- Decide URL based on ENV ---
let API_BASE_URL: string;

switch (CURRENT_ENV) {
  case ENV.PRODUCTION:
    API_BASE_URL = RAW.PROD!;
    break;
  case ENV.STAGING:
    API_BASE_URL = RAW.STAGING!;
    break;
  case ENV.DEVELOPMENT:
  default:
    API_BASE_URL = RAW.DEV_AUTODETECT?.toLowerCase() === 'true' ? getLocalApiBaseUrl() : RAW.DEV!;
    break;
}

export function getApiBaseUrlForEnv(env: 'local' | 'staging' | 'production'): string {
  switch (env) {
    case 'local':
      return API_BASE_URL;
    case 'production':
      return RAW.PROD || 'https://kadhaishortsprod-endpoint-dghvbqcse5fgcfdh.z03.azurefd.net';
    case 'staging':
      return RAW.STAGING || 'https://kadhaishortstest.azurewebsites.net';
    default:
      return RAW.PROD || 'https://kadhaishortsprod-endpoint-dghvbqcse5fgcfdh.z03.azurefd.net';
  }
}

export { CURRENT_ENV, API_BASE_URL };
