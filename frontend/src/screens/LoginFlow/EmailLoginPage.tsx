import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  StyleSheet,
  Platform,
  Image,
  KeyboardAvoidingView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { checkEmailExists, sendEmailOtp } from '@/api/auth';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

import LogoSvg from '@assets/login/Logo.svg';
import ArrowSvg from '@assets/login/Arrow.svg';
import BackArrowSvg from '@assets/login/BackArrow.svg';

const COVER_IMAGE = require('@assets/login/CoverImage.png');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EmailLoginPage: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string }>({});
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

  const validateEmail = (value: string) => EMAIL_REGEX.test(value.trim());

  const handleContinue = async () => {
    setErrors({});

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setErrors({ email: 'Email is required' });
      return;
    }
    if (!validateEmail(trimmedEmail)) {
      setErrors({ email: 'Please enter a valid email address' });
      return;
    }

    setLoading(true);
    try {
      const res = await checkEmailExists(trimmedEmail);

      if (res.data.exists && res.data.is_active === false) {
        setErrors({ email: res.data.error || 'This account has been deactivated.' });
        return;
      }

      if (Platform.OS === 'android') Keyboard.dismiss();

      if (res.data.exists) {
        const otpRes = await sendEmailOtp(trimmedEmail);
        navigation.navigate('OTPPage', {
          verificationId: String(otpRes?.data?.data?.verificationId),
          email: trimmedEmail,
          loginMethod: 'email',
        });
      } else {
        // New user — navigate to AddUserInfoScreen like phone login
        await AsyncStorage.setItem('isNewUser', 'true');
        navigation.navigate('AddUserInfoScreen', { email: trimmedEmail });
      }
    } catch (err: any) {
      if (err?.response?.status === 403 && err?.response?.data?.code === 'account_deactivated') {
        setErrors({ email: err.response.data.error || 'This account has been deactivated.' });
        return;
      }
      let errorMessage = 'Unable to verify email. Please try again.';
      if (!err?.response) {
        errorMessage = 'Please check your internet connection and try again.';
      } else if (err?.response?.data) {
        if (typeof err.response.data === 'string') errorMessage = err.response.data;
        else if (err.response.data.error) errorMessage = err.response.data.error;
        else if (err.response.data.message) errorMessage = err.response.data.message;
      }
      setErrors({ email: errorMessage });
    } finally {
      setLoading(false);
    }
  };

  const isEmailValid = validateEmail(email.trim());
  const canSubmit = isEmailValid;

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
            { paddingBottom: keyboardVisible ? scaleSize(24) : insets.bottom + scaleSize(230) },
          ]}
        >
          {/* Logo */}
          <View style={styles.logoContainer}>
            <LogoSvg width={scaleSize(280)} height={scaleSize(110)} />
          </View>

          {/* Back button */}
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.7}
          >
            <BackArrowSvg width={scaleSize(18)} height={scaleSize(18)} />
          </TouchableOpacity>

          {/* Email input */}
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.textInput}
              placeholder="Enter email address"
              placeholderTextColor="rgba(255,255,255,0.35)"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (errors.email) setErrors({});
              }}
              onSubmitEditing={canSubmit ? handleContinue : undefined}
            />
            <TouchableOpacity
              style={[
                styles.arrowButton,
                canSubmit &&
                  !loading && [styles.arrowButtonActive, { backgroundColor: colors.brand.primary }],
              ]}
              onPress={handleContinue}
              disabled={loading}
              activeOpacity={0.8}
            >
              <ArrowSvg width={scaleSize(42)} height={scaleSize(42)} />
            </TouchableOpacity>
          </View>

          {errors.email ? <Text style={styles.errorText}>{errors.email}</Text> : null}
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
    borderColor: 'rgba(255,255,255,0.15)',
    height: scaleSize(52),
    paddingLeft: scaleSize(16),
    paddingRight: scaleSize(5),
    marginBottom: scaleSize(4),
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
    borderRadius: scaleSize(10),
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowButtonActive: {},
  errorText: {
    color: '#FF4D6A',
    fontSize: scaleFontSize(12),
    marginTop: scaleSize(4),
    marginLeft: scaleSize(16),
    marginBottom: scaleSize(4),
  },
});

export default EmailLoginPage;
