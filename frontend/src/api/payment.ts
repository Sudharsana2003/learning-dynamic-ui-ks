import apiClient from "./apiClient";

// Get available coin packages
export const getCoinPackages = () =>
  apiClient.get("/payments/packages/");

// Create a new purchase order
export const createPurchaseOrder = (
  package_id: number,
  platform: string = "android"
) =>
  apiClient.post("/payments/orders/create/", {
    package_id,
    platform,
  });

// Verify a purchase order
export const verifyPurchaseOrder = (
  order_id: string,
  receipt_data: string
) =>
  apiClient.post("/payments/orders/verify/", {
    order_id,
    receipt_data,
  });

// Get user payment dashboard (coin balance, recent orders)
export const getUserPaymentDashboard = () =>
  apiClient.get("/payments/dashboard/");

// Get purchase history
export const getPurchaseHistory = () =>
  apiClient.get("/payments/history/");
