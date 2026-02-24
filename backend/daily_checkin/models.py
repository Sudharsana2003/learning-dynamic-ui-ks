from datetime import timedelta

from django.db import models
from django.utils import timezone


class CheckInStreak(models.Model):
    """
    Tracks user's check-in streak and reward progression.

    A streak continues if user checks in within the grace period (same day or next day).
    Breaking the streak resets current_streak to 0.
    """

    user = models.OneToOneField(
        "user_management.CustomUser",
        on_delete=models.CASCADE,
        related_name="checkin_streak",
        help_text="User this streak belongs to",
    )
    current_streak = models.PositiveIntegerField(
        default=0, help_text="Number of consecutive days checked in"
    )
    last_checkin_date = models.DateField(
        null=True,
        blank=True,
        help_text="Date of last check-in (local date, not datetime)",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "daily_checkin_streak"
        verbose_name = "Check-In Streak"
        verbose_name_plural = "Check-In Streaks"
        indexes = [
            models.Index(fields=["user", "last_checkin_date"]),
            models.Index(fields=["current_streak"]),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.current_streak} day streak"

    def is_streak_active(self) -> bool:
        """
        Check if streak is still valid (checked in today or yesterday).
        Returns True if last check-in was today or yesterday.
        """
        if not self.last_checkin_date:
            return False

        today = timezone.now().date()
        days_since_checkin = (today - self.last_checkin_date).days

        # Streak is active if checked in today (0) or yesterday (1)
        return days_since_checkin <= 1

    def should_reset_streak(self) -> bool:
        """
        Determine if streak should be reset (more than 1 day gap).
        """
        if not self.last_checkin_date:
            return False

        today = timezone.now().date()
        days_since_checkin = (today - self.last_checkin_date).days

        # Reset if more than 1 day has passed
        return days_since_checkin > 1


class CheckInHistory(models.Model):
    """
    Historical record of each check-in event.

    Provides audit trail and analytics capabilities for user engagement tracking.
    """

    user = models.ForeignKey(
        "user_management.CustomUser",
        on_delete=models.CASCADE,
        related_name="checkin_history",
        help_text="User who checked in",
    )
    checkin_date = models.DateField(help_text="Date of check-in (local date)")
    day_number = models.PositiveIntegerField(
        help_text="Day number in current streak (1-7, cycles)"
    )
    coins_earned = models.PositiveIntegerField(
        default=0, help_text="Coins rewarded for this check-in"
    )
    streak_count = models.PositiveIntegerField(
        default=1, help_text="Streak count at time of check-in"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "daily_checkin_history"
        verbose_name = "Check-In History"
        verbose_name_plural = "Check-In Histories"
        ordering = ["-checkin_date", "-created_at"]
        indexes = [
            models.Index(fields=["user", "checkin_date"]),
            models.Index(fields=["checkin_date"]),
            models.Index(fields=["user", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "checkin_date"], name="unique_user_checkin_per_day"
            )
        ]

    def __str__(self):
        return f"{self.user.username} - {self.checkin_date} (Day {self.day_number})"


class CheckInRewardConfig(models.Model):
    """
    Configurable reward structure for check-in system.

    Supports different reward patterns (linear, escalating, weekly cycles).
    Admin can modify rewards without code changes.
    """

    day_number = models.PositiveIntegerField(
        unique=True, help_text="Day number in cycle (1-7)"
    )
    coin_reward = models.PositiveIntegerField(
        default=10, help_text="Coins awarded for this day"
    )
    is_active = models.BooleanField(
        default=True, help_text="Whether this reward is currently active"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "daily_checkin_reward_config"
        verbose_name = "Check-In Reward Configuration"
        verbose_name_plural = "Check-In Reward Configurations"
        ordering = ["day_number"]

    def __str__(self):
        return f"Day {self.day_number}: {self.coin_reward} coins"
