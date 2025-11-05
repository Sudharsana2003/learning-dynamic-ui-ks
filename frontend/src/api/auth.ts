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
    console.log("[Auth] Collecting device info...");
    const deviceInfo = await getDeviceInfo();
    console.log("[Auth] Device info collected:", JSON.stringify(deviceInfo, null, 2));
    
    const networkInfo = await getNetworkInfo();
    console.log("[Auth] Network info collected:", JSON.stringify(networkInfo, null, 2));
    
    // Combine device and network info
    const device_info = {
      ...deviceInfo,
      ...networkInfo,
    };
    
    console.log("[Auth] Sending device_info to backend:", JSON.stringify(device_info, null, 2));
    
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

export async function getLanguages(): Promise<any> {
  return apiClient.get("/languages/");
}

// Token validation - checks if the stored token is still valid
export const validateToken = () => apiClient.get("/user/validate_token/");

// Token refresh - gets new access token using refresh token
export const refreshToken = (refresh: string) =>
  apiClient.post("/user/token/refresh/", { refresh });
