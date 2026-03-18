"""
Utility functions for queueing notifications via Azure Queue Storage.
Provides reusable helpers to avoid code duplication.
"""

import json
import logging
from typing import Dict, List, Optional

from azure.storage.queue import QueueClient

from django.conf import settings

logger = logging.getLogger(__name__)


def queue_notification_batch(
    user_ids: List[int],
    title: str,
    body: str,
    data: Optional[Dict] = None,
    notification_type: str = "expo",
    batch_size: int = 500,
    visibility_timeout_seconds: Optional[int] = None,
) -> Dict:
    """
    Queue notifications for a list of users via Azure Queue Storage.

    This is a reusable helper that handles:
    - Connection string validation
    - Queue creation
    - Batch splitting (500 users per queue message)
    - Error handling with graceful degradation

    Args:
        user_ids: List of user IDs to send notifications to
        title: Notification title
        body: Notification body text
        data: Optional custom data payload
        notification_type: 'expo' or 'fcm'
        batch_size: Number of users per queue message (default 500)

    Returns:
        Dict with success status and metadata:
        - success: bool
        - status: 'queued' or error status
        - target_users: int - number of target users
        - batches: int - number of queue messages created
        - message: str - human-readable message

    Raises:
        Exception: If queueing fails (caller should handle fallback)
    """
    if not user_ids:
        return {
            "success": True,
            "status": "no_users",
            "message": "No users to notify",
            "target_users": 0,
            "batches": 0,
        }

    # Get Azure Storage connection string
    connection_string = getattr(settings, "AZURE_STORAGE_CONNECTION_STRING", None)

    if not connection_string:
        raise ValueError("AZURE_STORAGE_CONNECTION_STRING not configured")

    # Create queue client
    queue_client = QueueClient.from_connection_string(
        connection_string, queue_name="notification-queue"
    )

    # Ensure queue exists
    queue_client.create_queue()

    # Split users into batches for parallel processing
    total_batches = (len(user_ids) + batch_size - 1) // batch_size

    logger.info(
        f"Queueing notifications: '{title}' - "
        f"{len(user_ids)} users in {total_batches} batches"
    )

    messages_queued = 0
    queue_handles = []  # [{message_id, pop_receipt}] for cancellation support
    for i in range(0, len(user_ids), batch_size):
        batch_user_ids = user_ids[i : i + batch_size]

        message = {
            "title": title,
            "body": body,
            "notification_type": notification_type,
            "data": data or {},
            "batch_size": 500,  # Expo/FCM API batch size
            "user_ids": batch_user_ids,
        }

        send_kwargs = {}
        if visibility_timeout_seconds:
            send_kwargs["visibility_timeout"] = visibility_timeout_seconds

        sent = queue_client.send_message(json.dumps(message), **send_kwargs)
        queue_handles.append({"message_id": sent.id, "pop_receipt": sent.pop_receipt})
        messages_queued += 1

    if visibility_timeout_seconds:
        logger.info(
            f"Scheduled {messages_queued} batch messages for '{title}' "
            f"with {visibility_timeout_seconds}s delay (~{visibility_timeout_seconds // 60} min)."
        )
    else:
        logger.info(
            f"Successfully queued {messages_queued} batch messages for '{title}'. "
            f"Azure Functions will process in parallel."
        )

    return {
        "success": True,
        "status": "queued",
        "message": f"Notifications queued in {messages_queued} batches",
        "target_users": len(user_ids),
        "batches": messages_queued,
        "queue_handles": queue_handles,
    }


def get_active_user_ids(notification_type: str = "expo") -> List[int]:
    """
    Get all active user IDs with valid notification tokens.

    Args:
        notification_type: 'expo' or 'fcm'

    Returns:
        List of user IDs with active tokens
    """
    if notification_type == "expo":
        from .models import ExpoDeviceToken

        return list(
            ExpoDeviceToken.objects.filter(is_active=True)
            .values_list("user_id", flat=True)
            .distinct()
        )
    else:  # fcm
        from .models import FCMDeviceToken

        return list(
            FCMDeviceToken.objects.filter(is_active=True)
            .values_list("user_id", flat=True)
            .distinct()
        )
