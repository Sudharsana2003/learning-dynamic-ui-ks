import React, { useState, useRef, useEffect, useContext } from 'react';
import { View, TextInput, Alert, AppState, Pressable, Clipboard, Image } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import StyledSolidButton from '../components/StyledSolidButton';
import { useNavigation, useRoute } from '@react-navigation/native';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';
import MobileIcon from '@assets/loginVerification/Mobile-Illustration-OTP.svg';
import { typography } from 'theme/typography';
import { verifyOtp, verifyOtpWithIntegrity, sendOtp } from 'api/auth';
import * as SecureStore from 'expo-secure-store';
import { otpSchema } from '../schemas/validationSchemas';
import { getErrorMessage } from 'utils/error.';
import { AuthContext } from '../contexts/AuthContext';
import { resetAuthErrorHandling } from '../api/apiClient';
import { useTranslation } from 'react-i18next';
import KeyboardAwareContainer from '../components/KeyboardAwareContainer';
import { identifyUser, trackEvent } from '../services/posthog';
import { Platform } from 'react-native';
import { scaleSize } from '../utils/responsiveUtils';
import { prepareAuthWithIntegrity, validateAuthIntegrity } from '@/utils/authIntegrity';
import { getPendingReferralCode, clearPendingReferralCode } from '@/utils/pendingReferral';
import * as Device from 'expo-device';
import { useTheme } from '../contexts/ThemeContext';
import { usePopup } from '../contexts/PopupContext';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

const OTP_LENGTH = 6;

const OtpVerificationScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { signIn } = useContext(AuthContext);
  const { colors, isDark } = useTheme();
  const { showPopupWithAutoClose } = usePopup();

  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [errors, setErrors] = useState<{ otp?: string }>({});
  const inputRefs = useRef<TextInput[]>([]);
  const [timer, setTimer] = useState(59);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const route = useRoute<any>();

  const { verificationId, phoneNumber, countryCode } = route.params;
  const [currentVerificationId, setCurrentVerificationId] = useState(verificationId);

  // Prevent double OTP verification (race between paste auto-fill and useEffect trigger)
  const isVerifyingRef = useRef(false);

  // Track when OTP was generated for expiry detection on foreground return
  const otpGeneratedAtRef = useRef(Date.now());

  // Detect OTP expiry when app returns from background (>5 minutes)
  useEffect(() => {
    const OTP_EXPIRY_MS = 5 * 60 * 1000;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const elapsed = Date.now() - otpGeneratedAtRef.current;
        if (elapsed >= OTP_EXPIRY_MS) {
          setErrors({
            otp: t('otp_verification_screen.otp_expired') || 'OTP has expired. Please resend.',
          });
          setOtp(Array(OTP_LENGTH).fill(''));
          setTimer(0);
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleChange = (text: string, index: number) => {
    if (otp.every((otp) => otp.trim() !== '')) {
      return;
    }
    setErrors({});
    if (text.length > 1) {
      return setOtpFromString(text);
    }
    const newOtp = [...otp];
    newOtp[index] = text.replace(/[^0-9]/g, '');
    setOtp(newOtp);
    if (text && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  useEffect(() => {
    if (otp.every((otp) => otp.trim() !== '')) {
      handleVerify();
    }
  }, [otp]);

  const setOtpFromString = (value: string) => {
    const onlyDigits = value.replace(/\D/g, '');
    if (!onlyDigits) return;
    const next = Array(OTP_LENGTH)
      .fill('')
      .map((_, i) => onlyDigits[i] ?? '');
    setOtp(next);
    const firstEmptyIndex = next.findIndex((d) => !d);
    const focusIndex = firstEmptyIndex === -1 ? OTP_LENGTH - 1 : firstEmptyIndex;
    inputRefs.current[focusIndex]?.focus();
  };

  const handleKeyPress = (key: string, index: number) => {
    setErrors({});
    if (key === 'Backspace') {
      if (otp[index]) {
        const newOtp = [...otp];
        newOtp[index] = '';
        setOtp(newOtp);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
        const newOtp = [...otp];
        newOtp[index - 1] = '';
        setOtp(newOtp);
      }
    }
  };

  const handleVerify = async () => {
    if (isVerifyingRef.current) return;
    isVerifyingRef.current = true;
    setErrors({});
    try {
      await otpSchema.validate({ otp }, { abortEarly: false });
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      err.inner?.forEach((e: any) => {
        if (e.path && !fieldErrors[e.path]) {
          fieldErrors[e.path] = e.message;
        }
      });
      setErrors(fieldErrors);
      isVerifyingRef.current = false;
      return;
    }
    setLoading(true);
    try {
      const code = otp.join('');
      const fullPhoneNumber = `${countryCode.replace('+', '')}${phoneNumber}`;
      const pendingReferralCode = await getPendingReferralCode();

      // Try enhanced authentication with App Integrity first
      try {
        const device_id = (await Device.getDeviceTypeAsync()).toString();

        // Prepare authentication with integrity
        const authWithIntegrity = await prepareAuthWithIntegrity({
          otp_code: code,
          verificationId: currentVerificationId,
          phoneNumber: fullPhoneNumber,
          device_id,
        });

        // Validate integrity result (client-side check)
        const validation = validateAuthIntegrity(authWithIntegrity);

        if (!validation.shouldProceed) {
          Alert.alert(
            t('otp_verification_screen.security_check_failed_title') || 'Security Check Failed',
            t('otp_verification_screen.security_check_failed_message') ||
              'Unable to verify app integrity. Please try again or contact support if the issue persists.',
            [{ text: 'OK' }]
          );
          setLoading(false);
          return;
        }

        // Log security risk level if medium or high
        if (validation.riskLevel !== 'low') {
          console.warn(`[Auth] Proceeding with ${validation.riskLevel} risk: ${validation.reason}`);
        }

        // Try integrity-enhanced endpoint first
        const res = await verifyOtpWithIntegrity(
          currentVerificationId,
          fullPhoneNumber,
          code,
          device_id,
          pendingReferralCode
        );

        if (res?.data?.verified && res?.data?.access) {
          await SecureStore.setItemAsync('accessToken', res.data.access);
          await SecureStore.setItemAsync('refreshToken', res.data.refresh);
          await SecureStore.setItemAsync('userId', String(res.data.user));

          // Track user login in PostHog
          await identifyUser(String(res.data.user), {
            phone: fullPhoneNumber,
          });

          await trackEvent('user_logged_in_mobile', {
            login_method: 'phone_otp_with_integrity',
            platform: Platform.OS,
            integrity_supported: authWithIntegrity.integrity_supported,
            integrity_platform: authWithIntegrity.integrity_platform,
          });

          // Link user to RevenueCat for purchase tracking
          try {
            const { safePurchases } = await import('../utils/nativeModuleGuards');
            await safePurchases.logIn(String(res.data.user));
            console.log('[RevenueCat] User logged in:', res.data.user);
          } catch (error) {
            console.warn('[RevenueCat] Failed to log in user:', error);
          }

          // Reset auth error handling flag on successful login
          resetAuthErrorHandling();

          if (pendingReferralCode) await clearPendingReferralCode();

          // Flip authenticated flag
          await signIn(res.data.access);

          navigation.navigate('VerificationSuccessScreen');
        } else {
          setErrors({
            otp: res?.data?.message || t('otp_verification_screen.invalid_otp'),
          });
        }
      } catch (integrityError) {
        console.warn(
          '[Auth] Integrity-enhanced login failed, falling back to standard login:',
          integrityError
        );

        // Fallback to standard OTP verification
        const res = await verifyOtp(
          currentVerificationId,
          fullPhoneNumber,
          code,
          pendingReferralCode
        );

        if (res?.data?.verified && res?.data?.access) {
          await SecureStore.setItemAsync('accessToken', res.data.access);
          await SecureStore.setItemAsync('refreshToken', res.data.refresh);
          await SecureStore.setItemAsync('userId', String(res.data.user));

          // Track user login in PostHog
          await identifyUser(String(res.data.user), {
            phone: fullPhoneNumber,
          });

          await trackEvent('user_logged_in_mobile', {
            login_method: 'phone_otp_fallback',
            platform: Platform.OS,
          });

          // Link user to RevenueCat for purchase tracking
          try {
            const { safePurchases } = await import('../utils/nativeModuleGuards');
            await safePurchases.logIn(String(res.data.user));
            console.log('[RevenueCat] User logged in:', res.data.user);
          } catch (error) {
            console.warn('[RevenueCat] Failed to log in user:', error);
          }

          // Reset auth error handling flag on successful login
          resetAuthErrorHandling();
          if (pendingReferralCode) await clearPendingReferralCode();

          // Flip authenticated flag
          await signIn(res.data.access);

          navigation.navigate('VerificationSuccessScreen');
        } else {
          setErrors({
            otp: res?.data?.message || t('otp_verification_screen.invalid_otp'),
          });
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
      setOtpFromString(digits);
    } else {
      showPopupWithAutoClose({
        title: t('otp_verification_screen.clipboard_empty_title') || 'Nothing to Paste',
        message:
          t('otp_verification_screen.clipboard_empty_message') ||
          'No OTP found in clipboard. Please copy your OTP and try again.',
        type: 'warning',
        primaryAction: {
          text: 'OK',
          onPress: () => {},
        },
      });
    }
  };

  const handleResendOtp = async () => {
    if (timer > 0) return;
    setResending(true);
    setErrors({});
    try {
      const countryCodeNumber = countryCode?.replace('+', '') || '91';
      const res = await sendOtp(countryCodeNumber, phoneNumber, undefined, undefined, true);

      if (res?.data) {
        const newVerificationId = res?.data?.data?.verificationId;
        if (newVerificationId) {
          setCurrentVerificationId(String(newVerificationId));
        }
        setOtp(Array(OTP_LENGTH).fill(''));
        inputRefs.current[0]?.focus();
        setTimer(59);
        otpGeneratedAtRef.current = Date.now();
      } else {
        setErrors({
          otp: res?.data?.message || t('otp_verification_screen.failed_to_resend_otp'),
        });
      }
    } catch (err) {
      setErrors({
        otp: getErrorMessage(err) || t('otp_verification_screen.failed_to_resend_otp'),
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <KeyboardAwareContainer
      style={{ flex: 1, backgroundColor: colors.background.primary }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24 }}
      footer={
        <View style={{ marginBottom: Platform.OS === 'ios' ? scaleSize(0) : scaleSize(54) }}>
          <StyledSolidButton
            title={String(t('otp_verification_screen.verify_otp_button'))}
            onPress={handleVerify}
            loading={loading}
            disabled={otp.some((d) => !d)}
          />
        </View>
      }
    >
      <View>
        <View style={{ marginBottom: 8, alignItems: 'center' }}>
          <Image
            source={KS_HORIZONTAL_LOGO}
            style={{ width: 200, height: 60, resizeMode: 'contain' }}
          />
        </View>

        <View
          style={{
            height: 1,
            backgroundColor: colors.border.primary,
            marginBottom: 24,
          }}
        />

        <View style={{ marginBottom: 16, alignItems: 'center' }}>
          <MobileIcon width={115} height={115} />
        </View>

        <GlobalText style={[typography.heading1, { marginBottom: 8, color: colors.text.primary }]}>
          {t('otp_verification_screen.title')}
        </GlobalText>
        <GlobalText
          style={[typography.smallText, { marginBottom: 16, color: colors.text.secondary }]}
        >
          {t('otp_verification_screen.subtitle')}
        </GlobalText>

        <GlobalText style={[typography.heading2, { marginBottom: 15, color: colors.text.primary }]}>
          {t('otp_verification_screen.verification_code_label')}
        </GlobalText>

        <View style={{ flexDirection: 'row', marginBottom: 5 }}>
          {otp.map((digit, index) => (
            <TextInput
              key={index}
              style={{
                flex: 1,
                height: 50,
                borderWidth: 1,
                borderColor: errors.otp ? colors.status.error : colors.border.input,
                borderRadius: 8,
                textAlign: 'center',
                color: colors.text.muted,
                fontSize: 16,
                marginHorizontal: 3,
                backgroundColor: colors.background.input,
              }}
              keyboardType="numeric"
              maxLength={6}
              value={digit}
              onChangeText={(text) => handleChange(text, index)}
              onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, index)}
              contextMenuHidden={false}
              selectTextOnFocus
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              ref={(ref) => {
                if (ref) inputRefs.current[index] = ref;
              }}
            />
          ))}
        </View>

        {errors.otp && (
          <GlobalText
            style={[typography.smallText, { color: colors.status.error, marginBottom: 10 }]}
          >
            {errors.otp}
          </GlobalText>
        )}

        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 8,
          }}
        >
          <Pressable
            onPress={handlePasteFromClipboard}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 6,
              backgroundColor: 'transparent',
              minHeight: 36,
              opacity: pressed ? 0.8 : 1,
              transform: [{ scale: pressed ? 0.95 : 1 }],
            })}
            accessibilityRole="button"
            accessibilityLabel={t('otp_verification_screen.paste')}
          >
            <MaterialIcons name="content-paste" size={14} color={colors.text.secondary} />
            <GlobalText
              style={[
                typography.smallText,
                { color: colors.text.secondary, marginLeft: 4, fontSize: 11 },
              ]}
            >
              {t('otp_verification_screen.paste')}
            </GlobalText>
          </Pressable>
          <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
            {t('otp_verification_screen.timer', {
              timer: timer.toString().padStart(2, '0'),
            })}
          </GlobalText>
        </View>

        <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
          {t('otp_verification_screen.didnt_receive_otp')}
          <GlobalText
            style={{
              color: timer === 0 ? colors.status.error : colors.status.success,
            }}
            onPress={handleResendOtp}
          >
            {' '}
            {resending
              ? t('otp_verification_screen.sending_otp')
              : t('otp_verification_screen.resend_otp')}
          </GlobalText>
        </GlobalText>
        <View style={{ height: 24 }} />
      </View>
    </KeyboardAwareContainer>
  );
};

export default OtpVerificationScreen;
