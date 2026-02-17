/**
 * Feature Flag Service
 *
 * Manages app configuration and feature flags.
 */

import apiClient from '../api/apiClient';

interface AppConfig {
  features: {
    coin_system_enabled: boolean;
  };
  version: string;
}

class FeatureFlagService {
  private fetchPromise: Promise<AppConfig> | null = null;

  async getConfig(): Promise<AppConfig> {
    // Deduplicate concurrent requests
    if (this.fetchPromise) {
      return this.fetchPromise;
    }

    this.fetchPromise = this.fetchConfig();
    const config = await this.fetchPromise;
    this.fetchPromise = null;
    return config;
  }

  private async fetchConfig(): Promise<AppConfig> {
    try {
      const response = await apiClient.get('/config/');
      const config: AppConfig = response.data;
      return config;
    } catch (error) {
      console.error('[FeatureFlags] Failed to fetch config:', error);
      console.warn('[FeatureFlags] Falling back to coin_system_enabled: false');
      return {
        features: { coin_system_enabled: false },
        version: '1.0.0',
      };
    }
  }

  async isCoinSystemEnabled(): Promise<boolean> {
    const config = await this.getConfig();
    return config.features.coin_system_enabled;
  }

  async refreshConfig(): Promise<void> {
    await this.getConfig();
  }
}

export default new FeatureFlagService();
