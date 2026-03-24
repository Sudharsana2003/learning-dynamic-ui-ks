import apiClient from 'api/apiClient';
import { getDeviceInfo, getNetworkInfo } from '@/utils/deviceInfo';
import { prepareAuthWithIntegrity } from '@/utils/authIntegrity';
import * as Device from 'expo-device';

export const checkUserExists = (phone_number: string) =>
  apiClient.post('/user/check_user_exists/', { phone_number });

export const sendOtp = (
  country_code: string,
  phone_number: string,
  full_name?: string,
  date_of_birth?: string,
  is_resend?: boolean
) =>
  apiClient.post('/user/send_otp/', {
    country_code,
    phone_number,
    ...(full_name && { full_name }),
    ...(date_of_birth && { date_of_birth }),
    ...(is_resend && { is_resend: true }),
  });

export const verifyOtp = async (
  verificationId: string,
  phoneNumber: string,
  otp_code: string,
  referral_code?: string | null
) => {
  try {
    // Collect device and network information
    const deviceInfo = await getDeviceInfo();

    const networkInfo = await getNetworkInfo();

    // Combine device and network info
    const device_info = {
      ...deviceInfo,
      ...networkInfo,
    };

    return apiClient.post('/user/verify_otp/', {
      verificationId,
      otp_code,
      phoneNumber,
      device_info,
      ...(referral_code ? { referral_code } : {}),
    });
  } catch (error) {
    console.error('[Auth] Failed to collect device info:', error);
    // Still proceed with login even if device info collection fails
    return apiClient.post('/user/verify_otp/', {
      verificationId,
      otp_code,
      phoneNumber,
      ...(referral_code ? { referral_code } : {}),
    });
  }
};

/**
 * Verify OTP with App Integrity verification
 * Uses unified endpoint - server decides enforcement based on feature flag
 */
export const verifyOtpWithIntegrity = async (
  verificationId: string,
  phoneNumber: string,
  otp_code: string,
  device_id?: string,
  referral_code?: string | null
) => {
  console.log('🔐 [API] verifyOtpWithIntegrity called');
  console.log('🔐 [API] Phone:', phoneNumber);

  try {
    // Prepare authentication with integrity
    const authData = await prepareAuthWithIntegrity({
      otp_code,
      verificationId,
      phoneNumber,
      device_id: device_id || (await Device.getDeviceTypeAsync()).toString(),
    });

    console.log('🔐 [API] Auth data prepared:', {
      hasIntegrityToken: !!authData.integrity_token,
      platform: authData.integrity_platform,
      supported: authData.integrity_supported,
    });

    // Collect device and network information
    const deviceInfo = await getDeviceInfo();
    const networkInfo = await getNetworkInfo();

    // Combine all data
    const device_info = {
      ...deviceInfo,
      ...networkInfo,
    };

    const requestData = {
      ...authData,
      device_info,
      ...(referral_code ? { referral_code } : {}),
    };

    console.log('🔐 [API] Sending request to /user/verify_otp/ (unified endpoint)');
    console.log('🔐 [API] Request includes:', {
      otp_code: '***',
      phoneNumber: authData.phoneNumber,
      integrity_token: authData.integrity_token ? 'present' : 'missing',
      integrity_platform: authData.integrity_platform,
      integrity_supported: authData.integrity_supported,
    });

    // Use unified endpoint - server enforces integrity based on feature flag
    const response = await apiClient.post('/user/verify_otp/', requestData);

    console.log('✅ [API] Response received:', {
      verified: response?.data?.verified,
      hasAccessToken: !!response?.data?.access,
    });

    return response;
  } catch (error) {
    console.error('[Auth] Failed to verify OTP with integrity:', error);
    throw error;
  }
};

export async function updateUserLanguage(language_code: string): Promise<void> {
  return apiClient.post('/user/update_language/', { language_code });
}

export async function updateAppLanguage(app_language_code: string | null): Promise<void> {
  return apiClient.post('/user/update_language/', {
    app_language_code: app_language_code === null ? 'system_default' : app_language_code,
  });
}

export async function getLanguages(): Promise<any> {
  return apiClient.get('/languages/');
}

export async function getTranslationLanguages(): Promise<any> {
  return apiClient.get('/languages/translations/');
}

export const appleSignIn = (
  identity_token: string,
  full_name?: string,
  email?: string,
  device_info?: Record<string, any>,
  referral_code?: string | null
) =>
  apiClient.post('/user/apple_auth/', {
    identity_token,
    ...(full_name && { full_name }),
    ...(email && { email }),
    ...(device_info && { device_info }),
    ...(referral_code && { referral_code }),
  });

export const googleSignIn = (
  id_token: string,
  full_name?: string,
  email?: string,
  device_info?: Record<string, any>,
  referral_code?: string | null
) =>
  apiClient.post('/user/google_auth/', {
    id_token,
    ...(full_name && { full_name }),
    ...(email && { email }),
    ...(device_info && { device_info }),
    ...(referral_code && { referral_code }),
  });

// Email authentication
export const checkEmailExists = (email: string) =>
  apiClient.post('/user/check_email_exists/', { email });

export const sendEmailOtp = (email: string, full_name?: string, date_of_birth?: string) =>
  apiClient.post('/user/send_email_otp/', {
    email,
    ...(full_name && { full_name }),
    ...(date_of_birth && { date_of_birth }),
  });

export const verifyEmailOtp = async (
  verificationId: string,
  email: string,
  otp_code: string,
  referral_code?: string | null
) => {
  try {
    const deviceInfo = await getDeviceInfo();
    const networkInfo = await getNetworkInfo();
    const device_info = { ...deviceInfo, ...networkInfo };

    return apiClient.post('/user/verify_email_otp/', {
      verificationId,
      otp_code,
      email,
      device_info,
      ...(referral_code ? { referral_code } : {}),
    });
  } catch (error) {
    console.error('[Auth] Failed to collect device info:', error);
    return apiClient.post('/user/verify_email_otp/', {
      verificationId,
      otp_code,
      email,
      ...(referral_code ? { referral_code } : {}),
    });
  }
};

export const resendEmailOtp = (email: string) => apiClient.post('/user/send_email_otp/', { email });

// Token validation - checks if the stored token is still valid
export const validateToken = () => apiClient.get('/user/validate_token/');

// Token refresh - gets new access token using refresh token
// Server enforces integrity based on feature flag when integrityData is provided
export const refreshToken = (refresh: string, integrityData?: any) =>
  apiClient.post('/user/token/refresh/', {
    refresh,
    ...integrityData,
  });
