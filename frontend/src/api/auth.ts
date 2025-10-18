import apiClient from "api/apiClient";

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
