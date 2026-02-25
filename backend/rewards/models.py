"""
Reward system models for tracking user engagement tasks and coin rewards.

Models handle task definitions and user completion tracking.
Business logic lives in RewardService.
"""

from django.core.validators import MinValueValidator
from django.db import models

from user_management.models import CustomUser


class RewardTask(models.Model):
    """
    Defines reward tasks that users can complete to earn coins.

    Tasks can be one-time or repeatable (e.g., daily check-ins).
    Each task has a coin reward and external action tracking.
    """

    FREQUENCY_CHOICES = [
        ("once", "One Time Only"),
        ("daily", "Daily"),
        ("weekly", "Weekly"),
    ]

    task_type = models.CharField(
        max_length=50,
        unique=True,
        help_text="Unique identifier for the reward task (e.g. google_login, facebook_login, follow_youtube)",
    )
    title = models.CharField(max_length=200, help_text="Display title for the task")
    coin_reward = models.IntegerField(
        validators=[MinValueValidator(1)],
        help_text="Number of coins awarded upon completion",
    )
    frequency = models.CharField(
        max_length=20,
        choices=FREQUENCY_CHOICES,
        default="once",
        help_text="How often the task can be claimed",
    )
    is_active = models.BooleanField(
        default=True, help_text="Whether the task is currently available"
    )
    external_url = models.URLField(
        blank=True, null=True, help_text="External URL for social media tasks"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]
        verbose_name = "Reward Task"
        verbose_name_plural = "Reward Tasks"
        indexes = [
            models.Index(fields=["task_type"]),
            models.Index(fields=["is_active"]),
        ]

    def __str__(self):
        return f"{self.title} (+{self.coin_reward} coins)"


class UserRewardClaim(models.Model):
    """
    Tracks user completion of reward tasks and coin disbursement.

    For repeatable tasks (daily/weekly), multiple claims per task are allowed.
    One-time tasks can only be claimed once per user.
    """

    user = models.ForeignKey(
        CustomUser, on_delete=models.CASCADE, related_name="reward_claims"
    )
    task = models.ForeignKey(
        RewardTask, on_delete=models.CASCADE, related_name="user_claims"
    )
    claimed_at = models.DateTimeField(auto_now_add=True)
    coins_earned = models.IntegerField(
        validators=[MinValueValidator(0)],
        help_text="Coins awarded for this claim (snapshot of task.coin_reward)",
    )

    class Meta:
        ordering = ["-claimed_at"]
        verbose_name = "User Reward Claim"
        verbose_name_plural = "User Reward Claims"
        indexes = [
            models.Index(fields=["user", "task"]),
            models.Index(fields=["user", "-claimed_at"]),
            models.Index(fields=["claimed_at"]),
        ]
        # Note: Uniqueness for one-time tasks is enforced in RewardService._can_claim_task()
        # Database-level constraint removed because it can't reference task__frequency (joined field)

    def __str__(self):
        return f"{self.user.email} - {self.task.title} ({self.claimed_at.date()})"
