import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useErrorHandling } from '../hooks/useErrorHandling';
import GlobalText from '../components/common/GlobalText';
import BackButton from '../components/StyledBackButton';
import ConsumptionRecordCard from '../components/consumption/ConsumptionRecordCard';
import EmptySelectionState from '../components/common/EmptySelectionState';
import { ConsumptionRecord } from '../types/types';
import { scaleFontSize, scaleSize } from '../utils/responsiveUtils';
import { typography } from '../theme/typography';
import { trackScreenView, trackEvent } from '../services/posthog';
import { ThemeColors } from '../theme/colors';
import { profileCacheService } from '../services/cache';
import { useCacheScope } from '../hooks/useCacheScope';
import { useCacheRefreshEvents } from '../hooks/useCacheRefreshEvents';

const ConsumptionRecordsScreen = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const scope = useCacheScope();
  const { handleError, hasError, error } = useErrorHandling('ConsumptionRecordsScreen');

  const [records, setRecords] = useState<ConsumptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const fetchRecords = useCallback(
    async (forceRefresh = false) => {
      try {
        if (forceRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        // Fetch from cache service with ETag support
        const result = await profileCacheService.fetchConsumptionRecords(scope, forceRefresh);

        setRecords(result.data || []);
        setFromCache(result.fromCache);

        await trackEvent('consumption_records_loaded', {
          record_count: result.data?.length || 0,
          from_cache: result.fromCache,
          cache_state: result.state,
          not_modified: result.notModified || false,
        });
      } catch (err) {
        console.error('Error fetching consumption records:', err);
        handleError(err as Error, 'Failed to fetch consumption records');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [scope, handleError]
  );

  useEffect(() => {
    fetchRecords();
  }, []);

  useEffect(() => {
    const track = async () => {
      await trackScreenView('ConsumptionRecords', {
        record_count: records.length,
        from_cache: fromCache,
      });
    };
    if (!loading) {
      track().catch(console.error);
    }
  }, [loading, records.length, fromCache]);

  // Auto-refresh when screen gains focus or app returns to foreground (if stale)
  useCacheRefreshEvents({
    isFocused,
    isStale: () => profileCacheService.isConsumptionStale(scope),
    onRefresh: () => fetchRecords(true),
  });

  const handleRefresh = useCallback(() => {
    fetchRecords(true);
  }, [fetchRecords]);

  const handleRecordPress = useCallback(
    async (record: ConsumptionRecord) => {
      try {
        await trackEvent('consumption_record_tapped', {
          episode_id: record.episode_id,
          show_id: record.show_id,
          coins_spent: record.coins_spent,
        });

        (navigation as any).navigate('VideoFeedScreen', {
          showId: record.show_id,
          episodeId: record.episode_id,
        });
      } catch (error) {
        console.error('Error tracking consumption record tap:', error);
        (navigation as any).navigate('VideoFeedScreen', {
          showId: record.show_id,
          episodeId: record.episode_id,
        });
      }
    },
    [navigation]
  );

  const renderItem = useCallback(
    ({ item }: { item: ConsumptionRecord }) => (
      <ConsumptionRecordCard record={item} onPress={() => handleRecordPress(item)} />
    ),
    [handleRecordPress]
  );

  const renderEmpty = useCallback(() => {
    if (loading) {
      return null;
    }

    return (
      <View style={styles.emptyContainer}>
        <EmptySelectionState message={t('consumption_records.empty_message')} />
      </View>
    );
  }, [loading, styles.emptyContainer, t]);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  if (hasError) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <View style={styles.header}>
          <BackButton onPress={handleGoBack} color={colors.text.primary} />
          <GlobalText style={styles.headerTitle}>{t('consumption_records.title')}</GlobalText>
        </View>
        <View style={styles.errorContainer}>
          <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
            {t('consumption_records.error_title')}
          </GlobalText>
          <GlobalText style={[typography.bodyText, { color: colors.text.secondary }]}>
            {t('consumption_records.error_message')}
          </GlobalText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={handleGoBack} color={colors.text.primary} />
        <GlobalText style={styles.headerTitle}>{t('consumption_records.title')}</GlobalText>
      </View>
      {loading && records.length === 0 ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.ui.accent} />
        </View>
      ) : (
        <FlatList
          data={records}
          renderItem={renderItem}
          keyExtractor={(item) => item.id.toString()}
          ListEmptyComponent={renderEmpty}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.ui.accent}
              colors={[colors.ui.accent]}
            />
          }
          showsVerticalScrollIndicator={false}
          contentContainerStyle={
            records.length === 0 ? styles.emptyListContent : styles.listContent
          }
        />
      )}
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-start',
      paddingHorizontal: scaleSize(16),
      paddingVertical: scaleSize(16),
    },
    headerTitle: {
      fontSize: scaleFontSize(20),
      color: colors.text.primary,
      marginLeft: scaleSize(12),
    },
    listContent: {
      padding: scaleSize(16),
      paddingBottom: scaleSize(32),
    },
    emptyListContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: scaleSize(40),
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: scaleSize(40),
    },
  });

export default ConsumptionRecordsScreen;
