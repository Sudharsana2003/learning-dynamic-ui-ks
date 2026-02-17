import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useTranslation } from 'react-i18next';
import { typography } from '../theme/typography';
import { scaleSize } from '../utils/responsiveUtils';
import { LinearGradient } from 'expo-linear-gradient';
import { trackScreenView, trackEvent } from '@/services/posthog';
import FormInput from '@/components/form/FormInput';
import FormDropdown from '@/components/form/FormDropdown';
import ImageUploader from '@/components/form/ImageUploader';
import SuccessPopup from '@/components/form/SuccessPopup';
import { createSupportTicket, getIssueCategories, IssueCategory } from '@/api/ticket';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeColors } from '../theme/colors';

// Icons
import LeftArrow from '@/assets/profilePage/LeftArrow.svg';
import Logo from '@/assets/topBar/Logo.svg';

type SupportTicketScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const SupportTicketScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<SupportTicketScreenNavigationProp>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Form state
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (errorMessage && validateEmail(value)) {
      setErrorMessage('');
    }
  };

  const handleCategoryChange = (value: string) => {
    setCategory(value);
    if (errorMessage && value) {
      setErrorMessage('');
    }
  };

  const handleDescriptionChange = (value: string) => {
    setDescription(value);
    if (errorMessage && value.trim()) {
      setErrorMessage('');
    }
  };

  // Categories state
  const [categories, setCategories] = useState<IssueCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);

  // Fetch categories on mount
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const data = await getIssueCategories();

        // Ensure data is an array before setting
        if (Array.isArray(data)) {
          setCategories(data);
        } else {
          console.error('Categories response is not an array:', data);
          setCategories([]);
        }
      } catch (error) {
        console.error('Failed to fetch issue categories:', error);
        // Fallback to empty array on error
        setCategories([]);
      } finally {
        setCategoriesLoading(false);
      }
    };

    fetchCategories();
  }, []);

  useEffect(() => {
    (async () => {
      await trackScreenView('Support Ticket');
    })();
  }, []);

  const handleGoBack = () => {
    navigation.goBack();
  };

  const validateEmail = (emailValue: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailValue);
  };

  const isFormValid = (): boolean => {
    return (
      email.trim() !== '' && validateEmail(email) && category !== '' && description.trim() !== ''
    );
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;

    // Validation
    if (!email.trim()) {
      setErrorMessage(t('support_ticket.error_email_required', 'Email address is required'));
      return;
    }

    if (!validateEmail(email)) {
      setErrorMessage(
        t('support_ticket.error_email_invalid', 'Please enter a valid email address')
      );
      return;
    }

    if (!category) {
      setErrorMessage(t('support_ticket.error_category_required', 'Issue category is required'));
      return;
    }

    if (!description.trim()) {
      setErrorMessage(t('support_ticket.error_description_required', 'Description is required'));
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const formData = new FormData();
      formData.append('email', email.trim());
      formData.append('issue_category', category);
      formData.append('ticket_description', description.trim());

      if (images.length > 0) {
        images.forEach((imageUri, index) => {
          formData.append('images', {
            uri: imageUri,
            type: 'image/jpeg',
            name: `screenshot_${index}.jpg`,
          } as any);
        });
      }

      await createSupportTicket(formData);
      setShowSuccessPopup(true);
    } catch (error: any) {
      setErrorMessage(
        error?.response?.data?.message ||
          error?.message ||
          t('support_ticket.error_submit_failed', 'Failed to submit ticket. Please try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSuccessConfirm = () => {
    setShowSuccessPopup(false);
    // Reset form
    setEmail('');
    setCategory('');
    setDescription('');
    setImages([]);
    // Navigate back
    navigation.goBack();
  };

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoid}
      >
        {/* Logo */}
        <View style={styles.logoContainer}>
          <Logo width={scaleSize(26)} height={scaleSize(36)} />
        </View>

        {/* Header */}
        <Pressable style={styles.header} onPress={handleGoBack}>
          <View style={styles.headerRow}>
            <LeftArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
            <GlobalText style={[typography.heading1, styles.title, { color: colors.text.primary }]}>
              {t('support_ticket.title', 'Create Support Ticket')}
            </GlobalText>
          </View>
          <GlobalText style={[styles.subtitle, { color: colors.text.secondary }]}>
            {t('support_ticket.subtitle', 'Get personalized help from our team')}
          </GlobalText>
        </Pressable>

        {/* Form */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <FormInput
            label={t('support_ticket.email_label', 'Email address')}
            placeholder={t('support_ticket.email_placeholder', 'Enter your email')}
            value={email}
            onChangeText={handleEmailChange}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <FormDropdown
            label={t('support_ticket.category_label', 'Select Issue Category')}
            placeholder={
              categoriesLoading
                ? t('support_ticket.category_loading', 'Loading categories...')
                : t('support_ticket.category_placeholder', 'Select a category')
            }
            options={
              categories && Array.isArray(categories)
                ? categories.map((cat) => ({ label: cat.name, value: cat.id.toString() }))
                : []
            }
            value={category}
            onValueChange={handleCategoryChange}
          />

          <FormInput
            label={t('support_ticket.description_label', 'Description')}
            placeholder={t(
              'support_ticket.description_placeholder',
              'Describe your issue in detail..'
            )}
            value={description}
            onChangeText={handleDescriptionChange}
            multiline
            numberOfLines={6}
          />

          <ImageUploader
            label={t('support_ticket.screenshot_label', 'Upload Screenshots (Optional)')}
            images={images}
            onImagesChange={setImages}
            maxImages={3}
          />

          {/* Submit Button */}
          {errorMessage ? (
            <View style={styles.submitErrorContainer}>
              <GlobalText style={[styles.submitErrorText, { color: colors.status.error }]}>
                {errorMessage}
              </GlobalText>
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.submitButton}
            onPress={handleSubmit}
            activeOpacity={0.8}
            disabled={isSubmitting}
          >
            <LinearGradient
              colors={['#CF2E4E', '#FF6B35']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitGradient}
            >
              <GlobalText style={[styles.submitButtonText, { color: colors.text.primary }]}>
                {isSubmitting
                  ? t('support_ticket.submitting_button', 'Submitting...')
                  : t('support_ticket.submit_button', 'Submit Ticket')}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success Popup */}
      <SuccessPopup
        isVisible={showSuccessPopup}
        title={t('support_ticket.success_title', 'Thank you')}
        message={t(
          'support_ticket.success_message',
          'for your feedback and we will get back to you as soon as possible'
        )}
        buttonText={t('support_ticket.success_button', 'Confirm')}
        onConfirm={handleSuccessConfirm}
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
    keyboardAvoid: {
      flex: 1,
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
      fontSize: scaleSize(14),
      marginTop: scaleSize(8),
      marginLeft: scaleSize(16),
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: scaleSize(10),
      paddingBottom: scaleSize(40),
    },
    submitButton: {
      marginTop: scaleSize(16),
      borderRadius: scaleSize(8),
      overflow: 'hidden',
    },
    submitButtonDisabled: {
      opacity: 0.7,
    },
    submitGradient: {
      paddingVertical: scaleSize(16),
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitButtonText: {
      color: '#FFFFFF',
      fontSize: scaleSize(16),
      fontFamily: 'Roboto_600SemiBold',
    },
    errorContainer: {
      marginTop: scaleSize(12),
      padding: scaleSize(12),
      backgroundColor: 'rgba(207, 46, 78, 0.1)',
      borderRadius: scaleSize(8),
      borderWidth: 1,
      borderColor: 'rgba(207, 46, 78, 0.3)',
    },
    errorText: {
      color: '#CF2E4E',
      fontSize: scaleSize(14),
      textAlign: 'center',
    },
    submitErrorContainer: {
      marginTop: scaleSize(12),
      marginBottom: scaleSize(8),
      alignItems: 'center',
    },

    submitErrorText: {
      fontSize: scaleSize(14),
      textAlign: 'center',
    },
  });

export default SupportTicketScreen;
