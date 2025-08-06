export const ENV = {
  PRODUCTION: "production",
  STAGING: "staging",
  DEVELOPMENT: "development",
} as const;

export type Environment = typeof ENV[keyof typeof ENV];

// Change this to switch environment
export const CURRENT_ENV: Environment = ENV.DEVELOPMENT;

// Define base URLs for each environment
const API_BASE_URLS: Record<Environment, string> = {
  [ENV.PRODUCTION]: "https://api.kadhaishorts.com",
  [ENV.STAGING]: "https://staging.kadhaishorts.com",
  [ENV.DEVELOPMENT]: "http://192.168.0.178:8000",
};

export const API_BASE_URL = API_BASE_URLS[CURRENT_ENV];
