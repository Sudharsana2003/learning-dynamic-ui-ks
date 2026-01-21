import GlobalText from '../components/common/GlobalText';
import React, { useState } from 'react';
import { View, TextInput, TouchableOpacity } from 'react-native';

import StyledSolidButton from '../components/StyledSolidButton';
import KeyboardAwareContainer from '../components/KeyboardAwareContainer';
import { useNavigation, useRoute } from '@react-navigation/native';
import SecondaryLogo from '@assets/loginVerification/Secondary-logo.svg';
import SecondaryLogoLightMode from '@assets/loginVerification/Secondary-logo-lightmode.svg';
import { typography } from 'theme/typography';
import { sendOtp } from 'api/auth';
import { getErrorMessage } from 'utils/error.';
import { addUserInfoSchema } from '../schemas/validationSchemas';
import InfoIcon from '@assets/videoPlayer/episodeDrawerIcons/InfoIcon';
import CalendarIcon from '@assets/loginVerification/calendarMonth.svg';
import StyledCalendar from '../components/StyledCalendar';
import { useTranslation } from 'react-i18next';
import { useScreenAnalytics, useAuthAnalytics } from '../hooks/useAnalytics';
import AnalyticsService from '../services/AnalyticsService';
import { scaleSize } from '../utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';

const AddUserInfoScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { phoneNumber, countryCode } = route.params;
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ fullName?: string; dob?: string }>({});
  const [apiError, setApiError] = useState<string | null>(null);

  // Initialize analytics
  useScreenAnalytics('AddUserInfoScreen', { from_phone_verification: true });
  const { logRegistration } = useAuthAnalytics();

  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [calendarVisible, setCalendarVisible] = useState(false);

  const Logo = isDark ? SecondaryLogo : SecondaryLogoLightMode;

  const handleContinue = async () => {
    setErrors({});
    setApiError(null);
    try {
      // Frontend validation
      await addUserInfoSchema.validate({ fullName, dob }, { abortEarly: false });
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      err.inner.forEach((e: any) => {
        if (e.path && !fieldErrors[e.path]) {
          fieldErrors[e.path] = e.message;
        }
      });
      setErrors(fieldErrors);
      return;
    }

    setLoading(true);
    try {
      // Track registration info completion
      AnalyticsService.logEvent('registration_info_completed', {
        registration_method: 'phone',
        has_name: !!fullName,
        has_dob: !!dob,
        flow_step: 'user_info_collection',
      });

      // Backend request
      const SendOTPRes = await sendOtp(countryCode.replace('+', ''), phoneNumber, fullName, dob);
      navigation.navigate('OtpVerificationScreen', {
        verificationId: String(SendOTPRes?.data?.data?.verificationId),
        phoneNumber,
        countryCode,
      });
    } catch (err) {
      // API error displayed above the button
      setApiError(getErrorMessage(err) || t('add_user_info_screen.something_went_wrong'));
    } finally {
      setLoading(false);
    }
  };

  const handleDobChange = (formatted: string) => {
    setDob(formatted);
    if (errors.dob) {
      setErrors((prev) => ({ ...prev, dob: undefined }));
    }
  };

  return (
    <KeyboardAwareContainer
      style={{ flex: 1, backgroundColor: colors.background.primary }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 60 }}
      initialScrollToBottom
      stickToBottomOnKeyboard
      lockToBottomOnKeyboard
      footer={
        <View style={{ marginBottom: scaleSize(54) }}>
          {apiError && (
            <GlobalText
              style={[
                typography.smallText,
                {
                  color: colors.status.error,
                  textAlign: 'center',
                  marginBottom: 12,
                },
              ]}
            >
              {apiError}
            </GlobalText>
          )}
          <StyledSolidButton
            title={t('add_user_info_screen.continue_button')}
            onPress={handleContinue}
            loading={loading}
            disabled={!fullName || !dob}
          />
        </View>
      }
    >
      <View>
        <View>
          <View style={{ marginBottom: 16, alignItems: 'center' }}>
            <Logo width={480} height={80} />
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: colors.border.primary,
              marginBottom: 32,
            }}
          />

          <GlobalText
            style={[typography.heading1, { color: colors.text.primary, marginBottom: 12 }]}
          >
            {t('add_user_info_screen.title')}
          </GlobalText>
          <GlobalText
            style={[typography.bodyText, { color: colors.text.secondary, marginBottom: 24 }]}
          >
            {t('add_user_info_screen.subtitle')}
          </GlobalText>

          {/* Full Name */}
          <GlobalText
            style={[typography.heading2, { color: colors.text.primary, marginBottom: 8 }]}
          >
            {t('add_user_info_screen.full_name_label')}
          </GlobalText>
          <TextInput
            style={{
              backgroundColor: colors.background.input,
              borderRadius: 6,
              padding: 12,
              marginBottom: errors.fullName ? 5 : 20,
              fontSize: 16,
              color: colors.text.primary,
              borderWidth: 1,
              borderColor: errors.fullName ? colors.status.error : colors.border.input,
            }}
            placeholder={t('add_user_info_screen.full_name_placeholder')}
            placeholderTextColor={colors.text.disabled}
            value={fullName}
            onChangeText={(text) => setFullName(text)}
          />
          {errors.fullName && (
            <GlobalText
              style={[typography.smallText, { color: colors.status.error, marginBottom: 15 }]}
            >
              {errors.fullName}
            </GlobalText>
          )}

          {/* DOB */}
          <GlobalText
            style={[typography.heading2, { color: colors.text.primary, marginBottom: 8 }]}
          >
            {t('add_user_info_screen.dob_label')}
          </GlobalText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setCalendarVisible(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.background.input,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: errors.dob ? colors.status.error : colors.border.input,
              height: 50,
              marginBottom: 12,
              paddingHorizontal: 12,
            }}
          >
            <GlobalText
              style={{
                flex: 1,
                fontSize: 16,
                color: dob ? colors.text.primary : colors.text.disabled,
              }}
            >
              {dob || t('add_user_info_screen.dob_placeholder')}
            </GlobalText>
            <CalendarIcon width={18} height={18} color={colors.text.primary} />
          </TouchableOpacity>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-start',
            }}
          >
            <InfoIcon
              size={12}
              color={errors.dob ? colors.status.error : colors.text.primary}
              style={{ marginRight: 6, alignSelf: 'center' }}
            />
            <GlobalText
              style={[
                typography.smallText,
                {
                  color: errors.dob ? colors.status.error : colors.text.primary,
                  fontSize: 12,
                  textAlign: 'left',
                  flex: 1,
                },
              ]}
            >
              {errors.dob || t('add_user_info_screen.dob_info')}
            </GlobalText>
          </View>

          <StyledCalendar
            visible={calendarVisible}
            value={dob}
            onClose={() => setCalendarVisible(false)}
            onChange={handleDobChange}
            maxYearsAgo={13}
            minYearsAgo={100}
          />
        </View>
        <View style={{ height: 24 }} />
      </View>
    </KeyboardAwareContainer>
  );
};

export default AddUserInfoScreen;
