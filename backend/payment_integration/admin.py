from django.contrib import admin
from django.utils.html import format_html

from .models import (
    CoinProductConfig,
    CoinSystemConfig,
    ContentPurchaseOrder,
    PaymentMethod,
    PurchaseOrder,
    RefundRequest,
    RevenueCatWebhook,
    StoreProduct,
    SubscriptionProductConfig,
    UserSubscription,
    UserWeekendPass,
    WeekendPassProductConfig,
)


@admin.register(PurchaseOrder)
class PurchaseOrderAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "user",
        "product",
        "amount",
        "currency",
        "platform",
        "status",
        "created_at",
    ]
    list_filter = ["status", "platform", "currency", "created_at"]
    search_fields = ["user__email", "revenuecat_transaction_id", "store_transaction_id"]
    readonly_fields = ["created_at", "updated_at", "completed_at"]
    raw_id_fields = ["user", "product"]


@admin.register(UserSubscription)
class UserSubscriptionAdmin(admin.ModelAdmin):
    list_display = ["user", "product", "status", "started_at", "expires_at"]
    list_filter = ["status", "started_at", "expires_at"]
    search_fields = ["user__email", "product__name", "revenuecat_subscriber_id"]
    readonly_fields = ["created_at", "updated_at"]
    raw_id_fields = ["user", "product"]


@admin.register(RefundRequest)
class RefundRequestAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "order",
        "refund_amount",
        "refund_type",
        "status",
        "created_at",
    ]
    list_filter = ["refund_type", "status", "created_at"]
    search_fields = ["user__email", "order__id", "reason"]
    readonly_fields = ["created_at", "updated_at", "processed_at"]
    raw_id_fields = ["user", "order"]


@admin.register(PaymentMethod)
class PaymentMethodAdmin(admin.ModelAdmin):
    list_display = ["user", "payment_type", "is_default", "is_active", "created_at"]
    list_filter = ["payment_type", "is_default", "is_active", "created_at"]
    search_fields = ["user__email", "last_four_digits"]
    readonly_fields = ["created_at", "updated_at"]
    raw_id_fields = ["user"]


@admin.register(RevenueCatWebhook)
class RevenueCatWebhookAdmin(admin.ModelAdmin):
    list_display = [
        "event_type",
        "app_user_id",
        "product_id",
        "processed_status",
        "purchased_at",
        "created_at",
    ]
    list_filter = ["event_type", "processed", "purchased_at", "created_at"]
    search_fields = ["app_user_id", "original_app_user_id", "product_id"]
    readonly_fields = ["created_at", "webhook_data"]
    ordering = ["-created_at"]
    date_hierarchy = "created_at"

    def processed_status(self, obj):
        if obj.processed:
            color = "green"
            text = f"Processed ({obj.processed_at})"
        else:
            color = "red"
            text = "Pending"
        return format_html('<span style="color: {};">{}</span>', color, text)

    processed_status.short_description = "Status"

    fieldsets = (
        (
            "Event Information",
            {
                "fields": (
                    "event_type",
                    "app_user_id",
                    "original_app_user_id",
                    "product_id",
                    "purchased_at",
                )
            },
        ),
        (
            "Processing Status",
            {"fields": ("processed", "processed_at", "error_message")},
        ),
        ("Raw Data", {"fields": ("webhook_data",), "classes": ("collapse",)}),
        ("Timestamps", {"fields": ("created_at",), "classes": ("collapse",)}),
    )

    def has_delete_permission(self, request, obj=None):
        return False  # Keep webhook records for audit

    def has_change_permission(self, request, obj=None):
        # Allow changing only processing status
        return True


@admin.register(CoinSystemConfig)
class CoinSystemConfigAdmin(admin.ModelAdmin):
    """Singleton admin -- only one row (pk=1) should ever exist."""

    fieldsets = (
        (
            "New User Settings",
            {
                "fields": ("new_user_validity_days",),
                "description": (
                    "Number of days from account creation during which a user is shown "
                    "new-user coin packages instead of regular ones."
                ),
            },
        ),
        ("Timestamps", {"fields": ("updated_at",), "classes": ("collapse",)}),
    )
    readonly_fields = ["updated_at"]

    def has_add_permission(self, request):
        return not CoinSystemConfig.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(UserWeekendPass)
class UserWeekendPassAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "product",
        "status",
        "started_at",
        "expires_at",
        "coins_credited",
        "platform",
    ]
    list_filter = ["status", "platform", "started_at", "expires_at"]
    search_fields = [
        "user__email",
        "store_transaction_id",
        "revenuecat_transaction_id",
    ]
    readonly_fields = ["created_at", "updated_at"]
    raw_id_fields = ["user", "product"]


@admin.register(ContentPurchaseOrder)
class ContentPurchaseOrderAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "user",
        "product",
        "show",
        "episode",
        "amount",
        "status",
        "platform",
        "created_at",
    ]
    list_filter = ["status", "platform", "created_at"]
    search_fields = [
        "user__email",
        "store_transaction_id",
        "revenuecat_transaction_id",
    ]
    readonly_fields = ["created_at", "updated_at", "completed_at"]
    raw_id_fields = ["user", "product", "episode", "show"]


# ============================================================
# StoreProduct -- Unified product management
# ============================================================


class CoinProductConfigInline(admin.TabularInline):
    model = CoinProductConfig
    extra = 0


class SubscriptionProductConfigInline(admin.TabularInline):
    model = SubscriptionProductConfig
    extra = 0


class WeekendPassProductConfigInline(admin.TabularInline):
    model = WeekendPassProductConfig
    extra = 0


@admin.register(StoreProduct)
class StoreProductAdmin(admin.ModelAdmin):
    list_display = [
        "product_id",
        "product_type",
        "name",
        "price",
        "currency",
        "platform_store_id",
        "is_active",
        "display_order",
    ]
    list_filter = ["product_type", "is_active"]
    search_fields = ["product_id", "name", "platform_store_id"]
    readonly_fields = ["created_at", "updated_at"]
    inlines = [
        CoinProductConfigInline,
        SubscriptionProductConfigInline,
        WeekendPassProductConfigInline,
    ]
