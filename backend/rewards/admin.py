"""
Admin configuration for rewards app.

Provides Django admin interface for managing reward tasks and claims.
"""

from django.contrib import admin
from django.utils.html import format_html

from .models import RewardTask, UserRewardClaim


@admin.register(RewardTask)
class RewardTaskAdmin(admin.ModelAdmin):
    """Admin interface for reward tasks."""

    list_display = [
        "title",
        "task_type",
        "coin_reward_display",
        "frequency",
        "is_active_display",
        "total_claims",
    ]
    list_filter = ["is_active", "frequency", "created_at"]
    search_fields = ["title", "task_type"]
    ordering = ["id"]

    fieldsets = (
        (
            "Task Information",
            {"fields": ("task_type", "title")},
        ),
        ("Reward Configuration", {"fields": ("coin_reward", "frequency")}),
        (
            "External Integration",
            {"fields": ("external_url",), "classes": ("collapse",)},
        ),
        ("Status", {"fields": ("is_active",)}),
        (
            "Metadata",
            {"fields": ("created_at", "updated_at"), "classes": ("collapse",)},
        ),
    )

    readonly_fields = ["created_at", "updated_at"]

    def coin_reward_display(self, obj):
        """Display coin reward with icon."""
        return format_html(
            '<span style="color: #f59e0b; font-weight: bold;">🪙 {} coins</span>',
            obj.coin_reward,
        )

    coin_reward_display.short_description = "Reward"

    def is_active_display(self, obj):
        """Display active status with colored indicator."""
        if obj.is_active:
            return format_html('<span style="color: #10b981;">✓ Active</span>')
        return format_html('<span style="color: #ef4444;">✗ Inactive</span>')

    is_active_display.short_description = "Status"

    def total_claims(self, obj):
        """Display total number of claims for this task."""
        count = obj.user_claims.count()
        return format_html('<span style="color: #6366f1;">{} claims</span>', count)

    total_claims.short_description = "Total Claims"


@admin.register(UserRewardClaim)
class UserRewardClaimAdmin(admin.ModelAdmin):
    """Admin interface for user reward claims."""

    list_display = [
        "user_email",
        "task_title",
        "coins_earned_display",
        "claimed_at",
    ]
    list_filter = ["task__task_type", "claimed_at"]
    search_fields = [
        "user__email",
        "user__first_name",
        "user__last_name",
        "task__title",
    ]
    ordering = ["-claimed_at"]

    readonly_fields = [
        "user",
        "task",
        "claimed_at",
        "coins_earned",
    ]

    def user_email(self, obj):
        """Display user email."""
        return obj.user.email

    user_email.short_description = "User"
    user_email.admin_order_field = "user__email"

    def task_title(self, obj):
        """Display task title."""
        return obj.task.title

    task_title.short_description = "Task"
    task_title.admin_order_field = "task__title"

    def coins_earned_display(self, obj):
        """Display coins earned with icon."""
        return format_html(
            '<span style="color: #f59e0b; font-weight: bold;">🪙 {}</span>',
            obj.coins_earned,
        )

    coins_earned_display.short_description = "Coins Earned"

    def has_add_permission(self, request):
        """Prevent manual claim creation via admin."""
        return False

    def has_change_permission(self, request, obj=None):
        """Claims are immutable after creation."""
        return False
