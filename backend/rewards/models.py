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


class Referral(models.Model):
    """
    Tracks referral relationships and rewards.

    A referral becomes successful when the referred user completes signup.
    Rewards are issued immediately upon successful signup, subject to cap validation.
    """

    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("successful", "Successful"),
        ("failed", "Failed"),
    ]

    referrer = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name="referrals_given",
        help_text="User who shared the referral code",
    )
    referred = models.ForeignKey(
        CustomUser,
        on_delete=models.CASCADE,
        related_name="referral_received",
        null=True,
        blank=True,
        help_text="User who signed up using the code",
    )
    referral_code = models.CharField(
        max_length=10,
        db_index=True,
        help_text="The referral code used (denormalized for audit trail)",
    )

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True
    )
    created_at = models.DateTimeField(
        auto_now_add=True, help_text="When the referral code was used during signup"
    )
    completed_at = models.DateTimeField(
        null=True,
        blank=True,
        help_text="When the signup completed and reward was issued",
    )

    signup_timestamp = models.DateTimeField(
        auto_now_add=True, help_text="Timestamp when referred user signed up"
    )

    reward_issued = models.BooleanField(
        default=False, help_text="Whether coins were successfully issued to referrer"
    )
    reward_amount = models.PositiveIntegerField(
        default=0, help_text="Coins awarded (snapshot for audit trail)"
    )
    coin_transaction = models.ForeignKey(
        "coin_management.CoinTransaction",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="referral",
        help_text="Link to coin transaction record",
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Referral"
        verbose_name_plural = "Referrals"
        indexes = [
            models.Index(fields=["referrer", "status"]),
            models.Index(fields=["referred"]),
            models.Index(fields=["referral_code", "created_at"]),
            models.Index(fields=["status", "-created_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["referred"],
                condition=models.Q(status__in=["pending", "successful"]),
                name="unique_active_referral_per_user",
            )
        ]

    def __str__(self):
        referred_name = self.referred.username if self.referred else "Not signed up"
        return f"{self.referrer.username} → {referred_name} ({self.status})"


class ReferralConfig(models.Model):
    """
    Singleton model to store referral system configuration.

    Allows CMS admins to configure referral settings without code deployment.
    Only one instance should exist in the database.
    """

    max_referrals_per_user = models.PositiveIntegerField(
        default=5,
        validators=[MinValueValidator(1)],
        help_text="Maximum number of successful referrals allowed per user per month (resets on 1st)",
    )
    reward_amount = models.PositiveIntegerField(
        default=50,
        validators=[MinValueValidator(1)],
        help_text="Coins awarded per successful referral",
    )
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        CustomUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="referral_config_updates",
        help_text="Last admin who updated the configuration",
    )

    class Meta:
        verbose_name = "Referral Configuration"
        verbose_name_plural = "Referral Configuration"

    def save(self, *args, **kwargs):
        """Ensure only one instance exists (singleton pattern)."""
        self.pk = 1
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        """Prevent deletion of the config."""
        pass

    @classmethod
    def get_config(cls):
        """Get or create the singleton configuration instance."""
        config, created = cls.objects.get_or_create(pk=1)
        return config

    def __str__(self):
        return f"Referral Config (Max: {self.max_referrals_per_user}/month, Reward: {self.reward_amount} coins)"
