import axios from "axios";
import { API_BASE_URL } from "../config/apiConfig";
import * as SecureStore from "expo-secure-store";

// Create axios instance
const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api/`,
  timeout: 10000, // 10 sec
  headers: {
    "Content-Type": "application/json",
  },
});

// Request Interceptor → Add Auth Token if available
apiClient.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  console.log("API Request:", {
    url: `${config.baseURL}${config.url}`,
    method: config.method?.toUpperCase(),
    headers: config.headers,
    params: config.params,
    data: config.data,
  });

  return config;
});

// Response Interceptor → Handle errors globally
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error("API Error:", error?.response || error.message);
    return Promise.reject(error);
  }
);

export default apiClient;
