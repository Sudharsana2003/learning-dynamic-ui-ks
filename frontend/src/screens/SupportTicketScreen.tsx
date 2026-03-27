import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Dimensions,
  BackHandler,
  PanResponder,
  Image,
} from 'react-native';
import Modal from 'react-native-modal';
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
import { KS_LOGO } from '@/constants/logos';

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
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const isSubmittedRef = useRef(false);
  const isDiscardingRef = useRef(false);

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

  // Check if form has unsaved data
  const hasUnsavedData = useMemo(() => {
    return email.trim() !== '' || category !== '' || description.trim() !== '' || images.length > 0;
  }, [email, category, description, images]);

  const shouldPrevent = hasUnsavedData && !isSubmittedRef.current && !isDiscardingRef.current;

  // Disable native iOS swipe-back gesture when form has unsaved data
  // This completely prevents the native animation from starting
  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: !shouldPrevent,
    });
  }, [navigation, shouldPrevent]);

  // Android hardware back button interception
  useEffect(() => {
    if (!shouldPrevent) return;

    const onBackPress = () => {
      setShowDiscardModal(true);
      return true; // Prevent default back behavior
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [shouldPrevent]);

  const handleGoBack = useCallback(() => {
    if (shouldPrevent) {
      setShowDiscardModal(true);
      return;
    }
    navigation.goBack();
  }, [shouldPrevent, navigation]);

  // Keep a ref so the PanResponder always calls the latest handleGoBack
  const handleGoBackRef = useRef(handleGoBack);
  handleGoBackRef.current = handleGoBack;

  // Custom left-edge swipe detector for iOS (replaces the disabled native gesture)
  // Detects swipe from left edge and shows modal instead of navigating
  const EDGE_WIDTH = 30;
  const SWIPE_THRESHOLD = 50;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        return evt.nativeEvent.pageX <= EDGE_WIDTH;
      },
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return evt.nativeEvent.pageX <= EDGE_WIDTH + 20 && gestureState.dx > 10;
      },
      onPanResponderRelease: (_evt, gestureState) => {
        if (gestureState.dx > SWIPE_THRESHOLD) {
          handleGoBackRef.current();
        }
      },
    })
  ).current;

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

  const handleDiscardStay = () => {
    setShowDiscardModal(false);
  };

  const handleDiscardLeave = () => {
    setShowDiscardModal(false);
    isDiscardingRef.current = true;
    navigation.goBack();
  };

  const handleSuccessConfirm = () => {
    setShowSuccessPopup(false);
    isSubmittedRef.current = true;
    // Reset form
    setEmail('');
    setCategory('');
    setDescription('');
    setImages([]);
    // Navigate back
    navigation.goBack();
  };

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoid}
      >
        {/* Logo */}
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
              colors={[
                colors.brand.gradientStart,
                colors.brand.gradientMid,
                colors.brand.gradientEnd,
              ]}
              locations={[0, 0.3, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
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

      {/* Discard Changes Modal */}
      <Modal
        isVisible={showDiscardModal}
        onBackdropPress={handleDiscardStay}
        onBackButtonPress={handleDiscardStay}
        backdropOpacity={0.8}
        style={styles.discardModal}
      >
        <View style={styles.discardModalContainer}>
          <View
            style={[styles.discardModalContent, { backgroundColor: colors.background.secondary }]}
          >
            <GlobalText
              style={[
                typography.heading2,
                { textAlign: 'center', marginBottom: 8, color: colors.text.primary },
              ]}
            >
              {t('support_ticket.discard_title', 'Discard changes?')}
            </GlobalText>
            <GlobalText
              style={[
                typography.bodyText,
                { textAlign: 'center', marginBottom: 30, color: colors.text.muted },
              ]}
            >
              {t(
                'support_ticket.discard_message',
                'You have unsaved changes. Are you sure you want to go back?'
              )}
            </GlobalText>
            <View style={styles.discardButtonContainer}>
              <Pressable
                onPress={handleDiscardStay}
                style={[styles.discardCancelButton, { borderColor: colors.text.primary }]}
              >
                <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                  {t('support_ticket.discard_stay', 'Stay')}
                </GlobalText>
              </Pressable>
              <Pressable onPress={handleDiscardLeave}>
                <LinearGradient
                  colors={[
                    colors.brand.gradientStart,
                    colors.brand.gradientMid,
                    colors.brand.gradientEnd,
                  ]}
                  locations={[0, 0.3, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.discardConfirmButton}
                >
                  <GlobalText style={[typography.bodyText, { color: '#FFFFFF' }]}>
                    {t('support_ticket.discard_leave', 'Discard')}
                  </GlobalText>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
      backgroundColor: 'rgba(231, 31, 44, 0.1)',
      borderRadius: scaleSize(8),
      borderWidth: 1,
      borderColor: 'rgba(231, 31, 44, 0.3)',
    },
    errorText: {
      color: colors.brand.primary,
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
    discardModal: {
      justifyContent: 'center' as const,
      alignItems: 'center' as const,
    },
    discardModalContainer: {
      width: Dimensions.get('window').width - 70,
      maxWidth: 350,
    },
    discardModalContent: {
      borderRadius: 8,
      alignItems: 'center' as const,
      padding: 24,
    },
    discardButtonContainer: {
      flexDirection: 'row' as const,
      gap: 10,
    },
    discardCancelButton: {
      paddingVertical: 8,
      paddingHorizontal: 40,
      borderWidth: 1,
      borderRadius: 10,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    discardConfirmButton: {
      paddingVertical: 8,
      paddingHorizontal: 40,
      borderWidth: 1,
      borderColor: colors.brand.primary,
      borderRadius: 10,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
  });

export default SupportTicketScreen;
