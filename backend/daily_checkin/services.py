"""
Daily Check-In Service Layer

Implements business logic for check-in system with:
- Atomic transactions for data consistency
- Streak management with grace periods
- Coin rewards integration
- PostHog analytics tracking
- Idempotency for duplicate check-ins
"""

import logging
from typing import Dict, Tuple

from django.db import transaction
from django.utils import timezone

from coin_management.services import CoinAccountService
from core.posthog_client import capture_event

from .models import CheckInHistory, CheckInRewardConfig, CheckInStreak

logger = logging.getLogger(__name__)


class DailyCheckInService:
    """Service class for managing daily check-in operations"""

    @staticmethod
    def get_reward_config() -> Dict[int, int]:
        """
        Get active reward configuration as a dictionary.
        Falls back to default rewards if database config is empty.

        Returns:
            Dict mapping day_number (1-7) to coin_reward
        """
        config = CheckInRewardConfig.objects.filter(is_active=True).order_by(
            "day_number"
        )

        if config.exists():
            return {reward.day_number: reward.coin_reward for reward in config}
        else:
            # Default reward structure matching the UI image
            return {1: 10, 2: 10, 3: 30, 4: 20, 5: 25, 6: 30, 7: 50}

    @staticmethod
    def get_or_create_streak(user) -> CheckInStreak:
        """Get or create user's check-in streak record"""
        streak, created = CheckInStreak.objects.get_or_create(user=user)
        return streak

    @staticmethod
    def check_can_checkin(user) -> Tuple[bool, str, Dict]:
        """
        Check if user can check in today.

        Returns:
            Tuple of (can_checkin, message, context_data)
        """
        streak = DailyCheckInService.get_or_create_streak(user)
        today = timezone.now().date()

        # Check if already checked in today
        if streak.last_checkin_date == today:
            return (
                False,
                "Already checked in today",
                {
                    "already_checked_in": True,
                    "current_streak": streak.current_streak,
                    "next_checkin_available": str(today + timezone.timedelta(days=1)),
                },
            )

        return True, "Can check in", {}

    @staticmethod
    @transaction.atomic
    def perform_checkin(user) -> Dict:
        """
        Perform daily check-in for user.

        Handles:
        - Streak calculation and reset logic
        - Reward calculation based on day number
        - Coin reward distribution
        - History tracking
        - Analytics event tracking

        Returns:
            Dict with check-in results including coins earned, streak info

        Raises:
            ValueError: If user has already checked in today
        """
        # Lock the user's streak record to prevent race conditions
        streak = CheckInStreak.objects.select_for_update().filter(user=user).first()

        if not streak:
            streak = CheckInStreak.objects.create(user=user)

        today = timezone.now().date()

        # Idempotency check - prevent duplicate check-ins
        if streak.last_checkin_date == today:
            raise ValueError("Already checked in today")

        # Calculate streak continuation or reset
        if streak.should_reset_streak():
            # Streak broken - reset to 0, will increment to 1 below
            old_streak = streak.current_streak
            streak.current_streak = 0
            logger.info(
                f"User {user.id} streak reset from {old_streak} (last check-in: {streak.last_checkin_date})"
            )

        # Increment streak
        streak.current_streak += 1

        # Calculate day number (1-7 cycle)
        day_number = ((streak.current_streak - 1) % 7) + 1

        # Get reward for this day
        reward_config = DailyCheckInService.get_reward_config()
        coins_earned = reward_config.get(day_number, 10)  # Default 10 if not found

        # Award coins using CoinAccountService for consistency
        CoinAccountService.add_coins(
            user=user,
            amount=coins_earned,
            transaction_type="checkin_reward",
            description=f"Daily check-in reward - Day {day_number}",
        )

        # Update streak
        streak.last_checkin_date = today
        streak.save()

        # Create history record
        CheckInHistory.objects.create(
            user=user,
            checkin_date=today,
            day_number=day_number,
            coins_earned=coins_earned,
            streak_count=streak.current_streak,
        )

        # Track analytics event
        try:
            capture_event(
                user_id=str(user.id),
                event_name="daily_checkin_completed",
                properties={
                    "day_number": day_number,
                    "coins_earned": coins_earned,
                    "current_streak": streak.current_streak,
                },
            )
        except Exception as e:
            logger.warning(f"Failed to track check-in analytics: {e}")

        # Return check-in result
        return {
            "success": True,
            "coins_earned": coins_earned,
            "current_streak": streak.current_streak,
            "day_number": day_number,
            "next_checkin_available": str(today + timezone.timedelta(days=1)),
        }

    @staticmethod
    def get_checkin_status(user) -> Dict:
        """
        Get current check-in status for user.

        Returns comprehensive state including:
        - Can check in today
        - Current streak info
        - Reward schedule
        - Check-in history (last 7 days)
        """
        streak = DailyCheckInService.get_or_create_streak(user)
        today = timezone.now().date()

        # Determine if user can check in
        can_checkin = streak.last_checkin_date != today

        # Calculate next day number if they check in
        if can_checkin:
            # If streak is broken, next check-in starts at day 1
            if streak.should_reset_streak():
                next_day_number = 1
                current_active_streak = 0
            else:
                next_day_number = ((streak.current_streak) % 7) + 1
                current_active_streak = streak.current_streak
        else:
            # Already checked in today
            next_day_number = ((streak.current_streak) % 7) + 1
            current_active_streak = streak.current_streak

        # Get reward configuration
        reward_config = DailyCheckInService.get_reward_config()

        # Build reward schedule for UI (7 days)
        reward_schedule = [
            {
                "day": i,
                "coins": reward_config.get(i, 10),
                "is_completed": (
                    i <= (current_active_streak % 7)
                    if streak.last_checkin_date == today
                    else i < (current_active_streak % 7)
                ),
            }
            for i in range(1, 8)
        ]

        # Get recent history
        recent_history = CheckInHistory.objects.filter(user=user).order_by(
            "-checkin_date"
        )[:7]

        history_data = [
            {
                "date": str(record.checkin_date),
                "coins_earned": record.coins_earned,
                "day_number": record.day_number,
                "streak_count": record.streak_count,
            }
            for record in recent_history
        ]

        return {
            "can_checkin": can_checkin,
            "has_checked_in_today": not can_checkin,
            "current_streak": current_active_streak,
            "last_checkin_date": (
                str(streak.last_checkin_date) if streak.last_checkin_date else None
            ),
            "next_day_number": next_day_number,
            "next_reward": reward_config.get(next_day_number, 10),
            "reward_schedule": reward_schedule,
            "recent_history": history_data,
        }

    @staticmethod
    def get_unclaimed_users_today(max_inactive_days: int = 7) -> list:
        """
        Find users who have NOT checked in today but have checked in
        within the last `max_inactive_days` days (to avoid spamming long-gone users).

        Returns:
            List of dicts with user_id, current_streak, next_day_number, next_reward
        """
        today = timezone.now().date()
        cutoff_date = today - timezone.timedelta(days=max_inactive_days)

        unclaimed_streaks = (
            CheckInStreak.objects.filter(
                last_checkin_date__isnull=False,
                last_checkin_date__gte=cutoff_date,
            )
            .exclude(last_checkin_date=today)
            .select_related("user")
        )

        reward_config = DailyCheckInService.get_reward_config()
        results = []

        for streak in unclaimed_streaks:
            if streak.should_reset_streak():
                next_day, current_streak = 1, 0
            else:
                next_day = ((streak.current_streak) % 7) + 1
                current_streak = streak.current_streak

            results.append(
                {
                    "user_id": streak.user_id,
                    "current_streak": current_streak,
                    "next_day_number": next_day,
                    "next_reward": reward_config.get(next_day, 10),
                }
            )

        return results

    @staticmethod
    def initialize_default_rewards():
        """
        Initialize default reward configuration.
        Should be called during deployment or via management command.
        """
        default_rewards = [
            {"day_number": 1, "coin_reward": 10},
            {"day_number": 2, "coin_reward": 10},
            {"day_number": 3, "coin_reward": 30},
            {"day_number": 4, "coin_reward": 20},
            {"day_number": 5, "coin_reward": 25},
            {"day_number": 6, "coin_reward": 30},
            {"day_number": 7, "coin_reward": 50},
        ]

        for reward_data in default_rewards:
            CheckInRewardConfig.objects.get_or_create(
                day_number=reward_data["day_number"],
                defaults={
                    "coin_reward": reward_data["coin_reward"],
                    "is_active": True,
                },
            )

        logger.info("Default check-in rewards initialized")
