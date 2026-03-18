import logging
from typing import Dict, List, Optional

from .base import NotificationProviderBase, NotificationSendResponse

logger = logging.getLogger(__name__)

_INVALID_TOKEN_CODES = {
    "registration-token-not-registered",
    "invalid-registration-token",
}

_BATCH_SIZE = 500


class FCMNotificationProvider(NotificationProviderBase):
    """
    Push notification provider using Firebase Cloud Messaging (FCM).
    Uses firebase_admin.messaging for delivery.
    """

    @property
    def provider_name(self) -> str:
        return "fcm"

    def get_notifiable_user_ids(
        self, user_ids: Optional[List[int]] = None
    ) -> List[int]:
        from notification.models import FCMDeviceToken

        qs = FCMDeviceToken.objects.filter(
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
        from notification.models import FCMDeviceToken

        tokens = list(
            FCMDeviceToken.objects.filter(
                user_id__in=user_ids,
                is_active=True,
                user__preference__notifications_enabled=True,
            ).values_list("token", flat=True)
        )
        if not tokens:
            return NotificationSendResponse(
                success=False,
                sent_count=0,
                total_tokens=0,
                provider=self.provider_name,
                errors=["No active FCM tokens found for specified users"],
            )
        return self._send_multicast(tokens, title, body, data)

    def send_to_all_users(
        self,
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        from notification.models import FCMDeviceToken

        tokens = list(
            FCMDeviceToken.objects.filter(
                is_active=True,
                user__preference__notifications_enabled=True,
            ).values_list("token", flat=True)
        )
        if not tokens:
            return NotificationSendResponse(
                success=False,
                sent_count=0,
                total_tokens=0,
                provider=self.provider_name,
                errors=["No active FCM tokens found"],
            )
        return self._send_multicast(tokens, title, body, data)

    def _send_multicast(
        self,
        tokens: List[str],
        title: str,
        body: str,
        data: Optional[Dict] = None,
    ) -> NotificationSendResponse:
        from firebase_admin import messaging

        from utils.firebase import get_firebase_app, is_firebase_initialized

        if not is_firebase_initialized():
            return NotificationSendResponse(
                success=False,
                sent_count=0,
                total_tokens=len(tokens),
                provider=self.provider_name,
                errors=["Firebase Admin SDK not initialized"],
            )

        firebase_app = get_firebase_app()
        notification = messaging.Notification(title=title, body=body)
        data_payload = {k: str(v) for k, v in data.items()} if data else {}

        total_success = 0
        total_failure = 0
        invalid_tokens: set = set()

        for start in range(0, len(tokens), _BATCH_SIZE):
            batch = tokens[start : start + _BATCH_SIZE]
            message = messaging.MulticastMessage(
                notification=notification,
                data=data_payload,
                tokens=batch,
            )
            try:
                response = messaging.send_each_for_multicast(message, app=firebase_app)
            except Exception as e:
                logger.error(f"[FCM] Batch send failed: {e}", exc_info=True)
                total_failure += len(batch)
                continue

            total_success += response.success_count
            total_failure += response.failure_count

            for i, resp in enumerate(response.responses):
                if not resp.success:
                    code = (
                        getattr(resp.exception, "code", None)
                        if resp.exception
                        else None
                    )
                    if code in _INVALID_TOKEN_CODES:
                        invalid_tokens.add(batch[i])

        if invalid_tokens:
            from notification.models import FCMDeviceToken

            FCMDeviceToken.objects.filter(token__in=invalid_tokens).update(
                is_active=False
            )
            logger.info(f"[FCM] Deactivated {len(invalid_tokens)} invalid tokens")

        return NotificationSendResponse(
            success=total_failure == 0,
            sent_count=total_success,
            total_tokens=len(tokens),
            provider=self.provider_name,
        )
