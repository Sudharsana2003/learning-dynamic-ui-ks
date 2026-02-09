import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  TouchableWithoutFeedback,
  Modal,
} from 'react-native';
import StyledSolidButton from '../components/StyledSolidButton';
import { useNavigation } from '@react-navigation/native';
import SecondaryLogo from '@assets/loginVerification/Secondary-logo.svg';
import SecondaryLogoLightMode from '@assets/loginVerification/Secondary-logo-lightmode.svg';
import { typography } from 'theme/typography';
import { checkUserExists, sendOtp } from '../api/auth';
import { phoneNumberSchema } from '../schemas/validationSchemas';
import { getErrorMessage } from 'utils/error.';
import DownArrowIcon from '@assets/loginVerification/downArrow.svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { useAuthAnalytics } from '../hooks/useAnalytics';
import AnalyticsService from '../services/AnalyticsService';
import KeyboardAwareContainer from '../components/KeyboardAwareContainer';
import { Platform } from 'react-native';
import { scaleSize } from '../utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';

const COUNTRY_CODES = [
  { code: 'IN', name: 'India', dial_code: '+91', phoneLength: 10 },
  { code: 'US', name: 'United States', dial_code: '+1', phoneLength: 10 },
  { code: 'GB', name: 'United Kingdom', dial_code: '+44', phoneLength: 10 },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    dial_code: '+971',
    phoneLength: 9,
  },
  { code: 'AU', name: 'Australia', dial_code: '+61', phoneLength: 9 },
];

const PhoneNumberVerifyScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const [phone, setPhone] = useState('');
  const [callingCode, setCallingCode] = useState('+91');
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string }>({});

  const Logo = isDark ? SecondaryLogo : SecondaryLogoLightMode;

  // Get current country info for validation
  const getCurrentCountry = () => {
    return COUNTRY_CODES.find((country) => country.dial_code === callingCode) || COUNTRY_CODES[0];
  };

  // Initialize analytics
  const { logLoginAttempt } = useAuthAnalytics();

  const handleContinue = async () => {
    Keyboard.dismiss();
    setErrors({});
    console.log(
      'verify_btn typeof In continue',
      typeof t('otp_verification_screen.verify_otp_button'),
      t('otp_verification_screen.verify_otp_button')
    );
    // Validate phone number length for selected country
    const currentCountry = getCurrentCountry();
    if (!phone) {
      setErrors({
        phone: t('phone_number_verify_screen.phone_required') || 'Phone number is required',
      });
      return;
    }

    if (phone.length !== currentCountry.phoneLength) {
      setErrors({
        phone:
          t('phone_number_verify_screen.invalid_phone_length', {
            country: currentCountry.name,
            length: currentCountry.phoneLength,
          }) ||
          `Phone number must be ${currentCountry.phoneLength} digits for ${currentCountry.name}`,
      });
      return;
    }

    try {
      await phoneNumberSchema.validate({ phone, callingCode }, { abortEarly: false });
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
      const fullPhoneNumber = `${callingCode.replace('+', '')}${phone}`;
      const res = await checkUserExists(fullPhoneNumber);

      // Check if user account is deactivated
      if (res.data.exists && res.data.is_active === false) {
        setLoading(false);
        setErrors({
          phone: res.data.error || t('phone_number_verify_screen.account_deactivated'),
        });
        return;
      }

      if (res.data.exists) {
        // Track existing user login attempt
        logLoginAttempt('phone', true);

        const SendOTPRes = await sendOtp(callingCode.replace('+', ''), phone);
        navigation.navigate('OtpVerificationScreen', {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber: phone,
          countryCode: callingCode,
        });
      } else {
        // Track new user registration flow start
        AnalyticsService.logEvent('registration_flow_start', {
          registration_method: 'phone',
          phone_country_code: callingCode,
          flow_step: 'phone_verification',
        });

        await AsyncStorage.setItem('isNewUser', 'true');
        navigation.navigate('AddUserInfoScreen', {
          phoneNumber: phone,
          countryCode: callingCode,
        });
      }
    } catch (err: any) {
      // Check if this is a deactivated account error (403)
      if (err?.response?.status === 403 && err?.response?.data?.code === 'account_deactivated') {
        setLoading(false);
        setErrors({
          phone: err.response.data.error || t('phone_number_verify_screen.account_deactivated'),
        });
        return;
      }

      // Extract clean error message from response
      let errorMessage = t('phone_number_verify_screen.unable_to_verify_phone');

      if (err?.response?.data) {
        // Try different possible error message locations
        if (typeof err.response.data === 'string') {
          errorMessage = err.response.data;
        } else if (err.response.data.error) {
          errorMessage = err.response.data.error;
        } else if (err.response.data.message) {
          errorMessage = err.response.data.message;
        } else if (err.response.data.detail) {
          errorMessage = err.response.data.detail;
        }
      } else if (err?.message) {
        errorMessage = err.message;
      }

      setErrors({
        phone: errorMessage,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAwareContainer
      style={{ flex: 1, backgroundColor: colors.background.primary }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 60 }}
      footer={
        <View
          style={{
            marginBottom: Platform.OS === 'ios' ? 0 : scaleSize(54),
          }}
        >
          <StyledSolidButton
            title={'Continue'}
            onPress={handleContinue}
            loading={loading}
            disabled={!phone || phone.length !== getCurrentCountry().phoneLength}
          />
        </View>
      }
    >
      <View style={{ justifyContent: 'space-between' }}>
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

          <Text style={[typography.heading1, { marginBottom: 12, color: colors.text.primary }]}>
            {t('phone_number_verify_screen.title')}
          </Text>
          <Text style={[typography.bodyText, { marginBottom: 16, color: colors.text.secondary }]}>
            {t('phone_number_verify_screen.subtitle')}
          </Text>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: errors.phone ? colors.status.error : colors.border.input,
              borderRadius: 8,
              backgroundColor: colors.background.input,
              height: 50,
            }}
          >
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                height: 47,
              }}
              onPress={() => setModalVisible(!modalVisible)}
            >
              <Text style={[typography.bodyText, { color: colors.text.primary }]}>
                {callingCode}
              </Text>
              <DownArrowIcon
                width={14}
                height={14}
                color={colors.text.muted}
                style={{ marginLeft: 6 }}
              />
            </TouchableOpacity>

            <View style={{ width: 1, backgroundColor: colors.border.primary, height: '60%' }} />

            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 10,
                fontSize: 16,
                fontWeight: 'normal',
                color: colors.text.primary,
              }}
              placeholder={t('phone_number_verify_screen.mobile_number_placeholder')}
              placeholderTextColor={colors.text.disabled}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(text) => {
                const currentCountry = getCurrentCountry();
                // Only allow numeric input and restrict to country-specific length
                const numericText = text.replace(/[^0-9]/g, '');
                if (numericText.length <= currentCountry.phoneLength) {
                  setPhone(numericText);
                  // Clear errors when user starts typing valid input
                  if (errors.phone && numericText.length > 0) {
                    setErrors({});
                  }
                }
              }}
              maxLength={getCurrentCountry().phoneLength}
            />
          </View>

          {errors.phone && (
            <Text style={[typography.smallText, { color: colors.status.error, marginTop: 4 }]}>
              {errors.phone}
            </Text>
          )}

          {/* Full-screen modal with dropdown content */}
          <Modal
            transparent={true}
            visible={modalVisible}
            animationType="none"
            onRequestClose={() => setModalVisible(false)}
          >
            <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: 'transparent',
                }}
              >
                {/* Position dropdown content exactly where it should appear */}
                <View
                  style={{
                    position: 'absolute',
                    top: 320, // Adjust this value based on your input field position
                    left: 20,
                    right: 20,
                  }}
                >
                  <TouchableWithoutFeedback onPress={() => {}}>
                    <View
                      style={{
                        backgroundColor: colors.background.modal,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: colors.border.primary,
                        elevation: 5,
                        shadowColor: colors.background.primary,
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: 0.25,
                        shadowRadius: 3.84,
                      }}
                    >
                      {COUNTRY_CODES.map((item, index) => (
                        <TouchableOpacity
                          key={item.code}
                          style={{
                            paddingVertical: 10,
                            paddingHorizontal: 12,
                            borderBottomWidth: index < COUNTRY_CODES.length - 1 ? 1 : 0,
                            borderBottomColor: colors.border.secondary,
                          }}
                          onPress={() => {
                            setCallingCode(item.dial_code);
                            setModalVisible(false);
                            // Clear phone number if it exceeds new country's length limit
                            if (phone.length > item.phoneLength) {
                              setPhone(phone.substring(0, item.phoneLength));
                            }
                            // Clear errors when country changes
                            if (errors.phone) {
                              setErrors({});
                            }
                          }}
                        >
                          <Text style={[typography.bodyText, { color: colors.text.primary }]}>
                            {item.name} ({item.dial_code})
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </TouchableWithoutFeedback>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </Modal>
        </View>
      </View>
    </KeyboardAwareContainer>
  );
};

export default PhoneNumberVerifyScreen;
