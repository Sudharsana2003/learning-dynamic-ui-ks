from django.urls import path

from . import views

urlpatterns = [
    # ============================================================================
    # UNIFIED STORE PRODUCT ENDPOINTS
    # ============================================================================
    # Product listing (filter by type: ?type=coin_package,subscription,...)
    path("products/", views.StoreProductsView.as_view(), name="store-products"),
    # Unified purchase verification (all product types)
    path("verify/", views.UnifiedVerifyPurchaseView.as_view(), name="unified-verify"),
    # ============================================================================
    # COIN-SPECIFIC (has new-user filtering logic)
    # ============================================================================
    path("packages/", views.CoinPackagesView.as_view(), name="coin-packages"),
    path("history/", views.PurchaseHistoryView.as_view(), name="purchase-history"),
    path("refunds/request/", views.RefundRequestView.as_view(), name="request-refund"),
    path(
        "dashboard/",
        views.UserPaymentDashboardView.as_view(),
        name="user-payment-dashboard",
    ),
    # ============================================================================
    # WEBHOOK
    # ============================================================================
    path(
        "webhooks/revenuecat/",
        views.RevenueCatWebhookView.as_view(),
        name="revenuecat-webhook",
    ),
    # ============================================================================
    # ORDER STATUS (polling)
    # ============================================================================
    path(
        "orders/<uuid:order_id>/status/",
        views.PurchaseOrderStatusView.as_view(),
        name="purchase-order-status",
    ),
    # ============================================================================
    # SUBSCRIPTION
    # ============================================================================
    path(
        "subscriptions/status/",
        views.SubscriptionStatusView.as_view(),
        name="subscription-status",
    ),
    path(
        "subscriptions/access/",
        views.ContentAccessView.as_view(),
        name="content-access",
    ),
    path(
        "subscriptions/restore/",
        views.RestorePurchasesView.as_view(),
        name="restore-purchases",
    ),
    # ============================================================================
    # WEEKEND PASS
    # ============================================================================
    path(
        "weekend-pass/active/",
        views.WeekendPassActiveView.as_view(),
        name="weekend-pass-active",
    ),
]
