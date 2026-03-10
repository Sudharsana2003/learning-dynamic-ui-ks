from django.contrib import admin
from django.db.models import Count, Q, Sum
from django.utils.html import format_html

from core.history_admin import RestrictedHistoryAdmin

from .models import CoinTransaction, UserCoin


@admin.register(UserCoin)
class UserCoinAdmin(RestrictedHistoryAdmin):
    history_list_display = ["user", "balance", "lifetime_earned", "lifetime_spent"]
    list_display = [
        "user",
        "balance",
        "lifetime_earned",
        "lifetime_spent",
        "updated_at",
    ]
    list_filter = ["updated_at", "created_at"]
    search_fields = ["user__username", "user__email", "user__phone_number"]
    readonly_fields = ["lifetime_earned", "lifetime_spent", "created_at", "updated_at"]
    ordering = ["-updated_at"]

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("user")

    def has_delete_permission(self, request, obj=None):
        return False  # Prevent accidental deletion of coin accounts


@admin.register(CoinTransaction)
class CoinTransactionAdmin(RestrictedHistoryAdmin):
    history_list_display = ["user", "amount", "transaction_type", "description"]
    list_display = [
        "user",
        "amount_display",
        "transaction_type",
        "description_short",
        "episode",
        "package",
        "created_at",
    ]
    list_filter = ["transaction_type", "created_at", "package"]
    search_fields = [
        "user__username",
        "user__email",
        "description",
        "revenuecat_transaction_id",
    ]
    readonly_fields = ["created_at"]
    ordering = ["-created_at"]
    date_hierarchy = "created_at"

    def get_queryset(self, request):
        return (
            super().get_queryset(request).select_related("user", "episode", "package")
        )

    def amount_display(self, obj):
        color = "green" if obj.amount > 0 else "red"
        sign = "+" if obj.amount > 0 else ""
        return format_html(
            '<span style="color: {};">{}{}</span>', color, sign, obj.amount
        )

    amount_display.short_description = "Amount"

    def description_short(self, obj):
        return (
            obj.description[:50] + "..."
            if len(obj.description) > 50
            else obj.description
        )

    description_short.short_description = "Description"

    def has_delete_permission(self, request, obj=None):
        return False  # Prevent deletion of transaction records

    def has_change_permission(self, request, obj=None):
        return False  # Transactions should be immutable


# Custom admin views for analytics
class CoinAnalyticsAdmin(admin.ModelAdmin):
    """Custom admin for coin analytics and reports"""

    change_list_template = "admin/coin_management/analytics.html"

    def changelist_view(self, request, extra_context=None):
        # Add analytics data to context
        extra_context = extra_context or {}

        # Total coins in circulation
        total_coins = UserCoin.objects.aggregate(total=Sum("balance"))["total"] or 0

        # Transaction summary
        transactions = CoinTransaction.objects.aggregate(
            total_earned=Sum("amount", filter=Q(amount__gt=0)),
            total_spent=Sum("amount", filter=Q(amount__lt=0)),
            total_count=Count("id"),
        )

        # Revenue summary
        revenue_transactions = CoinTransaction.objects.filter(
            transaction_type="purchased"
        ).aggregate(total_revenue_coins=Sum("amount"), total_purchases=Count("id"))

        extra_context.update(
            {
                "total_coins_in_circulation": total_coins,
                "total_coins_earned": transactions["total_earned"] or 0,
                "total_coins_spent": abs(transactions["total_spent"] or 0),
                "total_transactions": transactions["total_count"],
                "total_revenue_coins": revenue_transactions["total_revenue_coins"] or 0,
                "total_purchases": revenue_transactions["total_purchases"],
            }
        )

        return super().changelist_view(request, extra_context)
