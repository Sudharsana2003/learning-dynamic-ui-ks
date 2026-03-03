"""
Referral service layer for business logic isolation.

Handles referral code generation, validation, and reward issuance.
Integrates with CoinAccountService for transaction consistency.
"""

import logging
import random
import string
from typing import Optional, Tuple

from django.db import models, transaction
from django.utils import timezone

from coin_management.services import CoinAccountService
from core.feature_flags import is_feature_enabled
from core.posthog_client import capture_event
from user_management.models import CustomUser

from .models import Referral, ReferralConfig

logger = logging.getLogger(__name__)


class ReferralService:
    """
    Service class for referral-related business logic.

    Ensures atomic transactions for referral processing with fraud detection.
    Validates eligibility based on cap limits.
    """

    # Constants (not configurable)
    CODE_LENGTH = 6

    @staticmethod
    def _get_config():
        """Get referral configuration from database."""
        return ReferralConfig.get_config()

    @staticmethod
    def generate_referral_code() -> str:
        """
        Generate unique referral code.

        Returns:
            6-character alphanumeric code (uppercase)
        """
        max_attempts = 10
        for _ in range(max_attempts):
            code = "".join(
                random.choices(
                    string.ascii_uppercase + string.digits,
                    k=ReferralService.CODE_LENGTH,
                )
            )
            if not CustomUser.objects.filter(referral_code=code).exists():
                return code

        # Fallback: append timestamp
        timestamp_suffix = str(int(timezone.now().timestamp()))[-3:]
        return code[:3] + timestamp_suffix

    @staticmethod
    def ensure_user_has_code(user: CustomUser) -> str:
        """
        Ensure user has a referral code, generate if missing.

        Args:
            user: CustomUser instance

        Returns:
            User's referral code
        """
        if not user.referral_code:
            user.referral_code = ReferralService.generate_referral_code()
            user.save(update_fields=["referral_code"])
            logger.info(
                f"Generated referral code for user {user.id}: {user.referral_code}"
            )

        return user.referral_code

    @staticmethod
    def validate_referral_code(code: str) -> Tuple[bool, str, Optional[CustomUser]]:
        """
        Validate referral code exists and is usable.

        Args:
            code: Referral code to validate

        Returns:
            Tuple of (is_valid, error_message, referrer_user)
        """
        if not code:
            return False, "Referral code is required", None

        code = code.strip().upper()

        try:
            referrer = CustomUser.objects.get(referral_code=code)
            return True, "", referrer
        except CustomUser.DoesNotExist:
            return False, "Invalid referral code", None

    @staticmethod
    def _is_self_referral(referrer: CustomUser, referred: CustomUser) -> bool:
        """
        Check if user is trying to refer themselves.

        Returns:
            True if self-referral detected
        """
        return referrer.id == referred.id

    @staticmethod
    @transaction.atomic
    def process_signup_referral(
        referred_user: CustomUser, referral_code: str, request
    ) -> Tuple[bool, str]:
        """
        Process referral during user signup.

        Called after user account is created but before signup response.
        Validates code, checks fraud, issues rewards if eligible.

        Args:
            referred_user: Newly signed up user
            referral_code: Code provided during signup
            request: HTTP request for audit trail

        Returns:
            Tuple of (success, message)
        """
        # Validate referral code
        is_valid, error_msg, referrer = ReferralService.validate_referral_code(
            referral_code
        )
        if not is_valid:
            logger.warning(f"Invalid referral code used: {referral_code}")
            return False, error_msg

        # Check if user already has a referral
        existing_referral = Referral.objects.filter(referred=referred_user).first()
        if existing_referral:
            logger.warning(f"User {referred_user.id} already has a referral")
            return False, "User has already used a referral code"

        # Self-referral check
        if ReferralService._is_self_referral(referrer, referred_user):
            logger.warning(f"Self-referral blocked: {referrer.id}")
            capture_event(
                "referral_blocked",
                referrer.id,
                {
                    "referred_user_id": referred_user.id,
                    "reason": "self_referral",
                },
            )
            return False, "Cannot use your own referral code"

        # Create referral record
        referral = Referral.objects.create(
            referrer=referrer,
            referred=referred_user,
            referral_code=referral_code.upper(),
            status="pending",
        )

        # Store referral code in referred user
        referred_user.referred_by_code = referral_code.upper()
        referred_user.save(update_fields=["referred_by_code"])

        # Get configuration
        config = ReferralService._get_config()

        if not is_feature_enabled("referral_system"):
            referral.status = "failed"
            referral.save()
            logger.info(
                "Referral attempt blocked - system is disabled via feature flag"
            )
            return False, "Referral system is temporarily unavailable"

        # Check monthly referral cap
        # Get start and end of current month
        now = timezone.now()
        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

        # Count successful referrals in current month
        monthly_successful_count = Referral.objects.filter(
            referrer=referrer, status="successful", completed_at__gte=month_start
        ).count()

        if monthly_successful_count >= config.max_referrals_per_user:
            referral.status = "failed"
            referral.save()

            logger.info(
                f"Monthly referral cap reached for user {referrer.id}: "
                f"{monthly_successful_count}/{config.max_referrals_per_user}"
            )
            return False, "Monthly referral limit reached. Try again next month."

        # Issue reward
        try:
            coin_service = CoinAccountService()
            new_balance, coin_transaction = coin_service.add_coins(
                user=referrer,
                amount=config.reward_amount,
                transaction_type="referral",
                description=f"Referral reward: {referred_user.username or referred_user.email}",
            )

            # Mark referral as successful
            referral.status = "successful"
            referral.completed_at = timezone.now()
            referral.reward_issued = True
            referral.reward_amount = config.reward_amount
            referral.coin_transaction = coin_transaction
            referral.save()

            logger.info(
                f"Referral successful: {referrer.id} earned {config.reward_amount} coins "
                f"from {referred_user.id}"
            )

            # Analytics
            capture_event(
                "referral_successful",
                referrer.id,
                {
                    "referred_user_id": referred_user.id,
                    "reward_amount": config.reward_amount,
                    "monthly_successful_referrals": monthly_successful_count + 1,
                    "referral_code": referral_code,
                },
            )

            capture_event(
                "signup_via_referral",
                referred_user.id,
                {
                    "referrer_id": referrer.id,
                    "referral_code": referral_code,
                },
            )

            return (
                True,
                f"Referral successful! {referrer.username} earned {config.reward_amount} coins",
            )

        except Exception as e:
            logger.error(f"Failed to issue referral reward: {str(e)}", exc_info=True)
            referral.status = "failed"
            referral.save()
            return False, "Failed to issue reward"

    @staticmethod
    def get_referral_stats(user: CustomUser) -> dict:
        """
        Get referral statistics for a user.

        Args:
            user: CustomUser instance

        Returns:
            Dictionary with referral stats (monthly and total)
        """
        config = ReferralService._get_config()
        referrals = Referral.objects.filter(referrer=user)

        # Get start of current month
        now = timezone.now()
        month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

        # Total stats (all time)
        total_successful = referrals.filter(status="successful").count()
        total_pending = referrals.filter(status="pending").count()
        total_failed = referrals.filter(status="failed").count()
        total_earned = (
            referrals.filter(status="successful", reward_issued=True).aggregate(
                total=models.Sum("reward_amount")
            )["total"]
            or 0
        )

        # Monthly stats (current month only)
        monthly_successful = referrals.filter(
            status="successful", completed_at__gte=month_start
        ).count()
        monthly_pending = referrals.filter(
            status="pending", created_at__gte=month_start
        ).count()
        monthly_earned = (
            referrals.filter(
                status="successful", reward_issued=True, completed_at__gte=month_start
            ).aggregate(total=models.Sum("reward_amount"))["total"]
            or 0
        )

        # Calculate remaining slots for current month
        remaining_monthly_slots = max(
            0, config.max_referrals_per_user - monthly_successful
        )

        return {
            "referral_code": ReferralService.ensure_user_has_code(user),
            # Monthly stats
            "monthly_successful_referrals": monthly_successful,
            "monthly_pending_referrals": monthly_pending,
            "monthly_coins_earned": monthly_earned,
            "monthly_remaining_slots": remaining_monthly_slots,
            # Total stats (all time)
            "total_successful_referrals": total_successful,
            "total_pending_referrals": total_pending,
            "total_failed_referrals": total_failed,
            "total_coins_earned": total_earned,
            # Configuration
            "max_referrals_per_month": config.max_referrals_per_user,
            "reward_per_referral": config.reward_amount,
            "system_active": is_feature_enabled("referral_system"),
        }
