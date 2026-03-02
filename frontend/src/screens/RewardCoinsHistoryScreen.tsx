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
import CoinIcon from '../assets/profilePage/coin.svg';
import EmptyIcon from '../assets/profilePage/empty.svg';
import { RewardHistoryResponse, UnifiedHistoryItem } from '../types/rewardhistory';
import { profileCacheService } from '../services/cache';
import { useCacheScope } from '../hooks/useCacheScope';
import { useCacheRefreshEvents } from '../hooks/useCacheRefreshEvents';

const RewardCoinsHistoryScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFocused = useIsFocused();
  const scope = useCacheScope();

  const [unifiedHistory, setUnifiedHistory] = useState<UnifiedHistoryItem[]>([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const { handleError, error, hasError } = useErrorHandling('RewardCoinsHistoryScreen');

  const fetchRewardHistory = useCallback(
    async (forceRefresh = false) => {
      try {
        if (forceRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        const result = await profileCacheService.fetchRewardHistory(scope, forceRefresh);

        setUnifiedHistory(result.data?.history || []);
        setTotalEarned(result.data?.total_earned || 0);
        setFromCache(result.fromCache);

        await trackEvent('reward_history_loaded', {
          total_items: result.data?.history?.length || 0,
          total_claims: result.data?.total_claims || 0,
          total_earned: result.data?.total_earned || 0,
          from_cache: result.fromCache,
          cache_state: result.state,
          not_modified: result.notModified || false,
          platform: Platform.OS,
        });
      } catch (err: any) {
        handleError(err, 'Failed to fetch reward history');
        await trackEvent('reward_history_error', {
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
      await trackScreenView('RewardCoinsHistory', {
        platform: Platform.OS,
      });
      await fetchRewardHistory();
    };
    init();
  }, []);

  useCacheRefreshEvents({
    isFocused,
    isStale: () => profileCacheService.isRewardHistoryStale(scope),
    onRefresh: () => fetchRewardHistory(true),
  });

  const handleRefresh = useCallback(() => {
    fetchRewardHistory(true);
  }, [fetchRewardHistory]);

  const handleBackPress = () => {
    navigation.goBack();
  };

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
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const ampm = date.getHours() >= 12 ? 'PM' : 'AM';
      const displayHours = date.getHours() % 12 || 12;

      return `${month} ${day}, ${year} • ${String(displayHours).padStart(2, '0')}:${minutes} ${ampm}`;
    } catch {
      return dateString;
    }
  };

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const renderRewardItem = ({ item }: { item: UnifiedHistoryItem }) => {
    return (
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
          onRetry={() => fetchRewardHistory()}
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
          {t('reward_history.title', 'Reward Coins History')}
        </GlobalText>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.text.primary} />
        </View>
      ) : (
        <>
          {/* Total Reward Coins Section - Only show if there are records */}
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

              {/* Reward History Section */}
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
  });

export default RewardCoinsHistoryScreen;
