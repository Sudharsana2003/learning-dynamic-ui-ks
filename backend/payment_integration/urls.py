from django.urls import path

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
    path("history/", views.PurchaseHistoryView.as_view(), name="purchase-history"),
    # Refund management
    path("refunds/request/", views.RefundRequestView.as_view(), name="request-refund"),
    # User dashboard
    path(
        "dashboard/",
        views.UserPaymentDashboardView.as_view(),
        name="user-payment-dashboard",
    ),
    # RevenueCat webhook (industry standard - automated verification with signature)
    path(
        "webhooks/revenuecat/",
        views.RevenueCatWebhookView.as_view(),
        name="revenuecat-webhook",
    ),
    # Order status check (for webhook completion polling)
    path(
        "orders/<uuid:order_id>/status/",
        views.PurchaseOrderStatusView.as_view(),
        name="purchase-order-status",
    ),
    # ============================================================================
    # SUBSCRIPTION ENDPOINTS
    # ============================================================================
    # Get available subscription plans
    path(
        "subscriptions/plans/",
        views.SubscriptionPlansView.as_view(),
        name="subscription-plans",
    ),
    # Check current subscription status
    path(
        "subscriptions/status/",
        views.SubscriptionStatusView.as_view(),
        name="subscription-status",
    ),
    # Check content access
    path(
        "subscriptions/access/",
        views.ContentAccessView.as_view(),
        name="content-access",
    ),
    # Restore purchases
    path(
        "subscriptions/restore/",
        views.RestorePurchasesView.as_view(),
        name="restore-purchases",
    ),
    # ============================================================================
    # WEEKEND PASS ENDPOINTS
    # ============================================================================
    # Get active offer and eligibility
    path(
        "weekend-pass/active/",
        views.WeekendPassActiveView.as_view(),
        name="weekend-pass-active",
    ),
    # Verify weekend pass purchase
    path(
        "weekend-pass/verify/",
        views.WeekendPassVerifyView.as_view(),
        name="weekend-pass-verify",
    ),
]
