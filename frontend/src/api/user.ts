import apiClient from "api/apiClient";

export const getUserProfile = () => apiClient.get("/user/profile/");

export const updateUserProfile = (profileData: {
  full_name?: string;
  image?: string;
}) => apiClient.patch("/user/profile/update/", profileData);

export const deleteUserAccount = () =>
  apiClient.delete("/user/delete_account/");
