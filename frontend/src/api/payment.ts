import apiClient from "api/apiClient";

// Get available coin packages
export const getCoinPackages = () => apiClient.get("/payments/packages/");

// Create a new purchase order
export const createPurchaseOrder = (package_id: number, platform: string) =>
  apiClient.post("/payments/orders/create/", {
    package_id,
    platform,
  });

// Check purchase order status (for webhook completion polling)
export const checkPurchaseStatus = (order_id: string) =>
  apiClient.get(`/payments/orders/${order_id}/status/`);

// Get user payment dashboard (coin balance, recent orders)
export const getUserPaymentDashboard = () =>
  apiClient.get("/payments/dashboard/");

// Get purchase history
export const getPurchaseHistory = () => apiClient.get("/payments/history/");
