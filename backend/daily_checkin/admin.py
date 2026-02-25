"""Admin configuration for daily_checkin app"""

from django.contrib import admin
from django.utils.html import format_html

from .models import CheckInHistory, CheckInRewardConfig, CheckInStreak


@admin.register(CheckInStreak)
class CheckInStreakAdmin(admin.ModelAdmin):
    """Admin interface for user check-in streaks"""

    list_display = [
        "user",
        "current_streak_display",
        "last_checkin_date",
        "streak_status",
    ]
    list_filter = ["last_checkin_date", "current_streak"]
    search_fields = ["user__username", "user__email"]
    readonly_fields = [
        "created_at",
        "updated_at",
        "streak_status",
        "days_since_last_checkin",
    ]
    ordering = ["-current_streak"]

    fieldsets = (
        (
            "User Information",
            {
                "fields": ("user",),
            },
        ),
        (
            "Streak Statistics",
            {
                "fields": (
                    "current_streak",
                    "last_checkin_date",
                    "streak_status",
                    "days_since_last_checkin",
                ),
            },
        ),
        (
            "Timestamps",
            {
                "fields": ("created_at", "updated_at"),
            },
        ),
    )

    def current_streak_display(self, obj):
        """Display current streak with visual indicator"""
        if obj.current_streak >= 30:
            color = "green"
            emoji = "🔥🔥🔥"
        elif obj.current_streak >= 7:
            color = "orange"
            emoji = "🔥🔥"
        elif obj.current_streak > 0:
            color = "blue"
            emoji = "🔥"
        else:
            color = "gray"
            emoji = "💤"

        return format_html(
            '<strong style="color: {};">{} {} days</strong>',
            color,
            emoji,
            obj.current_streak,
        )

    current_streak_display.short_description = "Current Streak"

    def streak_status(self, obj):
        """Display whether streak is active or broken"""
        if obj.is_streak_active():
            return format_html('<span style="color: green;">✓ Active</span>')
        else:
            return format_html('<span style="color: red;">✗ Inactive</span>')

    streak_status.short_description = "Streak Status"

    def days_since_last_checkin(self, obj):
        """Calculate days since last check-in"""
        if not obj.last_checkin_date:
            return "Never"

        from django.utils import timezone

        today = timezone.now().date()
        days = (today - obj.last_checkin_date).days
        return f"{days} day(s) ago"

    days_since_last_checkin.short_description = "Days Since Last Check-In"


@admin.register(CheckInHistory)
class CheckInHistoryAdmin(admin.ModelAdmin):
    """Admin interface for check-in history"""

    list_display = [
        "user",
        "checkin_date",
        "day_number",
        "coins_earned_display",
        "streak_count",
        "created_at",
    ]
    list_filter = ["checkin_date", "day_number"]
    search_fields = ["user__username", "user__email"]
    readonly_fields = ["created_at"]
    date_hierarchy = "checkin_date"
    ordering = ["-checkin_date", "-created_at"]

    def coins_earned_display(self, obj):
        """Display coins with icon"""
        return format_html("💰 <strong>{}</strong>", obj.coins_earned)

    coins_earned_display.short_description = "Coins Earned"


@admin.register(CheckInRewardConfig)
class CheckInRewardConfigAdmin(admin.ModelAdmin):
    """Admin interface for reward configuration"""

    list_display = [
        "day_number",
        "coin_reward_display",
        "is_active",
        "updated_at",
    ]
    list_filter = ["is_active"]
    ordering = ["day_number"]

    fieldsets = (
        (
            "Day Configuration",
            {
                "fields": ("day_number", "coin_reward", "is_active"),
            },
        ),
        (
            "Timestamps",
            {
                "fields": ("created_at", "updated_at"),
                "classes": ("collapse",),
            },
        ),
    )

    readonly_fields = ["created_at", "updated_at"]

    def coin_reward_display(self, obj):
        """Display coin reward with emphasis"""
        if obj.coin_reward >= 50:
            color = "gold"
        elif obj.coin_reward >= 30:
            color = "orange"
        else:
            color = "blue"

        return format_html(
            '💰 <strong style="color: {};">{} coins</strong>', color, obj.coin_reward
        )

    coin_reward_display.short_description = "Reward"

    def save_model(self, request, obj, form, change):
        """Log reward configuration changes"""
        super().save_model(request, obj, form, change)

        import logging

        logger = logging.getLogger(__name__)
        action = "Updated" if change else "Created"
        logger.info(
            f"{action} reward config: Day {obj.day_number} = {obj.coin_reward} coins"
        )
