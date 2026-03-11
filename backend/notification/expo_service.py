"""
Expo Push Notification Service for sending notifications via Expo Push API.
Provides bulk notification capabilities and integration with ExpoDeviceToken model.
"""

import logging
from typing import Dict, List, Optional, Union

import requests

from .models import ExpoDeviceToken

logger = logging.getLogger(__name__)

EXPO_PUSH_API_URL = "https://exp.host/--/api/v2/push/send"


class ExpoPushService:
    """
    Service for sending push notifications via Expo Push API.

    Supports both individual and bulk notification sending.
    Handles token validation and error reporting.
    """

    @staticmethod
    def send_notification(
        to: Union[str, List[str]],
        title: str,
        body: str,
        data: Optional[Dict] = None,
        sound: str = "default",
        priority: str = "default",
        badge: Optional[int] = None,
        subtitle: Optional[str] = None,
        category_id: Optional[str] = None,
    ) -> Dict:
        """
        Send push notification(s) via Expo Push API.

        Args:
            to: Single token string or list of token strings
            title: Notification title
            body: Notification body text
            data: Optional custom data payload
            sound: Sound to play (default, none, or custom sound name)
            priority: Priority level (default, normal, high)
            badge: Badge count for iOS (optional)
            subtitle: Subtitle text for iOS (optional)
            category_id: Notification category for iOS (optional)

        Returns:
            Dict with success status and response details
        """
        # Ensure 'to' is a list
        if isinstance(to, str):
            to = [to]

        # Validate tokens
        valid_tokens = []
        for token in to:
            if ExpoPushService._is_valid_expo_token(token):
                valid_tokens.append(token)
            else:
                logger.warning(f"Invalid Expo token format: {token[:50]}...")

        if not valid_tokens:
            return {
                "success": False,
                "error": "No valid Expo tokens provided",
                "sent_count": 0,
            }

        # Prepare notification payload
        message = {
            "to": valid_tokens,
            "title": title,
            "body": body,
            "sound": sound,
            "priority": priority,
        }

        if data:
            message["data"] = data

        # Add iOS-specific fields for rich notifications
        if badge is not None:
            message["badge"] = badge

        if subtitle:
            message["subtitle"] = subtitle

        if category_id:
            message["categoryId"] = category_id

        try:
            response = requests.post(
                EXPO_PUSH_API_URL,
                json=message,
                headers={
                    "Accept": "application/json",
                    "Accept-encoding": "gzip, deflate",
                    "Content-Type": "application/json",
                },
            )

            response.raise_for_status()
            result = response.json()

            # Log any token errors
            if "data" in result:
                for i, receipt in enumerate(result["data"]):
                    if receipt.get("status") == "error":
                        logger.error(
                            f"Expo push error for token {valid_tokens[i]}: {receipt.get('message', 'Unknown error')}"
                        )

            return {
                "success": True,
                "response": result,
                "sent_count": len(valid_tokens),
            }

        except requests.exceptions.RequestException as e:
            logger.error(f"Failed to send Expo push notification: {e}")
            return {"success": False, "error": str(e), "sent_count": 0}

    @staticmethod
    def send_to_all_users(title: str, body: str, data: Optional[Dict] = None) -> Dict:
        """
        Send notification to all users with active Expo tokens.

        Args:
            title: Notification title
            body: Notification body text
            data: Optional custom data payload

        Returns:
            Dict with success status and statistics
        """
        # Get all active Expo tokens for users with notifications enabled
        active_tokens = list(
            ExpoDeviceToken.objects.filter(
                is_active=True, user__preference__notifications_enabled=True
            ).values_list("token", flat=True)
        )

        if not active_tokens:
            return {
                "success": False,
                "error": "No active Expo tokens found",
                "sent_count": 0,
                "total_tokens": 0,
            }

        # Send in batches (Expo recommends max 100 tokens per request)
        batch_size = 100
        total_sent = 0
        errors = []

        for i in range(0, len(active_tokens), batch_size):
            batch = active_tokens[i : i + batch_size]
            result = ExpoPushService.send_notification(
                to=batch, title=title, body=body, data=data
            )

            if result["success"]:
                total_sent += result["sent_count"]
            else:
                errors.append(result["error"])

        return {
            "success": len(errors) == 0,
            "sent_count": total_sent,
            "total_tokens": len(active_tokens),
            "errors": errors,
        }

    @staticmethod
    def send_to_users(
        user_ids: List[int], title: str, body: str, data: Optional[Dict] = None
    ) -> Dict:
        """
        Send notification to specific users.

        Args:
            user_ids: List of user IDs to send notifications to
            title: Notification title
            body: Notification body text
            data: Optional custom data payload

        Returns:
            Dict with success status and statistics
        """
        # Get tokens for specified users
        tokens = list(
            ExpoDeviceToken.objects.filter(
                user_id__in=user_ids,
                is_active=True,
                user__preference__notifications_enabled=True,
            ).values_list("token", flat=True)
        )

        if not tokens:
            return {
                "success": False,
                "error": "No active Expo tokens found for specified users",
                "sent_count": 0,
                "target_users": len(user_ids),
            }

        result = ExpoPushService.send_notification(
            to=tokens, title=title, body=body, data=data
        )

        result["target_users"] = len(user_ids)
        return result

    @staticmethod
    def _is_valid_expo_token(token: str) -> bool:
        """
        Validate Expo push token format.

        Args:
            token: Token string to validate

        Returns:
            True if token format is valid
        """
        return (
            isinstance(token, str)
            and token.startswith("ExponentPushToken[")
            and token.endswith("]")
            and len(token) > 20  # Basic length check
        )
