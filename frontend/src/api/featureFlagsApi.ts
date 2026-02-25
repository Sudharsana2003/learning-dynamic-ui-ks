import apiClient from './apiClient';
import { FeatureFlagsResponse } from '@/types/featureFlags';

export const featureFlagsApi = {
  async getFeatureFlags(flagKeys: string[]): Promise<FeatureFlagsResponse> {
    const params = new URLSearchParams();
    flagKeys.forEach((key) => params.append('features[]', key));

    const response = await apiClient.get(`/feature-flags/?${params.toString()}`);

    return response.data;
  },

  async getFeatureFlag(flagKey: string): Promise<FeatureFlagsResponse> {
    return this.getFeatureFlags([flagKey]);
  },
};
