/**
 * Translation Service with 3-tier caching architecture.
 *
 * Caching Strategy:
 * 1. Runtime Cache (i18next in-memory)
 * 2. Persistent Cache (AsyncStorage with ETag validation)
 * 3. Bundled Fallback (shipped with app)
 * 4. Network Fetch (backend API)
 *
 * Features:
 * - ETag-based conditional requests (saves bandwidth)
 * - Offline-first architecture
 * - Automatic cache invalidation
 * - Graceful fallback chains
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../../config/apiConfig';

export interface TranslationCache {
  data: Record<string, any>;
  etag: string;
  timestamp: number;
}

export interface TranslationMetadata {
  code: string;
  name: string;
  native_name: string;
  last_modified: string;
  size: number;
  size_kb: number;
}

export interface LanguageListResponse {
  languages: TranslationMetadata[];
  total: number;
  default: string;
  supported_codes: string[];
}

export class TranslationService {
  private baseUrl: string;
  private cachePrefix = 'kadhai_translation_';
  private cacheTTL = 7 * 24 * 60 * 60 * 1000; // 7 days (translations don't change often)

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || API_BASE_URL.replace(/\/$/, '');
  }

  /**
   * Fetches translation for a specific language with caching.
   *
   * Process:
   * 1. Check persistent cache for ETag
   * 2. Make conditional request to backend (If-None-Match)
   * 3. If 304, use cached data (saves bandwidth)
   * 4. If 200, cache new data and return
   * 5. On error, fallback to cached data if available
   *
   * @param languageCode - Language code (en, ta, te, kn, ml)
   * @returns Translation data object
   */
  async fetchTranslation(languageCode: string): Promise<Record<string, any>> {
    const cached = await this.getCachedTranslation(languageCode);

    const headers: HeadersInit = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip', // Enable compression
    };

    // Use ETag for conditional requests (bandwidth optimization)
    if (cached?.etag) {
      headers['If-None-Match'] = cached.etag;
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/translations/${languageCode}.json`, {
        headers,
        method: 'GET',
      });

      // Server says "nothing changed" - use cached data (304 Not Modified)
      if (response.status === 304 && cached) {
        console.log(`✅ Translation cache valid for ${languageCode} (304)`);
        return cached.data;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      // Parse fresh data
      const data = await response.json();
      const etag = response.headers.get('etag') || '';

      // Cache the new data
      await this.setCachedTranslation(languageCode, data, etag);

      console.log(`✅ Loaded fresh translation for ${languageCode} from backend`);
      return data;
    } catch (error) {
      console.warn(`⚠️ Failed to fetch translation for ${languageCode}:`, error);

      // Fallback to cached data if available
      if (cached) {
        console.log(`📦 Using cached translation for ${languageCode}`);
        return cached.data;
      }

      // Re-throw error if no cache available
      throw error;
    }
  }

  /**
   * Gets cached translation from AsyncStorage.
   *
   * @param languageCode - Language code
   * @returns Cached translation data or null
   */
  private async getCachedTranslation(languageCode: string): Promise<TranslationCache | null> {
    try {
      const cached = await AsyncStorage.getItem(`${this.cachePrefix}${languageCode}`);

      if (!cached) {
        return null;
      }

      const cacheData: TranslationCache = JSON.parse(cached);

      // Check if cache is still valid (7 days TTL)
      const age = Date.now() - cacheData.timestamp;
      if (age > this.cacheTTL) {
        console.log(
          `⏰ Cache expired for ${languageCode} (${Math.round(age / 86400000)} days old)`
        );
        return null; // Cache expired
      }

      return cacheData;
    } catch (error) {
      console.warn(`⚠️ Failed to read cache for ${languageCode}:`, error);
      return null;
    }
  }

  /**
   * Saves translation to AsyncStorage cache.
   *
   * @param languageCode - Language code
   * @param data - Translation data
   * @param etag - ETag value from server
   */
  private async setCachedTranslation(
    languageCode: string,
    data: Record<string, any>,
    etag: string
  ): Promise<void> {
    try {
      const cacheData: TranslationCache = {
        data,
        etag,
        timestamp: Date.now(),
      };

      await AsyncStorage.setItem(`${this.cachePrefix}${languageCode}`, JSON.stringify(cacheData));

      console.log(`💾 Cached translation for ${languageCode}`);
    } catch (error) {
      console.warn(`⚠️ Failed to cache translation for ${languageCode}:`, error);
    }
  }

  /**
   * Clears translation cache for specific language or all languages.
   *
   * @param languageCode - Optional language code (clears all if not provided)
   */
  async clearCache(languageCode?: string): Promise<void> {
    try {
      if (languageCode) {
        await AsyncStorage.removeItem(`${this.cachePrefix}${languageCode}`);
        console.log(`🗑️ Cleared cache for ${languageCode}`);
      } else {
        const keys = await AsyncStorage.getAllKeys();
        const translationKeys = keys.filter((key) => key.startsWith(this.cachePrefix));
        await AsyncStorage.multiRemove(translationKeys);
        console.log(`🗑️ Cleared all translation caches (${translationKeys.length} items)`);
      }
    } catch (error) {
      console.error('Failed to clear translation cache:', error);
    }
  }

  /**
   * Gets list of available languages from backend.
   *
   * @returns Language metadata list
   */
  async getAvailableLanguages(): Promise<LanguageListResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/translations/`, {
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to fetch available languages:', error);

      // Fallback to hardcoded list
      return {
        languages: [
          {
            code: 'en',
            name: 'English',
            native_name: 'English',
            last_modified: '',
            size: 0,
            size_kb: 0,
          },
          {
            code: 'ta',
            name: 'Tamil',
            native_name: 'தமிழ்',
            last_modified: '',
            size: 0,
            size_kb: 0,
          },
          {
            code: 'te',
            name: 'Telugu',
            native_name: 'తెలుగు',
            last_modified: '',
            size: 0,
            size_kb: 0,
          },
          {
            code: 'kn',
            name: 'Kannada',
            native_name: 'ಕನ್ನಡ',
            last_modified: '',
            size: 0,
            size_kb: 0,
          },
          {
            code: 'ml',
            name: 'Malayalam',
            native_name: 'മലയാളം',
            last_modified: '',
            size: 0,
            size_kb: 0,
          },
        ],
        total: 5,
        default: 'en',
        supported_codes: ['en', 'ta', 'te', 'kn', 'ml'],
      };
    }
  }

  /**
   * Checks cache status for all languages.
   *
   * @returns Map of language codes to cache status
   */
  async getCacheStatus(): Promise<
    Record<string, { cached: boolean; age?: number; etag?: string }>
  > {
    const status: Record<string, { cached: boolean; age?: number; etag?: string }> = {};
    const supportedLanguages = ['en', 'ta', 'te', 'kn', 'ml'];

    for (const lang of supportedLanguages) {
      const cached = await this.getCachedTranslation(lang);
      if (cached) {
        status[lang] = {
          cached: true,
          age: Date.now() - cached.timestamp,
          etag: cached.etag,
        };
      } else {
        status[lang] = {
          cached: false,
        };
      }
    }

    return status;
  }
}

// Export singleton instance
export const translationService = new TranslationService();
