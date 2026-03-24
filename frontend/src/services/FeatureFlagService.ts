/**
 * Feature Flag Service
 *
 * Manages feature flags using the existing /api/feature-flags/ endpoint.
 */

import apiClient from '../api/apiClient';

interface FeatureFlagConfig {
  enabled: boolean;
  scope: string;
  allow_posthog_override: boolean;
}

interface FeatureFlagsResponse {
  [key: string]: FeatureFlagConfig;
}

class FeatureFlagService {
  private cache: FeatureFlagsResponse | null = null;
  private fetchPromise: Promise<FeatureFlagsResponse> | null = null;

  async getFlags(): Promise<FeatureFlagsResponse> {
    if (this.cache) {
      return this.cache;
    }

    // Deduplicate concurrent requests
    if (this.fetchPromise) {
      return this.fetchPromise;
    }

    this.fetchPromise = this.fetchFlags();
    const flags = await this.fetchPromise;
    this.fetchPromise = null;
    return flags;
  }

  private async fetchFlags(): Promise<FeatureFlagsResponse> {
    try {
      const response = await apiClient.get('/feature-flags/', {
        params: {
          'features[]': [
            'enable_coin_system',
            'enable_screenshot_protection',
            'enable_screenrecord_protection',
            'enable_weekend_pass',
            'enable_hd_quality',
            'enable_membership',
            'enable_hold_to_2x_speed',
            'enable_pinch_to_zoom',
            'enable_show_level_unlock',
          ],
        },
      });
      this.cache = response.data;
      return response.data;
    } catch (error) {
      console.error('[FeatureFlags] Failed to fetch flags:', error);
      console.warn('[FeatureFlags] Falling back to default values');
      return {
        enable_coin_system: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_screenshot_protection: {
          enabled: true,
          scope: 'global',
          allow_posthog_override: true,
        },
        enable_screenrecord_protection: {
          enabled: true,
          scope: 'global',
          allow_posthog_override: true,
        },
        enable_weekend_pass: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_hd_quality: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_hold_to_2x_speed: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_membership: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_pinch_to_zoom: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
        enable_show_level_unlock: {
          enabled: false,
          scope: 'global',
          allow_posthog_override: false,
        },
      };
    }
  }

  async isCoinSystemEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_coin_system?.enabled ?? false;
  }

  async isScreenshotProtectionEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_screenshot_protection?.enabled ?? true;
  }

  async isScreenrecordProtectionEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_screenrecord_protection?.enabled ?? true;
  }

  async isWeekendPassEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_weekend_pass?.enabled ?? false;
  }

  async isHdQualityEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_hd_quality?.enabled ?? false;
  }

  async isHoldTo2xSpeedEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_hold_to_2x_speed?.enabled ?? false;
  }

  async isMembershipEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_membership?.enabled ?? false;
  }

  async isPinchToZoomEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_pinch_to_zoom?.enabled ?? false;
  }

  async isShowLevelUnlockEnabled(): Promise<boolean> {
    const flags = await this.getFlags();
    return flags.enable_show_level_unlock?.enabled ?? false;
  }

  async refreshFlags(): Promise<void> {
    this.cache = null;
    await this.getFlags();
  }
}

export default new FeatureFlagService();
