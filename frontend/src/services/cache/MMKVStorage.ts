/**
 * MMKV Storage Adapter
 *
 * Dedicated MMKV instance for cache storage with Expo Go fallback.
 * No encryption to avoid data loss after backgrounding (mrousavy/react-native-mmkv#903).
 */

interface MMKVInterface {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
  getAllKeys(): string[];
  clearAll(): void;
  trim(): void;
  get size(): number;
  contains(key: string): boolean;
}

/** In-memory fallback for Expo Go where NitroModules are unavailable. */
function createMemoryFallback(): MMKVInterface {
  const store = new Map<string, string>();
  return {
    getString: (key: string) => store.get(key),
    set: (key: string, value: string) => {
      store.set(key, value);
    },
    delete: (key: string) => {
      store.delete(key);
    },
    getAllKeys: () => Array.from(store.keys()),
    clearAll: () => {
      store.clear();
    },
    trim: () => {},
    get size() {
      let total = 0;
      store.forEach((v) => {
        total += v.length;
      });
      return total;
    },
    contains: (key: string) => store.has(key),
  };
}

let mmkvCache: MMKVInterface;

try {
  // NitroModules throws at import time in Expo Go — catch and fall back
  const { MMKV } = require('react-native-mmkv');
  mmkvCache = new MMKV({ id: 'ks-cache' });
} catch {
  console.warn('[MMKVStorage] MMKV unavailable (Expo Go?), using in-memory fallback');
  mmkvCache = createMemoryFallback();
}

export { mmkvCache };
export type { MMKVInterface };
