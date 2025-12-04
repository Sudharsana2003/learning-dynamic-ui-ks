import apiClient from "api/apiClient";
import { getDeviceInfo, getNetworkInfo } from "@/utils/deviceInfo";

export const checkUserExists = (phone_number: string) =>
  apiClient.post("/user/check_user_exists/", { phone_number });

export const sendOtp = (
  country_code: string,
  phone_number: string,
  full_name?: string,
  date_of_birth?: string
) =>
  apiClient.post("/user/send_otp/", {
    country_code,
    phone_number,
    ...(full_name && { full_name }),
    ...(date_of_birth && { date_of_birth }),
  });

export const verifyOtp = async (
  verificationId: string,
  phoneNumber: string,
  otp_code: string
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
    
    return apiClient.post("/user/verify_otp/", {
      verificationId,
      otp_code,
      phoneNumber,
      device_info,
    });
  } catch (error) {
    console.error("[Auth] Failed to collect device info:", error);
    // Still proceed with login even if device info collection fails
    return apiClient.post("/user/verify_otp/", {
      verificationId,
      otp_code,
      phoneNumber,
    });
  }
};

export async function updateUserLanguage(language_code: string): Promise<void> {
  return apiClient.post("/user/update_language/", { language_code });
}

export async function updateAppLanguage(app_language_code: string | null): Promise<void> {
  return apiClient.post("/user/update_language/", { 
    app_language_code: app_language_code === null ? 'system_default' : app_language_code 
  });
}

export async function getLanguages(): Promise<any> {
  return apiClient.get("/languages/");
}

export async function getTranslationLanguages(): Promise<any> {
  return apiClient.get("/languages/translations/");
}

// Token validation - checks if the stored token is still valid
export const validateToken = () => apiClient.get("/user/validate_token/");

// Token refresh - gets new access token using refresh token
export const refreshToken = (refresh: string) =>
  apiClient.post("/user/token/refresh/", { refresh });
