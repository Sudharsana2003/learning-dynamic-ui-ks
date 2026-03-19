import React, { useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Pressable, ActivityIndicator, Image } from 'react-native';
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
import { KS_LOGO } from '@/constants/logos';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';
import { getFAQs, FAQCategory as APIFAQCategory } from '@/api/ticket';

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

const FAQScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<FAQScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [expandedFaqId, setExpandedFaqId] = useState<number | null>(null);
  const [faqData, setFaqData] = useState<FAQCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trackScreenView('FAQ');
    fetchFAQs();
  }, []);

  const fetchFAQs = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getFAQs();

      // Transform API data to match local interface
      const transformedData: FAQCategory[] = data.map((category: APIFAQCategory) => ({
        id: category.id,
        name: category.name,
        faqs: category.faqs.map((faq) => ({
          id: faq.id,
          question: faq.question,
          answer: faq.answer,
        })),
      }));

      setFaqData(transformedData);

      // Set first category as selected by default
      if (transformedData.length > 0 && selectedCategoryId === null) {
        setSelectedCategoryId(transformedData[0].id);
      }
    } catch (err) {
      console.error('Error fetching FAQs:', err);
      setError('Failed to load FAQs. Please try again.');
    } finally {
      setLoading(false);
    }
  };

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
    if (selectedCategoryId === null) return [];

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

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.ui.accent} />
          <GlobalText style={[styles.loadingText, { color: colors.text.secondary }]}>
            {t('faq.loading', 'Loading FAQs...')}
          </GlobalText>
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <GlobalText style={[styles.errorText, { color: colors.text.primary }]}>
            {error}
          </GlobalText>
          <Pressable
            style={[styles.retryButton, { backgroundColor: colors.brand.primary }]}
            onPress={fetchFAQs}
          >
            <GlobalText style={[styles.retryButtonText, { color: colors.text.inverse }]}>
              {t('faq.retry', 'Retry')}
            </GlobalText>
          </Pressable>
        </View>
      ) : (
        <>
          <CategoryTabs
            categories={categories}
            selectedCategoryId={selectedCategoryId ?? 1}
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
                  {t(
                    'faq.try_different_search',
                    'Try a different search term or browse categories'
                  )}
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
        </>
      )}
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
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: scaleSize(60),
    },
    loadingText: {
      fontSize: scaleSize(14),
      fontFamily: 'Roboto_400Regular',
      marginTop: scaleSize(16),
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: scaleSize(60),
      paddingHorizontal: scaleSize(20),
    },
    errorText: {
      fontSize: scaleSize(16),
      fontFamily: 'Roboto_500Medium',
      textAlign: 'center',
      marginBottom: scaleSize(20),
    },
    retryButton: {
      paddingVertical: scaleSize(12),
      paddingHorizontal: scaleSize(32),
      borderRadius: scaleSize(8),
    },
    retryButtonText: {
      fontSize: scaleSize(14),
      fontFamily: 'Roboto_600SemiBold',
    },
  });

export default FAQScreen;
