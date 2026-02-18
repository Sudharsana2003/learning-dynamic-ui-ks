/**
 * Cache Debug Panel
 *
 * Purpose: Development-only UI to inspect cache entries, TTL freshness,
 * ETags, sizes, and raw payloads without attaching a debugger.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Modal, ScrollView, Switch } from 'react-native';
import GlobalText from './common/GlobalText';
import { cacheStore } from '../services/cache';

const CACHE_PREFIX = 'ks_cache_v1';
const AUTO_REFRESH_INTERVAL_MS = 5000;

type CacheState = 'fresh' | 'stale' | 'unknown';

interface CacheEntrySummary {
  key: string;
  state: CacheState;
  ageMs: number | null;
  ttlMs: number | null;
  etag?: string;
  version?: number;
  sizeBytes: number;
  raw: string;
}

const formatDuration = (ms: number | null) => {
  if (ms === null || Number.isNaN(ms)) return '-';
  if (ms < 1000) return `${ms}ms`;
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
};

const formatBytes = (bytes: number) => {
  if (bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = Math.round((bytes / Math.pow(k, i)) * 100) / 100;
  return `${value} ${sizes[i]}`;
};

interface CacheDebugPanelProps {
  forceOpen?: boolean;
  hideFloatingButton?: boolean;
}

export const CacheDebugPanel: React.FC<CacheDebugPanelProps> = ({
  forceOpen = false,
  hideFloatingButton = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [entries, setEntries] = useState<CacheEntrySummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Handle external open trigger
  useEffect(() => {
    if (forceOpen) {
      setIsExpanded(true);
    }
  }, [forceOpen]);

  const loadEntries = useCallback(() => {
    setIsLoading(true);
    try {
      const allKeys = cacheStore.getAllKeys();
      const filteredKeys = allKeys.filter((key) => key.startsWith(CACHE_PREFIX));
      if (filteredKeys.length === 0) {
        setEntries([]);
        setLastUpdated(new Date());
        return;
      }

      const now = Date.now();

      const summaries = filteredKeys
        .map((key) => {
          const raw = cacheStore.getRawValue(key);
          if (!raw) return null;
          let parsed: any = null;
          try {
            parsed = JSON.parse(raw);
          } catch (error) {
            parsed = null;
          }

          const ttlMs = typeof parsed?.ttlMs === 'number' ? parsed.ttlMs : null;
          const timestamp = typeof parsed?.timestamp === 'number' ? parsed.timestamp : null;
          const ageMs = timestamp ? now - timestamp : null;
          let state: CacheState = 'unknown';
          if (timestamp !== null && ttlMs !== null && ageMs !== null) {
            state = ageMs > ttlMs ? 'stale' : 'fresh';
          }

          return {
            key,
            state,
            ageMs,
            ttlMs,
            etag: parsed?.etag || '',
            version: parsed?.version,
            sizeBytes: raw.length,
            raw,
          } as CacheEntrySummary;
        })
        .filter((entry): entry is CacheEntrySummary => !!entry)
        .sort((a, b) => a.key.localeCompare(b.key));

      setEntries(summaries);
      setLastUpdated(new Date());
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearCacheEntries = useCallback(() => {
    const keys = entries.map((entry) => entry.key);
    if (keys.length === 0) return;
    for (const key of keys) {
      cacheStore.remove(key);
    }
    loadEntries();
  }, [entries, loadEntries]);

  const clearMemory = useCallback(() => {
    cacheStore.clearMemory();
  }, []);

  useEffect(() => {
    if (!isExpanded) return;
    loadEntries();
  }, [isExpanded, loadEntries]);

  useEffect(() => {
    if (!autoRefresh || !isExpanded) return;
    const interval = setInterval(() => {
      loadEntries();
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [autoRefresh, isExpanded, loadEntries]);

  const stats = useMemo(() => {
    const total = entries.length;
    const fresh = entries.filter((entry) => entry.state === 'fresh').length;
    const stale = entries.filter((entry) => entry.state === 'stale').length;
    const unknown = entries.filter((entry) => entry.state === 'unknown').length;
    const totalBytes = entries.reduce((sum, entry) => sum + entry.sizeBytes, 0);
    return { total, fresh, stale, unknown, totalBytes };
  }, [entries]);

  if (!__DEV__) return null;

  return (
    <View style={styles.container}>
      {!isExpanded && !hideFloatingButton && (
        <TouchableOpacity style={styles.floatingButton} onPress={() => setIsExpanded(true)}>
          <GlobalText style={styles.floatingButtonText}>🧊</GlobalText>
        </TouchableOpacity>
      )}

      <Modal
        visible={isExpanded}
        transparent
        animationType="slide"
        onRequestClose={() => setIsExpanded(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.panel}>
            <View style={styles.header}>
              <GlobalText style={styles.headerTitle}>🧊 Cache Debug</GlobalText>
              <TouchableOpacity onPress={() => setIsExpanded(false)}>
                <GlobalText style={styles.closeButton}>✕</GlobalText>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
              <View style={styles.section}>
                <GlobalText style={styles.sectionTitle}>Overview</GlobalText>
                <GlobalText style={styles.infoText}>Prefix: {CACHE_PREFIX}</GlobalText>
                <GlobalText style={styles.infoText}>Entries: {stats.total}</GlobalText>
                <GlobalText style={styles.infoText}>Fresh: {stats.fresh}</GlobalText>
                <GlobalText style={styles.infoText}>Stale: {stats.stale}</GlobalText>
                <GlobalText style={styles.infoText}>Unknown: {stats.unknown}</GlobalText>
                <GlobalText style={styles.infoText}>
                  Total Size: {formatBytes(stats.totalBytes)}
                </GlobalText>
                <GlobalText style={styles.infoText}>
                  MMKV Size: {formatBytes(cacheStore.getStorageSize())}
                </GlobalText>
                <GlobalText style={styles.infoText}>
                  Last Updated: {lastUpdated ? lastUpdated.toLocaleTimeString() : '-'}
                </GlobalText>
              </View>

              <View style={styles.section}>
                <GlobalText style={styles.sectionTitle}>Controls</GlobalText>
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[
                      styles.button,
                      styles.buttonPrimary,
                      isLoading && styles.buttonDisabled,
                    ]}
                    onPress={loadEntries}
                    disabled={isLoading}
                  >
                    <GlobalText style={styles.buttonText}>
                      {isLoading ? 'Refreshing…' : 'Refresh'}
                    </GlobalText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.button, styles.buttonDanger]}
                    onPress={clearCacheEntries}
                  >
                    <GlobalText style={styles.buttonText}>Clear Cache</GlobalText>
                  </TouchableOpacity>
                </View>

                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.button, styles.buttonSecondary]}
                    onPress={clearMemory}
                  >
                    <GlobalText style={styles.buttonText}>Clear Memory</GlobalText>
                  </TouchableOpacity>
                  <View style={styles.switchRow}>
                    <GlobalText style={styles.infoText}>Auto Refresh</GlobalText>
                    <Switch value={autoRefresh} onValueChange={setAutoRefresh} />
                  </View>
                </View>
              </View>

              <View style={styles.section}>
                <GlobalText style={styles.sectionTitle}>Entries</GlobalText>
                {entries.length === 0 ? (
                  <GlobalText style={styles.infoText}>No cache entries found.</GlobalText>
                ) : (
                  entries.map((entry) => {
                    const isExpandedEntry = expandedKey === entry.key;
                    return (
                      <View key={entry.key} style={styles.entryCard}>
                        <TouchableOpacity
                          style={styles.entryHeader}
                          onPress={() => setExpandedKey(isExpandedEntry ? null : entry.key)}
                        >
                          <View style={styles.entryHeaderText}>
                            <GlobalText style={styles.entryKey}>{entry.key}</GlobalText>
                            <View style={styles.entryMetaRow}>
                              <View
                                style={[
                                  styles.badge,
                                  entry.state === 'fresh'
                                    ? styles.badgeFresh
                                    : entry.state === 'stale'
                                      ? styles.badgeStale
                                      : styles.badgeUnknown,
                                ]}
                              >
                                <GlobalText style={styles.badgeText}>{entry.state}</GlobalText>
                              </View>
                              <GlobalText style={styles.entryMetaText}>
                                Age: {formatDuration(entry.ageMs)}
                              </GlobalText>
                              <GlobalText style={styles.entryMetaText}>
                                TTL: {formatDuration(entry.ttlMs)}
                              </GlobalText>
                            </View>
                          </View>
                          <GlobalText style={styles.expandHint}>
                            {isExpandedEntry ? 'Hide' : 'View'}
                          </GlobalText>
                        </TouchableOpacity>

                        <View style={styles.entryDetails}>
                          <GlobalText style={styles.entryDetailText}>
                            Size: {formatBytes(entry.sizeBytes)}
                          </GlobalText>
                          <GlobalText style={styles.entryDetailText}>
                            ETag: {entry.etag || '-'}
                          </GlobalText>
                          <GlobalText style={styles.entryDetailText}>
                            Version: {entry.version ?? '-'}
                          </GlobalText>
                        </View>

                        {isExpandedEntry && (
                          <View style={styles.entryRaw}>
                            <GlobalText style={styles.entryRawText}>{entry.raw}</GlobalText>
                          </View>
                        )}
                      </View>
                    );
                  })
                )}
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <GlobalText style={styles.footerText}>
                Development Mode Only • Auto-refresh every {AUTO_REFRESH_INTERVAL_MS / 1000}s
              </GlobalText>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 20,
    left: 20,
    zIndex: 9999,
  },
  floatingButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#0f172a',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  floatingButtonText: {
    fontSize: 24,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  panel: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 24,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
  },
  closeButton: {
    fontSize: 24,
    color: '#6b7280',
    paddingHorizontal: 10,
  },
  content: {
    paddingHorizontal: 20,
  },
  contentContainer: {
    paddingBottom: 24,
  },
  section: {
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 10,
  },
  infoText: {
    fontSize: 13,
    color: '#374151',
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  button: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonPrimary: {
    backgroundColor: '#2563eb',
  },
  buttonSecondary: {
    backgroundColor: '#64748b',
  },
  buttonDanger: {
    backgroundColor: '#dc2626',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  entryCard: {
    backgroundColor: '#f9fafb',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  entryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  entryHeaderText: {
    flex: 1,
    paddingRight: 12,
  },
  entryKey: {
    fontSize: 12,
    color: '#111827',
    marginBottom: 6,
  },
  entryMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  entryMetaText: {
    fontSize: 11,
    color: '#4b5563',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeFresh: {
    backgroundColor: '#dcfce7',
  },
  badgeStale: {
    backgroundColor: '#fee2e2',
  },
  badgeUnknown: {
    backgroundColor: '#e5e7eb',
  },
  badgeText: {
    fontSize: 10,
    color: '#111827',
  },
  expandHint: {
    fontSize: 12,
    color: '#2563eb',
  },
  entryDetails: {
    marginTop: 8,
  },
  entryDetailText: {
    fontSize: 11,
    color: '#4b5563',
  },
  entryRaw: {
    marginTop: 10,
    backgroundColor: '#111827',
    padding: 10,
    borderRadius: 8,
  },
  entryRawText: {
    fontSize: 10,
    color: '#e5e7eb',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  footerText: {
    fontSize: 11,
    color: '#6b7280',
  },
});

export default CacheDebugPanel;
