import React, { useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { trackScreenView, trackEvent } from '@/services/posthog';
import SearchInput from '@/components/faq/SearchInput';
import CategoryTabs from '@/components/faq/CategoryTabs';
import ExpandableCard from '@/components/faq/ExpandableCard';
import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

type FAQScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface FAQ {
  id: number;
  question: string;
  answer: string;
}

interface FAQCategory {
  id: number;
  name: string;
  faqs: FAQ[];
}

const DUMMY_FAQ_DATA: FAQCategory[] = [
  {
    id: 1,
    name: 'Payment Issues',
    faqs: [
      {
        id: 1,
        question: 'How do I purchase coins?',
        answer:
          "You can purchase coins by navigating to your Profile page and tapping on the 'Buy Coins' button. We accept various payment methods including credit/debit cards and UPI. Select your preferred coin package and complete the payment to add coins to your account instantly.",
      },
      {
        id: 2,
        question: 'My payment failed but money was deducted. What should I do?',
        answer:
          "If your payment failed but money was deducted, please wait for 24-48 hours as the amount is usually refunded automatically to your original payment method. If you don't receive the refund within 48 hours, please create a support ticket with your transaction details and we'll assist you promptly.",
      },
      {
        id: 3,
        question: 'Can I get a refund for purchased coins?',
        answer:
          "Coin purchases are generally non-refundable as per our terms of service. However, if you've experienced a technical issue or unauthorized purchase, please contact our support team within 7 days of the transaction and we'll review your case.",
      },
    ],
  },
  {
    id: 2,
    name: 'Product Issues',
    faqs: [
      {
        id: 4,
        question: 'Why is the video not playing?',
        answer:
          'Video playback issues can occur due to slow internet connection, app cache issues, or temporary server problems. Try these steps: 1) Check your internet connection, 2) Close and reopen the app, 3) Clear app cache from Settings, 4) Update the app to the latest version. If the issue persists, please create a support ticket.',
      },
      {
        id: 5,
        question: 'How do I change the video quality?',
        answer:
          "While watching a video, tap on the settings icon (gear) in the player controls. You'll see quality options ranging from 360p to 1080p. Select your preferred quality. Note that higher quality requires a faster internet connection for smooth playback.",
      },
      {
        id: 6,
        question: 'How do I change the audio language?',
        answer:
          'Tap on the language icon while watching a video to see available audio languages. Select your preferred language and the audio will switch immediately. Not all episodes may have multiple language options available.',
      },
    ],
  },
  {
    id: 3,
    name: 'Content Issues',
    faqs: [
      {
        id: 7,
        question: 'Why is some content locked?',
        answer:
          "Some premium episodes require coins to unlock. You can purchase coins from the Profile section. Once unlocked, the episode will be available to watch anytime without additional charges. Free episodes are marked with a 'Free' badge.",
      },
      {
        id: 8,
        question: 'How do I report inappropriate content?',
        answer:
          'If you find any content that violates our community guidelines, please create a support ticket with the show name, episode number, and a brief description of the issue. Our content team will review and take appropriate action within 24-48 hours.',
      },
      {
        id: 9,
        question: "Why can't I find a specific show?",
        answer:
          "Some shows may be region-restricted or temporarily unavailable due to licensing. Use the search feature to find content. If you believe a show should be available but isn't appearing, please let us know through a support ticket.",
      },
    ],
  },
  {
    id: 4,
    name: 'Account',
    faqs: [
      {
        id: 10,
        question: 'How do I change my phone number?',
        answer:
          "Currently, changing your phone number requires contacting our support team. Please create a support ticket with your current registered number and the new number you'd like to use. We'll verify your identity and update your account within 24 hours.",
      },
      {
        id: 11,
        question: 'How do I delete my account?',
        answer:
          'You can request account deletion from Settings > Delete Account. Please note that this action is irreversible and will permanently delete all your data including watch history, coins, and unlocked episodes. The deletion process takes up to 30 days.',
      },
      {
        id: 12,
        question: 'My coins disappeared. What happened?',
        answer:
          'Coins may be deducted when you unlock episodes or purchase premium content. Check your transaction history in the Profile section to see recent coin usage. If you notice any unauthorized transactions, please contact support immediately.',
      },
    ],
  },
];

const FAQScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<FAQScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number>(1);
  const [expandedFaqId, setExpandedFaqId] = useState<number | null>(null);
  const [faqData] = useState<FAQCategory[]>(DUMMY_FAQ_DATA);

  useEffect(() => {
    trackScreenView('FAQ');
  }, []);

  const handleGoBack = () => {
    navigation.goBack();
  };

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    if (query.length >= 3) {
      trackEvent('faq_search', {
        search_query: query,
      });
    }
  };

  const handleCategorySelect = (categoryId: number) => {
    setSelectedCategoryId(categoryId);
    setExpandedFaqId(null);
    trackEvent('faq_category_selected', {
      category_id: categoryId,
      category_name: faqData.find((c) => c.id === categoryId)?.name || 'Unknown',
    });
  };

  const handleFaqToggle = (faqId: number) => {
    const newExpandedId = expandedFaqId === faqId ? null : faqId;
    setExpandedFaqId(newExpandedId);

    if (newExpandedId !== null) {
      const faq = faqData.flatMap((c) => c.faqs).find((f) => f.id === faqId);
      if (faq) {
        trackEvent('faq_expanded', {
          faq_id: faqId,
          faq_question: faq.question,
        });
      }
    }
  };

  const filteredData = useMemo(() => {
    let result = faqData.filter((category) => category.id === selectedCategoryId);

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      result = result
        .map((category) => ({
          ...category,
          faqs: category.faqs.filter(
            (faq) =>
              faq.question.toLowerCase().includes(query) || faq.answer.toLowerCase().includes(query)
          ),
        }))
        .filter((category) => category.faqs.length > 0);
    }

    return result;
  }, [faqData, selectedCategoryId, searchQuery]);

  const displayFaqs = filteredData;

  const categories = faqData.map((category) => ({
    id: category.id,
    name: category.name,
  }));

  const hasNoResults =
    filteredData.length === 0 || filteredData.every((category) => category.faqs.length === 0);

  return (
    <View style={styles.container}>
      <View style={styles.logoContainer}>
        <Logo width={scaleSize(26)} height={scaleSize(36)} />
      </View>

      <Pressable style={styles.header} onPress={handleGoBack}>
        <View style={styles.headerRow}>
          <LeftArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
          <GlobalText style={[typography.heading1, { color: colors.text.primary }]}>
            {t('faq.title', 'FAQs')}
          </GlobalText>
        </View>
        <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
          {t('faq.subtitle', 'Quick Answers to Common Questions')}
        </GlobalText>
      </Pressable>

      <SearchInput
        value={searchQuery}
        onChangeText={handleSearch}
        placeholder={t('faq.search_placeholder', 'Search your question...')}
      />

      <CategoryTabs
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={handleCategorySelect}
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {hasNoResults ? (
          <View style={styles.emptyContainer}>
            <GlobalText style={[styles.emptyText, { color: colors.text.primary }]}>
              {t('faq.no_results', 'No FAQs found matching your search')}
            </GlobalText>
            <GlobalText style={[styles.emptySubtext, { color: colors.text.muted }]}>
              {t('faq.try_different_search', 'Try a different search term or browse categories')}
            </GlobalText>
          </View>
        ) : (
          displayFaqs.map((category) => (
            <View key={category.id} style={styles.categorySection}>
              {category.faqs.map((faq) => (
                <ExpandableCard
                  key={faq.id}
                  question={faq.question}
                  answer={faq.answer}
                  isExpanded={expandedFaqId === faq.id}
                  onToggle={() => handleFaqToggle(faq.id)}
                />
              ))}
            </View>
          ))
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
      backgroundColor: colors.background.primary,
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
    subtitle: {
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
    categorySection: {
      marginBottom: scaleSize(16),
    },
    categoryTitle: {
      fontSize: scaleSize(16),
      fontFamily: 'Roboto_600SemiBold',
      marginBottom: scaleSize(12),
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: scaleSize(60),
    },
    emptyText: {
      fontSize: scaleSize(16),
      fontFamily: 'Roboto_500Medium',
      textAlign: 'center',
      marginBottom: scaleSize(8),
    },
    emptySubtext: {
      fontSize: scaleSize(14),
      fontFamily: 'Roboto_400Regular',
      textAlign: 'center',
    },
    bottomPadding: {
      height: scaleSize(40),
    },
  });

export default FAQScreen;
