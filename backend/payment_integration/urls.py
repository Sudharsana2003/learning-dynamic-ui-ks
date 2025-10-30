from rest_framework.routers import DefaultRouter

from django.urls import include, path

from . import views

urlpatterns = [
    # Coin packages
    path("packages/", views.CoinPackagesView.as_view(), name="coin-packages"),
    # Purchase flow
    path(
        "orders/create/",
        views.CreatePurchaseOrderView.as_view(),
        name="create-purchase-order",
    ),
    path("orders/verify/", views.VerifyPurchaseView.as_view(), name="verify-purchase"),
    path("complete/", views.CompletePurchaseView.as_view(), name="complete-purchase"),
    path("history/", views.PurchaseHistoryView.as_view(), name="purchase-history"),
    # Refund management
    path("refunds/request/", views.RefundRequestView.as_view(), name="request-refund"),
    # User dashboard
    path(
        "dashboard/",
        views.UserPaymentDashboardView.as_view(),
        name="user-payment-dashboard",
    ),
    # RevenueCat integration
    path(
        "revenuecat/verify/",
        views.RevenueCatPurchaseVerifyView.as_view(),
        name="revenuecat-verify-purchase",
    ),
    # RevenueCat webhook (industry standard - automated verification)
    path("webhook/revenuecat/", views.revenuecat_webhook, name="revenuecat-webhook-legacy"),
    path("webhooks/revenuecat/", views.RevenueCatWebhookView.as_view(), name="revenuecat-webhook"),
    # Order status check (for webhook completion polling)
    path(
        "orders/<uuid:order_id>/status/",
        views.PurchaseOrderStatusView.as_view(),
        name="purchase-order-status",
    ),
]
