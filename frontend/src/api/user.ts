import apiClient from "api/apiClient";

export const getUserProfile = () => apiClient.get("/user/profile/");

export const updateUserProfile = (profileData: {
  full_name?: string;
  image?: string;
}) => apiClient.patch("/user/profile/update/", profileData);

export const updateThemePreference = (theme: "system" | "light" | "dark") =>
  apiClient.patch("/user/update_theme/", { theme_preference: theme });

export const deleteUserAccount = () =>
  apiClient.delete("/user/delete_account/");
