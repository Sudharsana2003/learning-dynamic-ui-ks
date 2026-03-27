import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  TextInput,
  Alert,
  AppState,
  Pressable,
  Clipboard,
  StyleSheet,
  Platform,
  Image,
  KeyboardAvoidingView,
  TouchableOpacity,
  Text,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import {
  verifyOtp,
  verifyOtpWithIntegrity,
  sendOtp,
  verifyEmailOtp,
  resendEmailOtp,
} from 'api/auth';
import * as SecureStore from 'expo-secure-store';
import { getPendingReferralCode, clearPendingReferralCode } from '@/utils/pendingReferral';
import { otpSchema } from '@/schemas/validationSchemas';
import { getErrorMessage } from 'utils/error.';
import { resetAuthErrorHandling } from '@/api/apiClient';
import { identifyUser, trackEvent } from '@/services/posthog';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { prepareAuthWithIntegrity, validateAuthIntegrity } from '@/utils/authIntegrity';
import * as Device from 'expo-device';
import { usePopup } from '@/contexts/PopupContext';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import ArrowSvg from '@assets/login/Arrow.svg';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';
import { useTheme } from '@/contexts/ThemeContext';
import BackArrowSvg from '@assets/login/BackArrow.svg';

const COVER_IMAGE = require('@assets/login/CoverImage.png');
const OTP_LENGTH = 6;

const OTPPage: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { showPopupWithAutoClose } = usePopup();
  const insets = useSafeAreaInsets();

  const [otp, setOtp] = useState('');
  const [errors, setErrors] = useState<{ otp?: string }>({});
  const [isFocused, setIsFocused] = useState(false);
  const [timer, setTimer] = useState(59);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const route = useRoute<any>();

  const { verificationId, phoneNumber, countryCode, email, loginMethod } = route.params;
  const isEmailLogin = loginMethod === 'email';
  const [currentVerificationId, setCurrentVerificationId] = useState(verificationId);

  const isVerifyingRef = useRef(false);
  const otpGeneratedAtRef = useRef(Date.now());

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

  useEffect(() => {
    const OTP_EXPIRY_MS = 5 * 60 * 1000;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const elapsed = Date.now() - otpGeneratedAtRef.current;
        if (elapsed >= OTP_EXPIRY_MS) {
          setErrors({ otp: t('otp_verification_screen.otp_expired') });
          setOtp('');
          setTimer(0);
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((prev) => prev - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleChange = (text: string) => {
    const numeric = text.replace(/[^0-9]/g, '');
    if (numeric.length <= OTP_LENGTH) {
      setOtp(numeric);
      if (errors.otp && numeric.length > 0) setErrors({});
    }
  };

  const handleVerify = async () => {
    if (isVerifyingRef.current) return;
    isVerifyingRef.current = true;
    setErrors({});

    if (otp.length < OTP_LENGTH) {
      setErrors({ otp: 'Please enter all 6 digits' });
      isVerifyingRef.current = false;
      return;
    }

    const otpArray = otp.split('');

    try {
      await otpSchema.validate({ otp: otpArray }, { abortEarly: false });
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      if (err.inner?.length > 0) {
        err.inner.forEach((e: any) => {
          if (e.path && !fieldErrors[e.path]) fieldErrors[e.path] = e.message;
        });
      } else {
        fieldErrors[err.path || 'otp'] = err.message;
      }
      setErrors(fieldErrors);
      isVerifyingRef.current = false;
      return;
    }

    setLoading(true);
    try {
      const code = otp;
      const pendingReferralCode = await getPendingReferralCode();

      if (isEmailLogin) {
        // Email OTP verification
        const res = await verifyEmailOtp(currentVerificationId, email, code, pendingReferralCode);

        if (res?.data?.verified && res?.data?.access) {
          if (pendingReferralCode) await clearPendingReferralCode();
          await SecureStore.setItemAsync('accessToken', res.data.access);
          await SecureStore.setItemAsync('refreshToken', res.data.refresh);
          await SecureStore.setItemAsync('userId', String(res.data.user));
          await identifyUser(String(res.data.user), { email });
          await trackEvent('user_logged_in_mobile', {
            login_method: 'email_otp',
            platform: Platform.OS,
          });
          try {
            const { safePurchases } = await import('@/utils/nativeModuleGuards');
            await safePurchases.logIn(String(res.data.user));
          } catch (error) {
            console.warn('[RevenueCat] Failed to log in user:', error);
          }
          resetAuthErrorHandling();
          Keyboard.dismiss();
          navigation.navigate('VerificationPage', { accessToken: res.data.access });
        } else {
          setErrors({ otp: res?.data?.message || t('otp_verification_screen.invalid_otp') });
        }
      } else {
        // Phone OTP verification (existing flow)
        const fullPhoneNumber = `${countryCode.replace('+', '')}${phoneNumber}`;

        try {
          const device_id = (await Device.getDeviceTypeAsync()).toString();
          const authWithIntegrity = await prepareAuthWithIntegrity({
            otp_code: code,
            verificationId: currentVerificationId,
            phoneNumber: fullPhoneNumber,
            device_id,
          });
          const validation = validateAuthIntegrity(authWithIntegrity);

          if (!validation.shouldProceed) {
            Alert.alert(
              'Security Check Failed',
              'Unable to verify app integrity. Please try again or contact support if the issue persists.',
              [{ text: 'OK' }]
            );
            setLoading(false);
            return;
          }

          if (validation.riskLevel !== 'low') {
            console.warn(
              `[Auth] Proceeding with ${validation.riskLevel} risk: ${validation.reason}`
            );
          }

          const res = await verifyOtpWithIntegrity(
            currentVerificationId,
            fullPhoneNumber,
            code,
            device_id,
            pendingReferralCode
          );

          if (res?.data?.verified && res?.data?.access) {
            if (pendingReferralCode) await clearPendingReferralCode();
            await SecureStore.setItemAsync('accessToken', res.data.access);
            await SecureStore.setItemAsync('refreshToken', res.data.refresh);
            await SecureStore.setItemAsync('userId', String(res.data.user));
            await identifyUser(String(res.data.user), { phone: fullPhoneNumber });
            await trackEvent('user_logged_in_mobile', {
              login_method: 'phone_otp_with_integrity',
              platform: Platform.OS,
              integrity_supported: authWithIntegrity.integrity_supported,
              integrity_platform: authWithIntegrity.integrity_platform,
            });
            try {
              const { safePurchases } = await import('@/utils/nativeModuleGuards');
              await safePurchases.logIn(String(res.data.user));
              console.log('[RevenueCat] User logged in:', res.data.user);
            } catch (error) {
              console.warn('[RevenueCat] Failed to log in user:', error);
            }
            resetAuthErrorHandling();
            Keyboard.dismiss();
            navigation.navigate('VerificationPage', { accessToken: res.data.access });
          } else {
            setErrors({ otp: res?.data?.message || t('otp_verification_screen.invalid_otp') });
          }
        } catch (integrityError) {
          console.warn(
            '[Auth] Integrity-enhanced login failed, falling back to standard login:',
            integrityError
          );

          const res = await verifyOtp(
            currentVerificationId,
            fullPhoneNumber,
            code,
            pendingReferralCode
          );

          if (res?.data?.verified && res?.data?.access) {
            if (pendingReferralCode) await clearPendingReferralCode();
            await SecureStore.setItemAsync('accessToken', res.data.access);
            await SecureStore.setItemAsync('refreshToken', res.data.refresh);
            await SecureStore.setItemAsync('userId', String(res.data.user));
            await identifyUser(String(res.data.user), { phone: fullPhoneNumber });
            await trackEvent('user_logged_in_mobile', {
              login_method: 'phone_otp_fallback',
              platform: Platform.OS,
            });
            try {
              const { safePurchases } = await import('@/utils/nativeModuleGuards');
              await safePurchases.logIn(String(res.data.user));
              console.log('[RevenueCat] User logged in:', res.data.user);
            } catch (error) {
              console.warn('[RevenueCat] Failed to log in user:', error);
            }
            resetAuthErrorHandling();
            navigation.navigate('VerificationPage', { accessToken: res.data.access });
          } else {
            setErrors({ otp: res?.data?.message || t('otp_verification_screen.invalid_otp') });
          }
        }
      }
    } catch (err) {
      setErrors({
        otp: getErrorMessage(err) || t('otp_verification_screen.otp_verification_failed'),
      });
    } finally {
      setLoading(false);
      isVerifyingRef.current = false;
    }
  };

  const handlePasteFromClipboard = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const clipboardContent = await Clipboard.getString();
    const digits = clipboardContent.replace(/\D/g, '');
    if (digits.length > 0) {
      setErrors({});
      setOtp(digits.slice(0, OTP_LENGTH));
    } else {
      showPopupWithAutoClose({
        title: t('otp_verification_screen.clipboard_empty_title'),
        message: t('otp_verification_screen.clipboard_empty_message'),
        type: 'warning',
        primaryAction: { text: 'OK', onPress: () => {} },
      });
    }
  };

  const handleResendOtp = async () => {
    if (timer > 0) return;
    setResending(true);
    setErrors({});
    try {
      let res;
      if (isEmailLogin) {
        res = await resendEmailOtp(email);
      } else {
        const countryCodeNumber = countryCode?.replace('+', '') || '91';
        res = await sendOtp(countryCodeNumber, phoneNumber, undefined, undefined, true);
      }

      if (res?.data) {
        const newVerificationId = res?.data?.data?.verificationId;
        if (newVerificationId) setCurrentVerificationId(String(newVerificationId));
        setOtp('');
        inputRef.current?.focus();
        setTimer(59);
        otpGeneratedAtRef.current = Date.now();
      } else {
        setErrors({ otp: res?.data?.message || t('otp_verification_screen.failed_to_resend_otp') });
      }
    } catch (err) {
      setErrors({ otp: getErrorMessage(err) || t('otp_verification_screen.failed_to_resend_otp') });
    } finally {
      setResending(false);
    }
  };

  // Auto-verify when all 6 digits are entered
  useEffect(() => {
    if (otp.length === OTP_LENGTH && !loading) {
      handleVerify();
    }
  }, [otp]);

  const isValidLength = otp.length === OTP_LENGTH;
  const timerStr = `${Math.floor(timer / 60)}:${(timer % 60).toString().padStart(2, '0')}`;

  const inputBorderColor = errors.otp
    ? '#FF4D6A'
    : isFocused || otp.length > 0
      ? colors.brand.primary
      : 'rgba(255,255,255,0.15)';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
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

          {/* Back button */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
          >
            <BackArrowSvg width={scaleSize(18)} height={scaleSize(18)} />
          </TouchableOpacity>

          {/* OTP input */}
          <View
            style={[
              styles.inputWrapper,
              { borderColor: inputBorderColor },
              styles.inputWrapperMargin,
            ]}
          >
            <TextInput
              ref={inputRef}
              style={styles.textInput}
              placeholder="Enter OTP"
              placeholderTextColor="rgba(255,255,255,0.35)"
              keyboardType="number-pad"
              value={otp}
              onChangeText={handleChange}
              maxLength={OTP_LENGTH}
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus={Platform.OS === 'ios'}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onSubmitEditing={handleVerify}
            />
            <TouchableOpacity
              style={[
                styles.arrowButton,
                isValidLength && !loading && { backgroundColor: colors.brand.primary },
                loading && styles.arrowButtonLoading,
              ]}
              onPress={handleVerify}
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

          {errors.otp ? <Text style={styles.errorText}>{errors.otp}</Text> : null}

          {/* Paste + Timer row */}
          <View style={styles.pasteTimerRow}>
            <Pressable
              onPress={handlePasteFromClipboard}
              style={({ pressed }) => [
                styles.pasteRow,
                { opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] },
              ]}
              accessibilityRole="button"
              accessibilityLabel={t('otp_verification_screen.paste')}
            >
              <MaterialIcons name="content-paste" size={14} color="rgba(255,255,255,0.5)" />
              <Text style={styles.pasteText}>{t('otp_verification_screen.paste')}</Text>
            </Pressable>
            <Text style={styles.timerText}>{timerStr}</Text>
          </View>

          {/* Helper text */}
          <Text style={styles.helperText}>
            {isEmailLogin
              ? `We sent a verification code to ${email}`
              : t('otp_verification_screen.info_text')}
          </Text>

          {/* Resend row */}
          <Text style={styles.resendText}>
            {t('otp_verification_screen.didnt_receive_otp')}{' '}
            <Text
              style={[
                styles.resendLink,
                { color: colors.brand.primary },
                timer > 0 && styles.resendLinkDisabled,
              ]}
              onPress={handleResendOtp}
            >
              {resending
                ? t('otp_verification_screen.sending_otp')
                : t('otp_verification_screen.resend_otp')}
            </Text>
          </Text>
        </View>
      </View>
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
    marginBottom: scaleSize(20),
  },
  backButton: {
    marginBottom: scaleSize(20),
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: scaleSize(50),
    borderWidth: 1,
    height: scaleSize(52),
    paddingLeft: scaleSize(16),
    paddingRight: scaleSize(5),
  },
  inputWrapperMargin: {
    marginBottom: scaleSize(16),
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
  arrowButtonActive: {},
  arrowButtonLoading: {
    backgroundColor: '#FFFFFF',
    opacity: 0.7,
  },
  pasteTimerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: scaleSize(4),
  },
  pasteRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pasteText: {
    color: '#FF4D6A',
    fontSize: scaleFontSize(14),
    marginLeft: scaleSize(4),
  },
  helperText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: scaleFontSize(12),
    marginBottom: scaleSize(4),
  },
  timerText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: scaleFontSize(12),
  },
  errorText: {
    color: '#FF4D6A',
    fontSize: scaleFontSize(14),
    marginLeft: scaleSize(4),
    marginBottom: scaleSize(14),
  },
  resendText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: scaleFontSize(12),
  },
  resendLink: {},
  resendLinkDisabled: {
    color: 'rgba(255,255,255,0.3)',
  },
});

export default OTPPage;
