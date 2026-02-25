/**
 * Purpose: Shared helpers for HTTP cache headers (ETag, Cache-Control).
 */
import type { AxiosRequestConfig, AxiosResponse } from 'axios';

export const buildEtagConfig = (etag?: string): AxiosRequestConfig => ({
  headers: etag ? { 'If-None-Match': etag } : undefined,
  validateStatus: (status) => status === 200 || status === 304,
});

/**
 * Read X-Cache-Until header — the absolute epoch ms when the backend cache expires.
 * Set by the backend, passed through by Azure Front Door unchanged.
 * Returns null if the header is absent.
 */
export const parseCacheUntil = (response: AxiosResponse): number | null => {
  const raw = response.headers?.['x-cache-until'];
  if (!raw) return null;

  const value = parseInt(raw, 10);
  return Number.isFinite(value) ? value : null;
};
