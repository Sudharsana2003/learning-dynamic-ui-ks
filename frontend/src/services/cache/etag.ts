/**
 * Purpose: Shared helper to build Axios config for conditional ETag requests.
 */
import type { AxiosRequestConfig } from 'axios';

export const buildEtagConfig = (etag?: string): AxiosRequestConfig => ({
  headers: etag ? { 'If-None-Match': etag } : undefined,
  validateStatus: (status) => status === 200 || status === 304,
});
