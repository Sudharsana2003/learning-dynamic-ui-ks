import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import CoinIcon from '../assets/profilePage/coin.svg';
import EmptyIcon from '../assets/profilePage/empty.svg';
import { UnifiedHistoryItem } from '../types/rewardhistory';
import { getRewardHistory } from '../api/rewards';

const PAGE_SIZE = 20;

const RewardCoinsHistoryScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [unifiedHistory, setUnifiedHistory] = useState<UnifiedHistoryItem[]>([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const { handleError, error, hasError } = useErrorHandling('RewardCoinsHistoryScreen');

  // Prevent duplicate onEndReached calls
  const isLoadingMoreRef = useRef(false);

  const fetchPage = useCallback(
    async (page: number, isRefresh = false) => {
      try {
        const response = await getRewardHistory(page, PAGE_SIZE);
        const data = response.data;

        if (isRefresh || page === 1) {
          setUnifiedHistory(data.history || []);
          setTotalEarned(data.total_earned || 0);
        } else {
          setUnifiedHistory((prev) => [...prev, ...(data.history || [])]);
        }

        setHasNext(data.has_next ?? false);
        setCurrentPage(page);
      } catch (err: any) {
        handleError(err, 'Failed to fetch reward history');
        await trackEvent('reward_history_error', {
          error_message: err?.message || 'Unknown error',
          platform: Platform.OS,
        });
      }
    },
    [handleError]
  );

  useEffect(() => {
    const init = async () => {
      await trackScreenView('RewardCoinsHistory', { platform: Platform.OS });
      setLoading(true);
      await fetchPage(1);
      setLoading(false);
    };
    init();
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    isLoadingMoreRef.current = false;
    await fetchPage(1, true);
    setRefreshing(false);
  }, [fetchPage]);

  const handleLoadMore = useCallback(async () => {
    if (!hasNext || isLoadingMoreRef.current || loadingMore) return;

    isLoadingMoreRef.current = true;
    setLoadingMore(true);
    await fetchPage(currentPage + 1);
    setLoadingMore(false);
    isLoadingMoreRef.current = false;
  }, [hasNext, loadingMore, currentPage, fetchPage]);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const formatDateTime = (dateString: string) => {
    try {
      const date = new Date(dateString);
      const months = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      const day = String(date.getDate()).padStart(2, '0');
      const month = months[date.getMonth()];
      const year = date.getFullYear();
      const displayHours = date.getHours() % 12 || 12;
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const ampm = date.getHours() >= 12 ? 'PM' : 'AM';
      return `${month} ${day}, ${year} • ${String(displayHours).padStart(2, '0')}:${minutes} ${ampm}`;
    } catch {
      return dateString;
    }
  };

  const renderRewardItem = ({ item }: { item: UnifiedHistoryItem }) => (
    <View style={styles.rewardCard}>
      <View style={styles.rewardLeft}>
        <GlobalText style={[typography.bodyText, styles.rewardTitle]}>{item.title}</GlobalText>
        <GlobalText style={[typography.smallText, styles.rewardDate]}>
          {formatDateTime(item.date)}
        </GlobalText>
      </View>
      <View style={styles.rewardRight}>
        <View style={styles.amountRow}>
          <GlobalText style={[typography.bodyText, styles.rewardAmount]}>
            +{item.coins_earned}
          </GlobalText>
          <CoinIcon width={scaleSize(16)} height={scaleSize(16)} style={styles.coinIconSmall} />
        </View>
        <GlobalText style={[typography.smallText, { color: '#4CAF50' }]}>Active</GlobalText>
      </View>
    </View>
  );

  const renderFooter = () => {
    if (!loadingMore) return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color={colors.text.primary} />
      </View>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <EmptyIcon width={scaleSize(146)} height={scaleSize(146)} />
      <GlobalText style={styles.emptyText}>
        {t('reward_history.no_rewards', 'No history')}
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
            label={t('reward_history.title', 'Reward Coins History')}
            labelStyle={typography.heading1}
          />
        </View>
        <NetworkErrorFallback
          error={error}
          onRetry={() => {
            setLoading(true);
            fetchPage(1).finally(() => setLoading(false));
          }}
          isRetrying={loading}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={handleGoBack} color={colors.icon.primary} />
        <GlobalText style={styles.headerTitle}>
          {t('reward_history.title', 'Reward Coins History')}
        </GlobalText>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      ) : (
        <>
          {unifiedHistory.length > 0 && (
            <>
              <View style={styles.totalRewardSection}>
                <View style={styles.totalRewardContent}>
                  <View style={styles.totalRewardLeft}>
                    <GlobalText style={styles.totalRewardLabel}>
                      {t('reward_history.total_reward_coins', 'Total Reward Coins')}
                    </GlobalText>
                    <View style={styles.totalRewardAmountRow}>
                      <CoinIcon
                        width={scaleSize(24)}
                        height={scaleSize(24)}
                        style={styles.coinIcon}
                      />
                      <GlobalText style={styles.totalRewardAmount}>{totalEarned}</GlobalText>
                    </View>
                  </View>
                  <CoinIcon width={scaleSize(50)} height={scaleSize(50)} />
                </View>
              </View>

              <GlobalText style={styles.sectionTitle}>
                {t('reward_history.section_title', 'Reward History')}
              </GlobalText>
            </>
          )}

          <FlatList
            data={unifiedHistory}
            renderItem={renderRewardItem}
            keyExtractor={(item) => item.id}
            contentContainerStyle={
              unifiedHistory.length === 0 ? styles.emptyListContainer : styles.listContainer
            }
            ListEmptyComponent={renderEmptyState}
            ListFooterComponent={renderFooter}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.3}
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
        </>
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
      fontWeight: '500',
      color: colors.text.primary,
      marginLeft: scaleSize(12),
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    totalRewardSection: {
      marginHorizontal: scaleSize(16),
      marginTop: scaleSize(8),
      marginBottom: scaleSize(20),
      backgroundColor: colors.background.card,
      borderRadius: scaleSize(12),
      padding: scaleSize(16),
    },
    totalRewardContent: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    totalRewardLeft: {
      flex: 1,
    },
    totalRewardLabel: {
      fontSize: scaleFontSize(18),
      color: colors.text.secondary,
      marginBottom: scaleSize(8),
    },
    totalRewardAmountRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    totalRewardAmount: {
      fontSize: scaleFontSize(24),
      fontWeight: '700',
      color: colors.text.primary,
    },
    coinIcon: {
      marginRight: scaleSize(4),
    },
    sectionTitle: {
      fontSize: scaleFontSize(18),
      fontWeight: '600',
      color: colors.text.secondary,
      marginHorizontal: scaleSize(16),
      marginBottom: scaleSize(12),
    },
    listContainer: {
      paddingHorizontal: scaleSize(16),
      paddingBottom: scaleSize(32),
    },
    emptyListContainer: {
      flexGrow: 1,
    },
    rewardCard: {
      backgroundColor: colors.background.card,
      borderRadius: scaleSize(12),
      padding: scaleSize(16),
      marginBottom: scaleSize(12),
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    rewardLeft: {
      flex: 1,
      marginRight: scaleSize(16),
    },
    rewardRight: {
      alignItems: 'flex-end',
    },
    rewardTitle: {
      color: colors.text.primary,
      fontWeight: '500',
      marginBottom: scaleSize(4),
    },
    rewardDate: {
      color: colors.text.secondary,
      fontSize: scaleFontSize(12),
    },
    amountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: scaleSize(4),
    },
    rewardAmount: {
      color: colors.text.primary,
      fontWeight: '600',
      fontSize: scaleFontSize(16),
    },
    coinIconSmall: {
      marginLeft: scaleSize(4),
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyText: {
      fontSize: scaleFontSize(16),
      color: colors.text.secondary,
      marginTop: scaleSize(8),
    },
    footerLoader: {
      paddingVertical: scaleSize(16),
      alignItems: 'center',
    },
  });

export default RewardCoinsHistoryScreen;
