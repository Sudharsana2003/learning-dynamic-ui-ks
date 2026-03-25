import GlobalText from '../components/common/GlobalText';
import React, { useState } from 'react';
import { View, TextInput, TouchableOpacity, Image } from 'react-native';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';

import StyledSolidButton from '../components/StyledSolidButton';
import KeyboardAwareContainer from '../components/KeyboardAwareContainer';
import { useNavigation, useRoute } from '@react-navigation/native';
import { typography } from 'theme/typography';
import { sendOtp, sendEmailOtp } from 'api/auth';
import { updateUserProfile } from '../api/user';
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
  const { phoneNumber, countryCode, email, accessToken, prefillName } = route.params;
  const isSocialFlow = !!accessToken;
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ fullName?: string; dob?: string }>({});
  const [apiError, setApiError] = useState<string | null>(null);

  // Initialize analytics
  useScreenAnalytics('AddUserInfoScreen', { from_phone_verification: !isSocialFlow });
  useAuthAnalytics();

  const [fullName, setFullName] = useState(prefillName || '');
  const [dob, setDob] = useState('');
  const [calendarVisible, setCalendarVisible] = useState(false);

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
      AnalyticsService.logEvent('registration_info_completed', {
        registration_method: isSocialFlow ? 'social' : 'phone',
        has_name: !!fullName,
        has_dob: !!dob,
        flow_step: 'user_info_collection',
      });

      if (isSocialFlow) {
        const [d, m, y] = dob.split('/');
        await updateUserProfile({ full_name: fullName, date_of_birth: `${y}-${m}-${d}` });
        navigation.navigate('VerificationPage', { accessToken });
      } else if (email) {
        const SendOTPRes = await sendEmailOtp(email, fullName, dob);
        navigation.navigate('OTPPage', {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          email,
          loginMethod: 'email',
        });
      } else {
        const SendOTPRes = await sendOtp(countryCode.replace('+', ''), phoneNumber, fullName, dob);
        navigation.navigate('OTPPage', {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber,
          countryCode,
        });
      }
    } catch (err) {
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
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24 }}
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
          <View style={{ marginBottom: 8, alignItems: 'center' }}>
            <Image
              source={KS_HORIZONTAL_LOGO}
              style={{ width: scaleSize(200), height: scaleSize(100) }}
            />
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: colors.border.primary,
              marginBottom: 24,
            }}
          />

          <GlobalText
            style={[typography.heading1, { color: colors.text.primary, marginBottom: 8 }]}
          >
            {t('add_user_info_screen.title')}
          </GlobalText>
          <GlobalText
            style={[typography.bodyText, { color: colors.text.secondary, marginBottom: 16 }]}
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
