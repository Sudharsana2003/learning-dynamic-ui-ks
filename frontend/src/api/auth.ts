import apiClient from "./apiClient";
import { LanguageCode } from '../manualData/language';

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

export const verifyOtp = (
  verificationId: string,
  phoneNumber: string,
  otp_code: string
) =>
  apiClient.post("/user/verify_otp/", {
    verificationId,
    otp_code,
    phoneNumber,
  });

export async function updateUserLanguage(language: LanguageCode): Promise<void> {
  return apiClient.post('/user/update_language/', { language });
}

export const getUserProfile = () =>
  apiClient.get("/user/profile/");

export const updateUserProfile = (profileData: {
  full_name?: string;
  image?: string;
}) =>
  apiClient.patch("/user/profile/update/", profileData);