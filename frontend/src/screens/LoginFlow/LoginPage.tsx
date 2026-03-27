import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  TouchableWithoutFeedback,
  Modal,
  Image,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as AppleAuthentication from 'expo-apple-authentication';

import { checkUserExists, sendOtp, appleSignIn, googleSignIn } from '@/api/auth';
import { getPendingReferralCode, clearPendingReferralCode } from '@/utils/pendingReferral';
import { phoneNumberSchema } from '@/schemas/validationSchemas';
import { useAuthAnalytics } from '@/hooks/useAnalytics';
import AnalyticsService from '@/services/AnalyticsService';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { identifyUser, trackEvent } from '@/services/posthog';
import { getDeviceInfo, getNetworkInfo } from '@/utils/deviceInfo';
import { resetAuthErrorHandling } from '@/api/apiClient';
import openExternalLink from '@/utils/externalLinking';

import ArrowSvg from '@assets/login/Arrow.svg';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';
import { useTheme } from '@/contexts/ThemeContext';
import MailSvg from '@assets/login/Mail.svg';
import GoogleSvg from '@assets/login/Google.svg';
import AppleSvg from '@assets/login/Apple.svg';

const COVER_IMAGE = require('@assets/login/CoverImage.png');

const COUNTRY_CODES = [
  { code: 'IN', name: 'India', dial_code: '+91', flag: '🇮🇳', phoneLength: 10 },
  { code: 'US', name: 'United States', dial_code: '+1', flag: '🇺🇸', phoneLength: 10 },
  { code: 'GB', name: 'United Kingdom', dial_code: '+44', flag: '🇬🇧', phoneLength: 10 },
  { code: 'AE', name: 'United Arab Emirates', dial_code: '+971', flag: '🇦🇪', phoneLength: 9 },
  { code: 'AU', name: 'Australia', dial_code: '+61', flag: '🇦🇺', phoneLength: 9 },
];

const LoginPage: React.FC = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [phone, setPhone] = useState('');
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES[0]);
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string }>({});

  const { logLoginAttempt } = useAuthAnalytics();
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const handleContinue = async () => {
    setErrors({});

    if (!phone) {
      setErrors({ phone: 'Phone number is required' });
      return;
    }

    if (phone.length !== selectedCountry.phoneLength) {
      setErrors({
        phone: `Please enter a valid ${selectedCountry.phoneLength}-digit number`,
      });
      return;
    }

    try {
      await phoneNumberSchema.validate(
        { phone, callingCode: selectedCountry.dial_code },
        { abortEarly: false }
      );
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      err.inner.forEach((e: any) => {
        if (e.path && !fieldErrors[e.path]) fieldErrors[e.path] = e.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setLoading(true);
    try {
      const fullPhoneNumber = `${selectedCountry.dial_code.replace('+', '')}${phone}`;
      const res = await checkUserExists(fullPhoneNumber);

      if (res.data.exists && res.data.is_active === false) {
        setErrors({ phone: res.data.error || t('phone_number_verify_screen.account_deactivated') });
        return;
      }

      if (res.data.exists) {
        logLoginAttempt('phone', true);
        const SendOTPRes = await sendOtp(selectedCountry.dial_code.replace('+', ''), phone);
        if (Platform.OS === 'android') Keyboard.dismiss();
        navigation.navigate('OTPPage', {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber: phone,
          countryCode: selectedCountry.dial_code,
        });
      } else {
        AnalyticsService.logEvent('registration_flow_start', {
          registration_method: 'phone',
          phone_country_code: selectedCountry.dial_code,
          flow_step: 'phone_verification',
        });
        await AsyncStorage.setItem('isNewUser', 'true');
        navigation.navigate('AddUserInfoScreen', {
          phoneNumber: phone,
          countryCode: selectedCountry.dial_code,
        });
      }
    } catch (err: any) {
      if (err?.response?.status === 403 && err?.response?.data?.code === 'account_deactivated') {
        setErrors({
          phone: err.response.data.error || t('phone_number_verify_screen.account_deactivated'),
        });
        return;
      }

      let errorMessage = t('phone_number_verify_screen.unable_to_verify_phone');
      if (err?.response?.data) {
        if (typeof err.response.data === 'string') errorMessage = err.response.data;
        else if (err.response.data.error) errorMessage = err.response.data.error;
        else if (err.response.data.message) errorMessage = err.response.data.message;
        else if (err.response.data.detail) errorMessage = err.response.data.detail;
      } else if (err?.message) {
        errorMessage = err.message;
      }
      setErrors({ phone: errorMessage });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      const { GoogleSignin } = require('@react-native-google-signin/google-signin');

      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
        iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
      });

      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await GoogleSignin.signOut();
      const response = await GoogleSignin.signIn();

      if (response.type !== 'success') return;

      const { idToken, user: googleUser } = response.data;
      if (!idToken) {
        setErrors({ phone: 'Google Sign In failed. Please try again.' });
        return;
      }

      const fullName = googleUser.name ?? undefined;

      const deviceInfo = {
        ...(await getDeviceInfo()),
        ...(await getNetworkInfo()),
      };

      const pendingReferralCode = await getPendingReferralCode();

      setLoading(true);
      const res = await googleSignIn(
        idToken,
        fullName,
        googleUser.email ?? undefined,
        deviceInfo,
        pendingReferralCode
      );

      if (res?.data?.access) {
        if (pendingReferralCode) await clearPendingReferralCode();
        await SecureStore.setItemAsync('accessToken', res.data.access);
        await SecureStore.setItemAsync('refreshToken', res.data.refresh);
        await SecureStore.setItemAsync('userId', String(res.data.user));
        await identifyUser(String(res.data.user), { login_method: 'google' });
        await trackEvent('user_logged_in_mobile', {
          login_method: 'google',
          platform: Platform.OS,
        });
        resetAuthErrorHandling();
        if (res.data.is_new_user) {
          await AsyncStorage.setItem('isNewUser', 'true');
          navigation.navigate('AddUserInfoScreen', {
            accessToken: res.data.access,
            prefillName: fullName || undefined,
          });
        } else {
          navigation.navigate('VerificationPage', { accessToken: res.data.access });
        }
      }
    } catch (err: any) {
      if (err.code === 'SIGN_IN_CANCELLED') return;
      console.error('[Google Sign-In] Error:', err);
      setErrors({ phone: 'Google Sign In failed. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      const { identityToken, fullName, email } = credential;
      if (!identityToken) {
        setErrors({ phone: 'Apple Sign In failed. Please try again.' });
        return;
      }

      const resolvedFullName = fullName
        ? [fullName.givenName, fullName.familyName].filter(Boolean).join(' ')
        : undefined;

      const deviceInfo = {
        ...(await getDeviceInfo()),
        ...(await getNetworkInfo()),
      };

      const pendingReferralCode = await getPendingReferralCode();

      setLoading(true);
      const res = await appleSignIn(
        identityToken,
        resolvedFullName,
        email ?? undefined,
        deviceInfo,
        pendingReferralCode
      );

      if (res?.data?.access) {
        if (pendingReferralCode) await clearPendingReferralCode();
        await SecureStore.setItemAsync('accessToken', res.data.access);
        await SecureStore.setItemAsync('refreshToken', res.data.refresh);
        await SecureStore.setItemAsync('userId', String(res.data.user));
        await identifyUser(String(res.data.user), { login_method: 'apple' });
        await trackEvent('user_logged_in_mobile', { login_method: 'apple', platform: Platform.OS });
        resetAuthErrorHandling();
        const nameToUse = resolvedFullName || res.data.full_name || undefined;
        if (res.data.is_new_user) {
          await AsyncStorage.setItem('isNewUser', 'true');
          navigation.navigate('AddUserInfoScreen', {
            accessToken: res.data.access,
            prefillName: nameToUse,
          });
        } else {
          navigation.navigate('VerificationPage', { accessToken: res.data.access });
        }
      }
    } catch (err: any) {
      if (err.code === 'ERR_REQUEST_CANCELED') return;
      setErrors({ phone: 'Apple Sign In failed. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const isValidLength = phone.length === selectedCountry.phoneLength;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* Cover image with gradient overlay */}
      <View style={styles.coverWrapper}>
        <Image source={COVER_IMAGE} style={styles.coverImage} resizeMode="cover" />
        <LinearGradient
          colors={['transparent', 'transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.75)', '#000000']}
          locations={[0, 0.25, 0.55, 0.8, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <View style={styles.safeArea}>
        <View
          style={[
            styles.content,
            { paddingBottom: keyboardVisible ? scaleSize(16) : insets.bottom + scaleSize(100) },
          ]}
        >
          {/* Logo */}
          <View style={styles.logoContainer}>
            <Image
              source={KS_HORIZONTAL_LOGO}
              style={{ width: scaleSize(280), height: scaleSize(110), resizeMode: 'contain' }}
            />
          </View>

          {/* Phone input */}
          <View style={styles.inputWrapper}>
            <TouchableOpacity
              style={styles.flagButton}
              onPress={() => setModalVisible(true)}
              activeOpacity={0.7}
            >
              <Text style={styles.flagText}>{selectedCountry.flag}</Text>
              <Text style={styles.dialCodeText}>{selectedCountry.dial_code}</Text>
            </TouchableOpacity>

            <View style={styles.divider} />

            <TextInput
              style={styles.textInput}
              placeholder="Enter phone number"
              placeholderTextColor="rgba(255,255,255,0.35)"
              keyboardType="number-pad"
              value={phone}
              onChangeText={(text) => {
                const numeric = text.replace(/[^0-9]/g, '');
                if (numeric.length <= selectedCountry.phoneLength) {
                  setPhone(numeric);
                  if (errors.phone && numeric.length > 0) setErrors({});
                }
              }}
              maxLength={selectedCountry.phoneLength}
              onSubmitEditing={isValidLength ? handleContinue : undefined}
            />

            <TouchableOpacity
              style={[
                styles.arrowButton,
                isValidLength && !loading && { backgroundColor: colors.brand.primary },
                loading && styles.arrowButtonLoading,
              ]}
              onPress={handleContinue}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.brand.primary} />
              ) : (
                <ArrowSvg width={scaleSize(42)} height={scaleSize(42)} />
              )}
            </TouchableOpacity>
          </View>

          {errors.phone ? <Text style={styles.errorText}>{errors.phone}</Text> : null}

          {/* Divider */}
          <View style={styles.orContainer}>
            <View style={styles.orLine} />
            <Text style={styles.orText}>or login with</Text>
            <View style={styles.orLine} />
          </View>

          {/* Social login buttons */}
          <View style={styles.socialRow}>
            <TouchableOpacity
              style={styles.socialButton}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('EmailLoginPage')}
              disabled={loading}
            >
              <MailSvg width={scaleSize(56)} height={scaleSize(56)} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.socialButton}
              activeOpacity={0.7}
              onPress={handleGoogleSignIn}
              disabled={loading}
            >
              <GoogleSvg width={scaleSize(56)} height={scaleSize(56)} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.socialButton}
              activeOpacity={0.7}
              onPress={handleAppleSignIn}
              disabled={loading}
            >
              <AppleSvg width={scaleSize(56)} height={scaleSize(56)} />
            </TouchableOpacity>
          </View>

          {/* Terms */}
          <Text style={styles.termsText}>
            By continuing, you agree to our{' '}
            <Text
              style={{ color: colors.brand.primary }}
              onPress={() => openExternalLink('https://kadhaishorts.com/terms')}
            >
              Terms of Service
            </Text>
            {' & '}
            <Text
              style={{ color: colors.brand.primary }}
              onPress={() => openExternalLink('https://kadhaishorts.com/privacy')}
            >
              Privacy Policy
            </Text>
          </Text>
        </View>
      </View>

      {/* Country picker modal */}
      <Modal
        transparent
        visible={modalVisible}
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={() => setModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback onPress={() => {}}>
              <View style={styles.modalContent}>
                {COUNTRY_CODES.map((item, index) => (
                  <TouchableOpacity
                    key={item.code}
                    style={[
                      styles.modalItem,
                      index < COUNTRY_CODES.length - 1 && styles.modalItemBorder,
                    ]}
                    onPress={() => {
                      setSelectedCountry(item);
                      setModalVisible(false);
                      if (phone.length > item.phoneLength)
                        setPhone(phone.substring(0, item.phoneLength));
                      if (errors.phone) setErrors({});
                    }}
                  >
                    <Text style={styles.modalFlag}>{item.flag}</Text>
                    <Text style={styles.modalItemText}>
                      {item.name} ({item.dial_code})
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  coverWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  content: {
    paddingHorizontal: scaleSize(24),
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: scaleSize(32),
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: scaleSize(50),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    height: scaleSize(52),
    paddingLeft: scaleSize(16),
    paddingRight: scaleSize(5),
    marginBottom: scaleSize(4),
  },
  flagButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(4),
    paddingRight: scaleSize(8),
  },
  flagText: {
    fontSize: scaleFontSize(18),
  },
  dialCodeText: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(15),
    fontWeight: '500',
  },
  divider: {
    width: 1,
    height: scaleSize(20),
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: scaleSize(10),
  },
  textInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: scaleFontSize(15),
    paddingVertical: 0,
  },
  arrowButton: {
    width: scaleSize(42),
    height: scaleSize(42),
    borderRadius: scaleSize(21),
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowButtonLoading: {
    backgroundColor: '#FFFFFFFF',
    opacity: 0.7,
  },
  errorText: {
    color: '#FF4D6A',
    fontSize: scaleFontSize(12),
    marginTop: scaleSize(4),
    marginLeft: scaleSize(16),
    marginBottom: scaleSize(4),
  },
  orContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: scaleSize(20),
    gap: scaleSize(10),
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  orText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: scaleFontSize(13),
  },
  socialRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: scaleSize(20),
    marginBottom: scaleSize(28),
  },
  socialButton: {
    width: scaleSize(56),
    height: scaleSize(56),
    borderRadius: scaleSize(28),
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  termsText: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: scaleFontSize(12),
    textAlign: 'center',
    lineHeight: scaleFontSize(18),
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    paddingHorizontal: scaleSize(24),
  },
  modalContent: {
    backgroundColor: '#1A1A1A',
    borderRadius: scaleSize(12),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: scaleSize(14),
    paddingHorizontal: scaleSize(16),
    gap: scaleSize(10),
  },
  modalItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  modalFlag: {
    fontSize: scaleFontSize(20),
  },
  modalItemText: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(15),
  },
});

export default LoginPage;
