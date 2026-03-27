import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  StatusBar,
  ActivityIndicator,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { trackScreenView } from '@/services/posthog';
import { getUserTickets, SupportTicket } from '@/api/ticket';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { RootStackParamList } from '../types/navigation';

import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import { KS_LOGO } from '@/constants/logos';

type MyTicketsScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const MyTicketsScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<MyTicketsScreenNavigationProp>();
  const themeContext = useTheme();
  const colors = themeContext?.colors;
  const styles = useMemo(() => (colors ? createStyles(colors) : null), [colors]);

  const [ticketData, setTicketData] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const fetchTickets = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getUserTickets();

      // Handle paginated response
      const ticketsArray = response.results || [];
      setTicketData(ticketsArray);
    } catch (err: any) {
      console.error('Error fetching tickets:', err);
      setError(err?.message || t('tickets.error_loading', 'Failed to load tickets'));
      setTicketData([]);
    } finally {
      setLoading(false);
    }
  };

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleTicketPress = (ticketId: number) => {
    navigation.navigate('TicketDetailsScreen', { ticketId });
  };

  // Map backend status to user-friendly labels
  const getStatusLabel = (status: string): string => {
    switch (status) {
      case 'OPEN':
        return t('tickets.status.open', 'Open');
      case 'IN_PROGRESS':
        return t('tickets.status.in_progress', 'In Progress');
      case 'RESOLVED':
        return t('tickets.status.resolved', 'Resolved');
      case 'CLOSED':
        return t('tickets.status.closed', 'Closed');
      default:
        return status;
    }
  };

  // Map backend status to UI styles
  const getStatusStyles = (status: string) => {
    switch (status) {
      case 'OPEN':
        return { bg: '#FEF3C6', border: '#FDE68A', text: '#BB4D00' };
      case 'IN_PROGRESS':
        return { bg: '#DBEAFE', border: '#BEDBFF', text: '#1E40AF' };
      case 'RESOLVED':
        return { bg: '#DCFCE7', border: '#B9F8CF', text: '#15803D' };
      case 'CLOSED':
        return { bg: '#E5E5E5', border: '#B0B0B0', text: '#707070' };
      default:
        return { bg: '#FFFFFF', border: '#CCCCCC', text: '#000000' };
    }
  };

  useEffect(() => {
    (async () => {
      await trackScreenView('My Tickets');
    })();
    fetchTickets();
  }, []);

  // Wait for theme to load
  if (!colors || !styles) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#0f0f0f',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.brand.gradientMid} />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background.primary }]}>
        <ActivityIndicator size="large" color={colors.brand.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <StatusBar barStyle="light-content" />

      {/* Logo Section */}
      <View style={styles.logoContainer}>
        <Image
          source={KS_LOGO}
          style={{
            width: scaleSize(40),
            height: scaleSize(40),
            borderRadius: scaleSize(9),
            overflow: 'hidden',
          }}
        />
      </View>

      {/* Header Section */}
      <Pressable style={styles.header} onPress={handleGoBack}>
        <View style={styles.headerRow}>
          <LeftArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
          <GlobalText style={[typography.heading1, styles.title, { color: colors.text.primary }]}>
            {t('tickets.title', 'My Tickets')}
          </GlobalText>
        </View>
        <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
          {t('tickets.subtitle', 'View your support history')}
        </GlobalText>
      </Pressable>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <View style={styles.errorContainer}>
            <GlobalText style={[styles.errorText, { color: colors.status.error }]}>
              {error}
            </GlobalText>
            <TouchableOpacity
              style={[styles.retryButton, { backgroundColor: colors.ui.accent }]}
              onPress={fetchTickets}
            >
              <GlobalText style={[styles.retryButtonText, { color: colors.text.primary }]}>
                {t('common.retry', 'Retry')}
              </GlobalText>
            </TouchableOpacity>
          </View>
        ) : ticketData.length === 0 ? (
          <View style={styles.emptyContainer}>
            <GlobalText style={[styles.emptyText, { color: colors.text.secondary }]}>
              {t('tickets.empty', 'No tickets found')}
            </GlobalText>
            <GlobalText style={[styles.emptySubtext, { color: colors.text.tertiary }]}>
              {t('tickets.empty_subtitle', 'Create a support ticket to get help from our team')}
            </GlobalText>
          </View>
        ) : (
          ticketData.map((ticket) => {
            const statusStyle = getStatusStyles(ticket.status);
            return (
              <TouchableOpacity
                key={ticket.id}
                style={[styles.card, { backgroundColor: colors.background.secondary }]}
                onPress={() => handleTicketPress(ticket.id)}
                activeOpacity={0.7}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleContainer}>
                    <GlobalText
                      style={[styles.cardTitle, { color: colors.text.primary }]}
                      numberOfLines={1}
                    >
                      {ticket.issue_category_name}
                    </GlobalText>
                    {ticket.feedback_id && (
                      <GlobalText style={[styles.feedbackId, { color: colors.text.tertiary }]}>
                        {ticket.feedback_id}
                      </GlobalText>
                    )}
                  </View>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
                    ]}
                  >
                    <GlobalText style={[styles.badgeText, { color: statusStyle.text }]}>
                      {getStatusLabel(ticket.status)}
                    </GlobalText>
                  </View>
                </View>

                <GlobalText
                  style={[styles.cardDescription, { color: colors.text.secondary }]}
                  numberOfLines={2}
                >
                  {ticket.ticket_description}
                </GlobalText>

                <View style={styles.cardFooter}>
                  <GlobalText style={[styles.cardDate, { color: colors.text.tertiary }]}>
                    {t('tickets.submitted', 'Submitted')}:{' '}
                    {new Date(ticket.created_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </GlobalText>
                  {ticket.resolved_at && (
                    <GlobalText style={[styles.cardDate, { color: colors.text.tertiary }]}>
                      {t('tickets.resolved', 'Resolved')}:{' '}
                      {new Date(ticket.resolved_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </GlobalText>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingVertical: scaleSize(30),
      paddingHorizontal: scaleSize(20),
    },
    logoContainer: {
      alignSelf: 'flex-start',
      marginBottom: scaleSize(16),
    },
    header: {
      marginBottom: scaleSize(24),
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
    },
    title: {
      fontSize: scaleSize(24),
    },
    subtitle: {
      fontFamily: 'Roboto_400Regular',
      fontSize: scaleSize(14),
      marginTop: scaleSize(8),
      marginLeft: scaleSize(16),
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: scaleSize(4),
    },
    card: {
      width: '100%',
      minHeight: scaleSize(128),
      padding: scaleSize(16),
      borderRadius: scaleSize(8),
      marginBottom: scaleSize(16),
      borderWidth: 1.31,
      borderColor: '#F3E8FF',
      borderStyle: 'solid',
    },
    cardHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: scaleSize(8),
    },
    cardTitleContainer: {
      flex: 1,
      marginRight: scaleSize(8),
    },
    cardTitle: {
      fontFamily: 'Roboto_600SemiBold',
      fontSize: scaleSize(18),
      marginBottom: scaleSize(4),
    },
    feedbackId: {
      fontFamily: 'Roboto_400Regular',
      fontSize: scaleSize(12),
    },
    badge: {
      paddingHorizontal: scaleSize(12),
      paddingVertical: scaleSize(4),
      borderRadius: 100,
      borderWidth: 1.11,
    },
    badgeText: {
      fontSize: scaleSize(12),
      fontFamily: 'Roboto_500Medium',
    },
    cardDescription: {
      fontFamily: 'Roboto_400Regular',
      fontSize: scaleSize(14),
      lineHeight: scaleSize(20),
      marginBottom: scaleSize(12),
    },
    cardFooter: {
      flexDirection: 'column',
      gap: scaleSize(4),
    },
    cardDate: {
      fontSize: scaleSize(12),
      fontFamily: 'Roboto_400Regular',
    },
    bottomPadding: {
      height: scaleSize(40),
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
      padding: scaleSize(20),
    },
    errorText: {
      fontSize: scaleSize(16),
      textAlign: 'center',
      marginBottom: scaleSize(16),
    },
    retryButton: {
      paddingHorizontal: scaleSize(24),
      paddingVertical: scaleSize(12),
      borderRadius: scaleSize(8),
    },
    retryButtonText: {
      fontSize: scaleSize(14),
      fontFamily: 'Roboto_600SemiBold',
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: scaleSize(20),
      marginTop: scaleSize(60),
    },
    emptyText: {
      fontSize: scaleSize(18),
      fontFamily: 'Roboto_600SemiBold',
      textAlign: 'center',
      marginBottom: scaleSize(8),
    },
    emptySubtext: {
      fontSize: scaleSize(14),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
    },
  });

export default MyTicketsScreen;
