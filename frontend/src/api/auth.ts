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

export async function updateUserLanguages(
  language_codes: string[]
): Promise<void> {
  return apiClient.post("/user/update_language/", { language_codes });
}

export async function getLanguages(): Promise<any> {
  return apiClient.get("/languages/");
}

export const getUserProfile = () => apiClient.get("/user/profile/");

export const updateUserProfile = (profileData: {
  full_name?: string;
  image?: string;
}) => apiClient.patch("/user/profile/update/", profileData);

// Token validation - checks if the stored token is still valid
export const validateToken = () => apiClient.get("/user/validate_token/");
