import logging
from typing import Dict, List

from .expo_service import ExpoPushService
from .queue_utils import queue_notification_batch

logger = logging.getLogger(__name__)


class NotificationService:
    """Service for managing and sending various types of notifications"""

    @staticmethod
    def notify_reserved_show_released(show_id: int, show_title: str) -> Dict:
        """
        Queue notification to all users who reserved a show when it's released.

        Uses Azure Queue Storage for background processing to prevent timeout
        for shows with large numbers of reservations.

        Falls back to synchronous sending if queue is unavailable.
        """
        from contents.models import Episode
        from user_progress.models import Reservation

        # Get users who reserved this show
        reservations = Reservation.objects.filter(show_id=show_id).select_related(
            "user"
        )
        user_ids = list(reservations.values_list("user_id", flat=True))

        # Get episode 1 for deeplink
        episode_1 = Episode.objects.filter(
            show_id=show_id, episode_number=1, is_active=True
        ).first()

        title = "Your Reserved Show is Now Available!"
        body = f"{show_title} is now available to watch. Start watching now!"
        data = {
            "type": "show_released",
            "show_id": str(show_id),
            "show_title": show_title,
            "action": "open_show",
        }

        if episode_1:
            data["deeplink_path"] = f"video/{episode_1.id}"
            data["episode_id"] = str(episode_1.id)

        try:
            result = queue_notification_batch(
                user_ids=user_ids,
                title=title,
                body=body,
                data=data,
                notification_type="expo",
            )
            return result

        except Exception as e:
            logger.error(
                f"Failed to queue reserved show notifications: {str(e)}. "
                f"Falling back to synchronous sending.",
                exc_info=True,
            )
            return NotificationService._send_reserved_notifications_sync(
                user_ids, title, body, data
            )

    @staticmethod
    def _send_reserved_notifications_sync(
        user_ids: List[int], title: str, body: str, data: Dict
    ) -> Dict:
        result = ExpoPushService.send_to_users(
            user_ids=user_ids, title=title, body=body, data=data
        )

        result["status"] = "sent_synchronously"
        return result

    @staticmethod
    def get_users_with_reservations(show_id: int) -> List[int]:
        from user_progress.models import Reservation

        return list(
            Reservation.objects.filter(show_id=show_id).values_list(
                "user_id", flat=True
            )
        )

    @staticmethod
    def get_reservation_count(show_id: int) -> int:
        from user_progress.models import Reservation

        return Reservation.objects.filter(show_id=show_id).count()
