import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import GlobalText from '../components/common/GlobalText';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { trackScreenView } from '@/services/posthog';
import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';
import { getUserTickets } from 'api/ticket';

interface Ticket {
  id: string;
  email: string;
  issue_category: string;
  ticket_description: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

const MyTicketsScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [ticketData, setTicketData] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    trackScreenView('My Tickets');
    fetchTickets();
  }, []);

  const fetchTickets = async () => {
    try {
      const response = (await getUserTickets()) as any;
      let ticketsArray: Ticket[] = [];
      if (response && Array.isArray(response.results)) {
        ticketsArray = response.results;
      } else if (Array.isArray(response)) {
        ticketsArray = response;
      } else if (response && Array.isArray(response.data)) {
        ticketsArray = response.data;
      }

      setTicketData(ticketsArray);
    } catch (error) {
      console.error('Error fetching tickets:', error);
      setTicketData([]);
    } finally {
      setLoading(false);
    }
  };

  const handleGoBack = () => {
    navigation.goBack();
  };

  // Map backend status to UI styles dynamically based on the status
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

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FFFFFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Logo Section */}
      <View style={styles.logoContainer}>
        <Logo width={scaleSize(26)} height={scaleSize(36)} />
      </View>

      {/* Header Section */}
      <Pressable style={styles.header} onPress={handleGoBack}>
        <View style={styles.headerRow}>
          <LeftArrow width={scaleSize(8)} height={scaleSize(14)} />
          <GlobalText style={[typography.heading1, styles.title]}>
            {t('tickets.title', 'My Tickets')}
          </GlobalText>
        </View>
        <GlobalText style={styles.subtitle}>
          {t('tickets.subtitle', 'View your support history')}
        </GlobalText>
      </Pressable>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {ticketData.map((ticket) => {
          const statusStyle = getStatusStyles(ticket.status);
          return (
            <View key={ticket.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <GlobalText style={styles.cardTitle}>{ticket.issue_category}</GlobalText>
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
                  ]}
                >
                  <GlobalText style={[styles.badgeText, { color: statusStyle.text }]}>
                    {ticket.status}
                  </GlobalText>
                </View>
              </View>

              <GlobalText style={styles.cardDescription}>{ticket.ticket_description}</GlobalText>
              <GlobalText style={styles.cardDate}>
                {t('tickets.submitted', 'Submitted')}:{' '}
                {new Date(ticket.created_at).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </GlobalText>
            </View>
          );
        })}
        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f0f0f',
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
    color: '#FFFFFF',
  },
  subtitle: {
    fontFamily: 'Roboto_400Regular',
    fontSize: scaleSize(16),
    color: '#ffffffff',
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
    backgroundColor: '#0F0F0F',
    marginBottom: scaleSize(16),
    borderWidth: 1.31,
    borderColor: '#F3E8FF',
    borderStyle: 'solid',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: scaleSize(8),
  },
  cardTitle: {
    fontFamily: 'Roboto_600SemiBold',
    fontSize: scaleSize(20),
    color: '#FFFFFF',
    flexShrink: 1,
  },
  badge: {
    paddingHorizontal: scaleSize(12),
    paddingVertical: scaleSize(4),
    borderRadius: 100,
    borderWidth: 1.11,
    marginLeft: scaleSize(10),
  },
  badgeText: {
    fontSize: scaleSize(12),
    fontFamily: 'Roboto_500Medium',
  },
  cardDescription: {
    fontFamily: 'Arial',
    fontSize: scaleSize(18.97),
    lineHeight: scaleSize(28.46),
    color: '#CCD2D6',
    marginBottom: scaleSize(12),
  },
  cardDate: {
    fontSize: scaleSize(16),
    color: '#CCD2D6',
    fontFamily: 'Roboto_400Regular',
  },
  bottomPadding: {
    height: scaleSize(40),
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0f0f0f',
  },
});

export default MyTicketsScreen;
