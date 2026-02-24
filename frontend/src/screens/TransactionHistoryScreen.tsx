import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import GlobalText from '../components/common/GlobalText';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { useNavigation } from '@react-navigation/native';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';
import { trackScreenView, trackEvent } from '../services/posthog';
import { useErrorHandling } from '../hooks/useErrorHandling';
import NetworkErrorFallback from '../components/NetworkErrorFallback';
import BackButton from '../components/StyledBackButton';
import { profileCacheService } from '../services/cache';
import { useCacheScope } from '../hooks/useCacheScope';
import { useCacheRefreshEvents } from '../hooks/useCacheRefreshEvents';

interface Transaction {
  order_id: string;
  package_name: string;
  amount: string;
  currency: string;
  coins_granted: number;
  status: string;
  created_at: string;
  completed_at: string | null;
}

const TransactionHistoryScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useIsFocused();
  const scope = useCacheScope();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const { handleError, error, hasError } = useErrorHandling('TransactionHistoryScreen');

  const fetchTransactions = useCallback(
    async (forceRefresh = false) => {
      try {
        if (forceRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        // Fetch from cache service with ETag support
        const result = await profileCacheService.fetchTransactions(scope, forceRefresh);

        setTransactions(result.data || []);
        setFromCache(result.fromCache);

        await trackEvent('transaction_history_loaded', {
          transaction_count: result.data?.length || 0,
          from_cache: result.fromCache,
          cache_state: result.state,
          not_modified: result.notModified || false,
          platform: Platform.OS,
        });
      } catch (err: any) {
        handleError(err, 'Failed to fetch transaction history');
        await trackEvent('transaction_history_error', {
          error_message: err?.message || 'Unknown error',
          platform: Platform.OS,
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [scope, handleError]
  );

  useEffect(() => {
    const init = async () => {
      await trackScreenView('TransactionHistory', {
        platform: Platform.OS,
      });
      await fetchTransactions();
    };
    init();
  }, []);

  // Auto-refresh when screen gains focus or app returns to foreground (if stale)
  useCacheRefreshEvents({
    isFocused,
    isStale: () => profileCacheService.isTransactionsStale(scope),
    onRefresh: () => fetchTransactions(true),
  });

  const handleRefresh = useCallback(() => {
    fetchTransactions(true);
  }, [fetchTransactions]);

  const handleBackPress = () => {
    navigation.goBack();
  };

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    } catch {
      return dateString;
    }
  };

  const formatAmount = (amount: string, currency: string) => {
    const currencySymbol = currency === 'INR' ? '₹' : '$';
    return `${currencySymbol}${amount}`;
  };

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const renderTransaction = ({ item }: { item: Transaction }) => (
    <View style={styles.transactionCard}>
      <View style={styles.transactionLeft}>
        <GlobalText style={[typography.bodyText, styles.transactionDescription]}>
          {item.package_name}
        </GlobalText>
        <GlobalText style={[typography.smallText, styles.transactionDate]}>
          {formatDate(item.created_at)}
        </GlobalText>
      </View>
      <View style={styles.transactionRight}>
        <GlobalText style={[typography.bodyText, styles.transactionAmount]}>
          {formatAmount(item.amount, item.currency)}
        </GlobalText>
      </View>
    </View>
  );

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <GlobalText style={[typography.bodyText, styles.emptyText]}>
        {t('profile_screen.no_transactions')}
      </GlobalText>
    </View>
  );

  if (hasError && error && !loading) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right']}>
        <View style={styles.header}>
          <BackButton
            onPress={handleGoBack}
            color={colors.text.primary}
            label={t('consumption_records.title')}
            labelStyle={typography.heading1}
          />
        </View>
        <NetworkErrorFallback
          error={error}
          onRetry={() => fetchTransactions()}
          isRetrying={loading}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={handleBackPress} color={colors.icon.primary} />
        <GlobalText style={styles.headerTitle}>
          {t('profile_screen.transaction_history')}
        </GlobalText>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      ) : (
        <FlatList
          data={transactions}
          renderItem={renderTransaction}
          keyExtractor={(item) => item.order_id}
          contentContainerStyle={styles.listContainer}
          ListEmptyComponent={renderEmptyState}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.text.primary}
              colors={[colors.text.primary]}
            />
          }
          showsVerticalScrollIndicator={false}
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
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    listContainer: {
      padding: scaleSize(16),
      paddingBottom: scaleSize(32),
    },
    transactionCard: {
      backgroundColor: colors.background.card,
      borderRadius: scaleSize(12),
      padding: scaleSize(16),
      marginBottom: scaleSize(12),
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    transactionLeft: {
      flex: 1,
      marginRight: scaleSize(16),
    },
    transactionRight: {
      alignItems: 'flex-end',
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: scaleSize(60),
    },
    headerTitle: {
      fontSize: scaleFontSize(20),
      fontWeight: '500',
      color: colors.text.primary,
      marginLeft: scaleSize(12),
    },
    transactionDescription: {
      color: colors.text.primary,
    },
    transactionDate: {
      color: colors.text.secondary,
      marginTop: scaleSize(4),
    },
    transactionAmount: {
      color: colors.text.secondary,
    },
    emptyText: {
      color: colors.text.secondary,
    },
  });

export default TransactionHistoryScreen;
