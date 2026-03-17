from django.contrib import admin
from django.utils.html import format_html

from .models import (
    CoinPackage,
    CoinSystemConfig,
    PaymentMethod,
    PurchaseOrder,
    RefundRequest,
    RevenueCatWebhook,
    SubscriptionPlan,
    UserSubscription,
    UserWeekendPass,
    WeekendPassOffer,
)


@admin.register(CoinPackage)
class CoinPackageAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "coins",
        "bonus_coins",
        "total_coins_display",
        "price",
        "currency",
        "coins_per_unit",
        "for_new_users_only",
        "is_active",
        "display_order",
    ]
    list_filter = ["is_active", "for_new_users_only", "currency", "created_at"]
    search_fields = ["name", "revenuecat_product_id", "platform_store_id"]
    ordering = ["display_order", "price"]
    list_editable = ["is_active", "display_order"]

    def total_coins_display(self, obj):
        return obj.total_coins

    total_coins_display.short_description = "Total Coins"

    def coins_per_unit(self, obj):
        return f"{obj.coins_per_currency_unit:.2f}"

    coins_per_unit.short_description = "Coins per Unit"

    fieldsets = (
        (
            "Package Information",
            {"fields": ("name", "coins", "bonus_coins", "price", "currency")},
        ),
        (
            "Store Integration",
            {"fields": ("revenuecat_product_id", "platform_store_id")},
        ),
        (
            "Display Settings",
            {"fields": ("is_active", "for_new_users_only", "display_order")},
        ),
        (
            "Timestamps",
            {"fields": ("created_at", "updated_at"), "classes": ("collapse",)},
        ),
    )
    readonly_fields = ["created_at", "updated_at"]


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "price",
        "currency",
        "billing_period",
        "monthly_coin_grant",
        "is_active",
        "created_at",
    ]
    list_filter = ["billing_period", "is_active", "created_at"]
    search_fields = ["name", "revenuecat_product_id"]
    readonly_fields = ["created_at", "updated_at"]


@admin.register(PurchaseOrder)
class PurchaseOrderAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "user",
        "package",
        "amount",
        "currency",
        "platform",
        "status",
        "created_at",
    ]
    list_filter = ["status", "platform", "currency", "created_at"]
    search_fields = ["user__email", "transaction_id", "revenuecat_transaction_id"]
    readonly_fields = ["created_at", "updated_at", "completed_at"]
    raw_id_fields = ["user", "package"]


@admin.register(UserSubscription)
class UserSubscriptionAdmin(admin.ModelAdmin):
    list_display = ["user", "plan", "status", "started_at", "expires_at"]
    list_filter = ["status", "started_at", "expires_at"]
    search_fields = ["user__email", "plan__name", "revenuecat_subscription_id"]
    readonly_fields = ["created_at", "updated_at"]
    raw_id_fields = ["user", "plan"]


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
            text = f"✓ Processed ({obj.processed_at})"
        else:
            color = "red"
            text = "✗ Pending"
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


@admin.register(WeekendPassOffer)
class WeekendPassOfferAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "price",
        "original_price",
        "currency",
        "discount_percentage",
        "bonus_coins",
        "is_active",
        "display_order",
    ]
    list_editable = ["is_active", "display_order"]
    list_filter = ["is_active", "currency", "created_at"]
    search_fields = ["name", "revenuecat_product_id", "platform_store_id"]
    ordering = ["display_order", "price"]

    fieldsets = (
        (
            "Offer Information",
            {
                "fields": (
                    "name",
                    "description",
                    "title_line1",
                    "title_line2",
                    "icon",
                    "price",
                    "original_price",
                    "currency",
                    "discount_percentage",
                )
            },
        ),
        ("Benefits", {"fields": ("bonus_coins", "unlimited_access", "ad_free")}),
        (
            "Store Integration",
            {"fields": ("revenuecat_product_id", "platform_store_id")},
        ),
        (
            "Availability Window",
            {
                "fields": ("availability_start_day", "availability_end_day"),
                "description": "Configure which days the pass is available for purchase and when it expires.",
            },
        ),
        ("Display Settings", {"fields": ("is_active", "display_order")}),
        (
            "Timestamps",
            {"fields": ("created_at", "updated_at"), "classes": ("collapse",)},
        ),
    )
    readonly_fields = ["created_at", "updated_at"]


@admin.register(CoinSystemConfig)
class CoinSystemConfigAdmin(admin.ModelAdmin):
    """Singleton admin — only one row (pk=1) should ever exist."""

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
        "offer",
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
    raw_id_fields = ["user", "offer"]
