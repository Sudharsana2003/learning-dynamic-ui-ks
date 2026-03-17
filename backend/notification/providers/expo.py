import logging
from typing import Dict, List, Optional

from .base import NotificationProviderBase, NotificationSendResponse

logger = logging.getLogger(__name__)


class ExpoNotificationProvider(NotificationProviderBase):
    """
    Push notification provider using the Expo Push API.
    Delegates to ExpoPushService for actual delivery.
    """

    @property
    def provider_name(self) -> str:
        return "expo"

    def get_notifiable_user_ids(
        self, user_ids: Optional[List[int]] = None
    ) -> List[int]:
        from notification.models import ExpoDeviceToken

        qs = ExpoDeviceToken.objects.filter(
            is_active=True,
            user__preference__notifications_enabled=True,
        )
        if user_ids is not None:
            qs = qs.filter(user_id__in=user_ids)
        return list(qs.values_list("user_id", flat=True).distinct())

    def send_to_users(
        self,
        user_ids: List[int],
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        from notification.expo_service import ExpoPushService

        result = ExpoPushService.send_to_users(
            user_ids=user_ids, title=title, body=body, data=data
        )
        return NotificationSendResponse(
            success=result["success"],
            sent_count=result.get("sent_count", 0),
            total_tokens=result.get("target_users", len(user_ids)),
            provider=self.provider_name,
            errors=result.get("errors")
            or (
                [result["error"]] if not result["success"] and "error" in result else []
            ),
        )

    def send_to_all_users(
        self,
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        from notification.expo_service import ExpoPushService

        result = ExpoPushService.send_to_all_users(title=title, body=body, data=data)
        return NotificationSendResponse(
            success=result["success"],
            sent_count=result.get("sent_count", 0),
            total_tokens=result.get("total_tokens", 0),
            provider=self.provider_name,
            errors=result.get("errors")
            or (
                [result["error"]] if not result["success"] and "error" in result else []
            ),
        )
