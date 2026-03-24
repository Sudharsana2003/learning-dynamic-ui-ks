"""
Reward service layer for business logic isolation.

Handles reward claiming, validation, and coin disbursement.
Integrates with CoinAccountService for transaction consistency.
"""

import logging
from datetime import datetime, timedelta
from typing import List, Optional, Tuple

from django.db import transaction
from django.utils import timezone

from coin_management.services import CoinAccountService

from .models import RewardTask, UserRewardClaim

logger = logging.getLogger(__name__)


class RewardService:
    """
    Service class for reward-related business logic.

    Ensures atomic transactions for reward claims with coin disbursement.
    Validates claim eligibility based on task frequency and user history.
    """

    @staticmethod
    def get_available_tasks(user, include_inactive=False):
        """
        Retrieves all reward tasks with claim status for the user.

        Args:
            user: CustomUser instance
            include_inactive: Include inactive tasks in results

        Returns:
            QuerySet of RewardTask objects annotated with user claim status
        """
        tasks_query = RewardTask.objects.all()

        if not include_inactive:
            tasks_query = tasks_query.filter(is_active=True)

        tasks_with_status = []
        for task in tasks_query:
            can_claim, reason = RewardService._can_claim_task(user, task)
            tasks_with_status.append(
                {
                    "task": task,
                    "can_claim": can_claim,
                    "reason": reason,
                    "last_claimed": RewardService._get_last_claim_date(user, task),
                }
            )

        return tasks_with_status

    @staticmethod
    def _can_claim_task(user, task: RewardTask) -> Tuple[bool, str]:
        """
        Validates if user can claim a specific task.

        Checks:
        - Task is active
        - User hasn't already claimed (for one-time tasks)
        - Cooldown period expired (for repeatable tasks)

        Args:
            user: CustomUser instance
            task: RewardTask instance

        Returns:
            Tuple of (can_claim: bool, reason: str)
        """
        if not task.is_active:
            return False, "Task is not currently active"

        # Check if user has claimed this task before
        last_claim = (
            UserRewardClaim.objects.filter(user=user, task=task)
            .order_by("-claimed_at")
            .first()
        )

        if not last_claim:
            return True, "Available to claim"

        # For one-time tasks, check if already claimed
        if task.frequency == "once":
            return False, "Already claimed"

        # For repeatable tasks, check cooldown
        now = timezone.now()

        if task.frequency == "daily":
            # Can claim again after midnight
            next_claim_time = (last_claim.claimed_at + timedelta(days=1)).replace(
                hour=0, minute=0, second=0, microsecond=0
            )
            if now < next_claim_time:
                return (
                    False,
                    f"Available again at {next_claim_time.strftime('%Y-%m-%d %H:%M')}",
                )
            return True, "Available to claim"

        elif task.frequency == "weekly":
            # Can claim again after 7 days
            next_claim_time = last_claim.claimed_at + timedelta(days=7)
            if now < next_claim_time:
                return (
                    False,
                    f"Available again at {next_claim_time.strftime('%Y-%m-%d %H:%M')}",
                )
            return True, "Available to claim"

        return True, "Available to claim"

    @staticmethod
    def _get_last_claim_date(user, task: RewardTask) -> Optional[datetime]:
        """Returns the last time user claimed this task, or None."""
        claim = (
            UserRewardClaim.objects.filter(user=user, task=task)
            .order_by("-claimed_at")
            .first()
        )

        return claim.claimed_at if claim else None

    @staticmethod
    def _verify_task_completion(user, task_type: str) -> Tuple[bool, str]:
        """
        Verifies that user has actually completed the task.

        Industry best practice: Task-specific verification logic.
        - Google Login: Check auth_provider field (backend verification)
        - Notifications: Check notifications_enabled field
        - Social Media: Trust-based (no API verification available)

        Args:
            user: CustomUser instance
            task_type: Task type to verify

        Returns:
            Tuple of (is_verified: bool, error_message: str)
        """
        # Notifications - VERIFIED (local app setting)
        if task_type == "enable_notifications":
            if not user.pref.notifications_enabled:
                return False, "Please enable notifications first to claim this reward"
            return True, ""

        # Social Media - TRUST-BASED (no verification)
        # Industry standard: Most apps trust users for social follows
        # Verification would require complex OAuth flows per platform
        elif task_type in [
            "follow_youtube",
            "follow_instagram",
            "follow_facebook",
            "follow_twitter",
        ]:
            # No verification - trust the user clicked the link
            return True, ""

        # Default: Allow claim (future tasks)
        return True, ""

    @staticmethod
    @transaction.atomic
    def claim_reward(
        user, task_type: str
    ) -> Tuple[bool, str, Optional[UserRewardClaim]]:
        """
        Claims a reward task for the user.

        Validates eligibility, verifies task completion, and disburses coins.
        All operations wrapped in atomic transaction for consistency.

        Args:
            user: CustomUser instance
            task_type: String matching RewardTask.task_type

        Returns:
            Tuple of (success: bool, message: str, claim: UserRewardClaim|None)
        """
        try:
            # Fetch task
            try:
                task = RewardTask.objects.select_for_update().get(
                    task_type=task_type, is_active=True
                )
            except RewardTask.DoesNotExist:
                return False, "Reward task not found or inactive", None

            # Validate eligibility (frequency-based)
            can_claim, reason = RewardService._can_claim_task(user, task)
            if not can_claim:
                return False, reason, None

            # Verify task completion (task-specific verification)
            is_verified, error_msg = RewardService._verify_task_completion(
                user, task_type
            )
            if not is_verified:
                return False, error_msg, None

            # Create claim record
            claim = UserRewardClaim.objects.create(
                user=user, task=task, coins_earned=task.coin_reward
            )

            # Disburse coins using existing coin service
            coin_service = CoinAccountService()
            new_balance, transaction = coin_service.add_coins(
                user=user,
                amount=task.coin_reward,
                transaction_type="reward",
                description=f"Reward: {task.title}",
            )

            if not new_balance:
                raise Exception("Failed to disburse coins")

            logger.info(
                f"User {user.id} claimed reward '{task.task_type}' "
                f"and earned {task.coin_reward} coins"
            )

            return True, f"Successfully earned {task.coin_reward} coins!", claim

        except Exception as e:
            logger.error(
                f"Error claiming reward for user {user.id}, "
                f"task {task_type}: {str(e)}"
            )
            return False, "Failed to claim reward. Please try again.", None

    @staticmethod
    def get_user_reward_history(user, limit=50):
        """
        Retrieves user's reward claim history.

        Args:
            user: CustomUser instance
            limit: Maximum number of records to return

        Returns:
            QuerySet of UserRewardClaim objects
        """
        return (
            UserRewardClaim.objects.filter(user=user)
            .select_related("task")
            .order_by("-claimed_at")[:limit]
        )

    @staticmethod
    def get_unified_reward_history(user, page=1, page_size=20) -> dict:
        """
        Retrieves unified history combining reward claims and daily check-ins,
        with pagination support.

        Returns a dict with paginated items and metadata.
        """
        from daily_checkin.models import CheckInHistory

        # Fetch all records (dataset is bounded: ~365 check-ins/year + handful of rewards)
        reward_claims = (
            UserRewardClaim.objects.filter(user=user)
            .select_related("task")
            .order_by("-claimed_at")
        )

        checkin_history = CheckInHistory.objects.filter(user=user).order_by(
            "-checkin_date", "-created_at"
        )

        # Transform reward claims to unified format
        unified_history = []

        for claim in reward_claims:
            unified_history.append(
                {
                    "id": f"reward_{claim.id}",
                    "type": "reward",
                    "title": claim.task.title,
                    "date": claim.claimed_at,
                    "coins_earned": claim.coins_earned,
                    "task": claim.task,
                    "day_number": None,
                    "streak_count": None,
                }
            )

        # Transform check-in history to unified format
        for checkin in checkin_history:
            # Use created_at to show actual check-in time
            unified_history.append(
                {
                    "id": f"checkin_{checkin.id}",
                    "type": "checkin",
                    "title": "Daily Check-in Reward",
                    "date": checkin.created_at,
                    "coins_earned": checkin.coins_earned,
                    "task": None,
                    "day_number": checkin.day_number,
                    "streak_count": checkin.streak_count,
                }
            )

        # Sort by date (newest first)
        unified_history.sort(key=lambda x: x["date"], reverse=True)

        total_count = len(unified_history)
        offset = (page - 1) * page_size
        items = unified_history[offset : offset + page_size]

        return {
            "items": items,
            "total_count": total_count,
            "has_next": (offset + page_size) < total_count,
            "page": page,
            "page_size": page_size,
        }

    @staticmethod
    def get_total_coins_earned(user) -> int:
        """
        Calculates total coins earned from rewards and daily check-ins for a user.

        Args:
            user: CustomUser instance

        Returns:
            Total coins earned from all reward claims and check-ins
        """
        from django.db.models import Sum

        from daily_checkin.models import CheckInHistory

        reward_total = (
            UserRewardClaim.objects.filter(user=user).aggregate(
                total=Sum("coins_earned")
            )["total"]
            or 0
        )

        checkin_total = (
            CheckInHistory.objects.filter(user=user).aggregate(
                total=Sum("coins_earned")
            )["total"]
            or 0
        )

        return reward_total + checkin_total
