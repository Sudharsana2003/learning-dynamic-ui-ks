export interface FeatureFlagConfig {
  enabled: boolean;
  scope: 'global' | 'demo_only' | 'non_demo';
  allow_posthog_override: boolean;
}

export interface FeatureFlagsResponse {
  [key: string]: FeatureFlagConfig;
}

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsResponse = {
  // Add your feature flags here as you create them
  // Example:
  // app_integrity_strict_mode: {
  //   enabled: true,
  //   scope: 'global',
  //   allow_posthog_override: false,
  // },
};
