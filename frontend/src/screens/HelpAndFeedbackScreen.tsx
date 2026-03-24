import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Image } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import ComingSoonPopup from '../components/common/ComingSoonPopup';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import HelpCard from '@/components/helpScreen/HelpCard';
import { trackScreenView } from '@/services/posthog';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

// Icons
import FaqIcon from '@/assets/helpPage/faq.svg';
import SupportTicketIcon from '@/assets/helpPage/support-ticket.svg';
import MyTicketsIcon from '@/assets/helpPage/my-tickets.svg';
import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import { KS_LOGO } from '@/constants/logos';

type HelpAndFeedbackScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const HelpAndFeedbackScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<HelpAndFeedbackScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [isComingSoonPopupVisible, setIsComingSoonPopupVisible] = useState(false);

  useEffect(() => {
    trackScreenView('Help and Feedback');
  }, []);

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleFAQPress = () => {
    navigation.navigate('FAQScreen');
  };

  const handleCreateTicketPress = () => {
    navigation.navigate('SupportTicketScreen');
  };

  const handleMyTicketsPress = () => {
    navigation.navigate('MyTicketsScreen');
  };

  return (
    <View style={styles.container}>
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

      <Pressable style={styles.header} onPress={handleGoBack}>
        <View style={styles.headerRow}>
          <LeftArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
          <GlobalText style={[typography.heading1, { color: colors.text.primary }]}>
            {t('help_feedback.title', 'Help and Feedback')}
          </GlobalText>
        </View>
        <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
          {t('help_feedback.subtitle', "We're here to assist you.")}
        </GlobalText>
      </Pressable>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cardsColumn}>
          <HelpCard
            icon={<FaqIcon width={scaleSize(24)} height={scaleSize(24)} />}
            title={t('help_feedback.faqs_title', 'FAQs')}
            subtitle={t('help_feedback.faqs_subtitle', 'Quick answers to common questions')}
            onPress={handleFAQPress}
          />

          <HelpCard
            icon={<SupportTicketIcon width={scaleSize(24)} height={scaleSize(24)} />}
            title={t('help_feedback.create_ticket_title', 'Create Support Ticket')}
            subtitle={t(
              'help_feedback.create_ticket_subtitle',
              'Get personalized help from our team'
            )}
            onPress={handleCreateTicketPress}
          />

          <HelpCard
            icon={<MyTicketsIcon width={scaleSize(24)} height={scaleSize(24)} />}
            title={t('help_feedback.my_tickets_title', 'My Tickets')}
            subtitle={t('help_feedback.my_tickets_subtitle', 'View your support history')}
            onPress={handleMyTicketsPress}
          />
        </View>
        {/*Temp My-Tickets Listing Page UI + Ticket Details Page + Conversation UI*/}
        {/* <Pressable onPress={() => navigation.navigate('TicketDetailsScreen')}>
          <GlobalText style={{ color: '#FFFFFF', marginTop: 20 }}>Go to Ticket Details</GlobalText>
        </Pressable> */}
      </ScrollView>

      <ComingSoonPopup
        visible={isComingSoonPopupVisible}
        message={t('common.coming_soon_popup.message')}
        onClose={() => setIsComingSoonPopupVisible(false)}
      />
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      paddingVertical: scaleSize(30),
      paddingHorizontal: scaleSize(20),
      backgroundColor: colors.background.primary,
    },
    logoContainer: {
      alignSelf: 'flex-start',
      marginBottom: scaleSize(16),
    },
    header: {
      marginBottom: scaleSize(30),
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scaleSize(8),
    },
    subtitle: {
      fontSize: scaleSize(14),
      marginTop: scaleSize(8),
      marginLeft: scaleSize(16),
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: scaleSize(10),
    },
    cardsColumn: {
      flexDirection: 'column',
      gap: scaleSize(16),
    },
  });

export default HelpAndFeedbackScreen;
