"""
Daily Check-In Reminder Notification Service

Sends push notifications to users who haven't claimed their daily check-in reward.
Uses the admin-configured notification provider (Expo or FCM).
Triggered by Azure Timer Function at 6:00 PM IST (12:30 PM UTC) daily.
"""

import logging
from collections import defaultdict

from core.feature_flags import is_feature_enabled
from core.posthog_client import capture_event
from notification.models import NotificationLog
from notification.providers import get_notification_provider

from .services import DailyCheckInService

logger = logging.getLogger(__name__)


class CheckInReminderService:
    """Service for sending daily check-in reminder push notifications."""

    @staticmethod
    def send_checkin_reminders() -> dict:
        """
        Send reminder notifications to all users who haven't checked in today.
        Uses admin-configured notification provider (Expo or FCM).
        Groups users by streak count for personalized messages.
        Writes result to NotificationLog.

        Returns:
            Dict with status, sent_count, total_unclaimed, provider, and errors
        """
        if not is_feature_enabled("enable_checkin_reminder_notifications"):
            logger.info("Check-in reminder notifications disabled by feature flag")
            return {"status": "disabled", "sent_count": 0}

        unclaimed = DailyCheckInService.get_unclaimed_users_today()
        if not unclaimed:
            logger.info("No unclaimed users found for check-in reminders")
            return {
                "status": "success",
                "sent_count": 0,
                "message": "No unclaimed users",
            }

        user_ids = [u["user_id"] for u in unclaimed]
        user_data_map = {u["user_id"]: u for u in unclaimed}

        # Use admin-configured provider
        provider = get_notification_provider()

        # Filter to users with active tokens + notifications enabled
        notifiable_ids = provider.get_notifiable_user_ids(user_ids=user_ids)
        if not notifiable_ids:
            logger.info("No notifiable users found for check-in reminders")
            return {
                "status": "success",
                "sent_count": 0,
                "message": "No notifiable users",
            }

        # Group by streak for batch-personalized messages
        streak_groups = defaultdict(list)
        for uid in notifiable_ids:
            data = user_data_map.get(uid)
            if data:
                streak_key = (data["current_streak"], data["next_reward"])
                streak_groups[streak_key].append(uid)

        total_sent = 0
        errors = []

        for (streak_count, next_reward), group_user_ids in streak_groups.items():
            title, body = CheckInReminderService._build_message(
                streak_count, next_reward
            )

            result = provider.send_to_users(
                user_ids=group_user_ids,
                title=title,
                body=body,
                data={"type": "daily_checkin_reminder", "action": "open_checkin"},
            )

            if result.success:
                total_sent += result.sent_count
            else:
                errors.extend(result.errors)

        logger.info(
            f"Check-in reminders sent. Unclaimed: {len(unclaimed)}, "
            f"Notifiable: {len(notifiable_ids)}, Sent: {total_sent}, "
            f"Groups: {len(streak_groups)}, Provider: {provider.provider_name}"
        )

        # Log to NotificationLog for audit trail
        NotificationLog.objects.create(
            notification_type=NotificationLog.TYPE_CONDITIONAL,
            title="Daily Check-In Reminder",
            body=f"Sent to {total_sent} users ({len(streak_groups)} streak groups)",
            target_user_count=len(notifiable_ids),
            sent_count=total_sent,
            status=(
                NotificationLog.STATUS_SENT
                if total_sent > 0
                else NotificationLog.STATUS_FAILED
            ),
        )

        # Track analytics
        try:
            capture_event(
                user_id="system",
                event_name="checkin_reminder_batch_sent",
                properties={
                    "total_unclaimed_users": len(unclaimed),
                    "total_notifiable": len(notifiable_ids),
                    "total_sent": total_sent,
                    "streak_groups": len(streak_groups),
                    "provider": provider.provider_name,
                },
            )
        except Exception as e:
            logger.warning(f"Failed to track reminder analytics: {e}")

        return {
            "status": "success",
            "total_unclaimed": len(unclaimed),
            "notifiable_users": len(notifiable_ids),
            "sent_count": total_sent,
            "provider": provider.provider_name,
            "errors": errors,
        }

    @staticmethod
    def _build_message(streak_count: int, next_reward: int) -> tuple:
        """
        Build personalized notification title and body based on user's streak.

        Returns:
            (title, body) tuple
        """
        title = "Claim Your Daily Reward!"

        if streak_count == 0:
            body = f"Start a new streak today! Check in to earn {next_reward} coins."
        elif streak_count >= 6:
            body = (
                f"Don't break your {streak_count}-day streak! "
                f"Check in to earn {next_reward} coins."
            )
        else:
            body = (
                f"Your {streak_count}-day streak is waiting! "
                f"Claim {next_reward} coins before the day ends."
            )

        return title, body
