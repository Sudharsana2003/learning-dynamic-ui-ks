import json
import logging
from datetime import timedelta

from azure.storage.queue import QueueClient
from firebase_admin import messaging
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from utils.firebase import get_firebase_app, is_firebase_initialized

from .expo_service import ExpoPushService
from .models import ExpoDeviceToken, FCMDeviceToken
from .permissions import IsAzureFunctionRequest
from .serializers import (
    BulkNotificationSerializer,
    ExpoTokenSerializer,
    FCMTokenSerializer,
    SendGeneralNotificationSerializer,
    SendReservedUserNotificationSerializer,
)

logger = logging.getLogger(__name__)


class NotificationViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=["post"], url_path="register")
    def register_fcm_token(self, request):
        """
        Receives an FCM token from the client and registers it
        for the authenticated user.
        """
        serializer = FCMTokenSerializer(data=request.data, context={"request": request})
        if serializer.is_valid():
            serializer.save()
            return Response(
                {"message": "FCM token registered successfully."},
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["post"], url_path="register-expo")
    def register_expo_token(self, request):
        """
        Receives an Expo push token from the client and registers it
        for the authenticated user.
        """
        serializer = ExpoTokenSerializer(
            data=request.data, context={"request": request}
        )
        if serializer.is_valid():
            serializer.save()
            return Response(
                {"message": "Expo push token registered successfully."},
                status=status.HTTP_201_CREATED,
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(
        detail=False,
        methods=["post"],
        url_path="send-to-all",
        permission_classes=[AllowAny],
    )
    def send_to_all_users(self, request):
        """
        Queue bulk notifications to all users via Azure Queue Storage.

        For large user bases (>10k users), this queues the notification request
        to Azure Functions for background processing instead of blocking Django.

        Benefits:
        - No timeout issues for large user bases
        - Auto-scaling via Azure Functions
        - Non-blocking response
        - Automatic retry handling

        Returns immediately with queued status.
        """
        serializer = BulkNotificationSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        title = serializer.validated_data["title"]
        body = serializer.validated_data["body"]
        data = serializer.validated_data.get("data")
        notification_type = serializer.validated_data["notification_type"]

        try:
            # Get Azure Storage connection string
            connection_string = getattr(
                settings, "AZURE_STORAGE_CONNECTION_STRING", None
            )

            if not connection_string:
                logger.error(
                    f"AZURE_STORAGE_CONNECTION_STRING not configured. "
                    f"Value from settings: {connection_string}"
                )
                # Fallback to synchronous sending for small deployments
                return self._send_synchronously(title, body, data, notification_type)

            logger.info(
                f"Using Azure Queue with connection string: {connection_string[:50]}..."
            )

            # Create queue client
            queue_client = QueueClient.from_connection_string(
                connection_string, queue_name="notification-queue"
            )

            # Ensure queue exists
            queue_client.create_queue()

            # Get all active users to split into batches
            if notification_type == "expo":
                from .models import ExpoDeviceToken

                user_ids = list(
                    ExpoDeviceToken.objects.filter(is_active=True)
                    .values_list("user_id", flat=True)
                    .distinct()
                )
            else:  # fcm
                from .models import FCMDeviceToken

                user_ids = list(
                    FCMDeviceToken.objects.filter(is_active=True)
                    .values_list("user_id", flat=True)
                    .distinct()
                )

            if not user_ids:
                return Response(
                    {"error": "No active users found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Split users into batches for parallel processing
            BATCH_SIZE = 500  # Users per queue message
            total_batches = (len(user_ids) + BATCH_SIZE - 1) // BATCH_SIZE

            logger.info(
                f"Splitting {len(user_ids)} users into {total_batches} queue messages "
                f"for parallel processing"
            )

            # Send multiple queue messages for parallel processing
            messages_queued = 0
            for i in range(0, len(user_ids), BATCH_SIZE):
                batch_user_ids = user_ids[i : i + BATCH_SIZE]

                message = {
                    "title": title,
                    "body": body,
                    "notification_type": notification_type,
                    "data": data or {},
                    "batch_size": 500,  # Expo API batch size
                    "user_ids": batch_user_ids,  # Specific users for this batch
                }

                queue_client.send_message(json.dumps(message))
                messages_queued += 1

            logger.info(
                f"Queued {messages_queued} batch messages for '{title}'. "
                f"Azure will process in parallel with auto-scaling."
            )

            return Response(
                {
                    "status": "queued",
                    "message": f"Notifications queued in {messages_queued} batches for parallel processing",
                    "notification_type": notification_type,
                    "total_users": len(user_ids),
                    "batches": messages_queued,
                    "estimated_processing_time": "30-60 seconds",  # Much faster with parallelization
                },
                status=status.HTTP_202_ACCEPTED,
            )

        except Exception as e:
            logger.error(f"Failed to queue notification: {str(e)}", exc_info=True)
            # Fallback to synchronous sending
            return self._send_synchronously(title, body, data, notification_type)

    def _send_synchronously(self, title, body, data, notification_type):
        """
        Fallback method for synchronous notification sending.
        Used when Azure Queue is not configured or fails.
        """
        logger.warning("Falling back to synchronous notification sending")

        if notification_type == "expo":
            result = ExpoPushService.send_to_all_users(
                title=title, body=body, data=data
            )

            if result["success"]:
                return Response(
                    {
                        "status": "sent_synchronously",
                        "message": "Notifications sent successfully",
                        "sent_count": result["sent_count"],
                        "total_tokens": result["total_tokens"],
                    },
                    status=status.HTTP_200_OK,
                )
            else:
                return Response(
                    {
                        "status": "failed",
                        "error": result.get("error", "Unknown error"),
                        "errors": result.get("errors", []),
                        "sent_count": result.get("sent_count", 0),
                        "total_tokens": result.get("total_tokens", 0),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        else:  # FCM fallback
            return Response(
                {"error": "FCM bulk sending not yet implemented"},
                status=status.HTTP_501_NOT_IMPLEMENTED,
            )

    @action(
        detail=False,
        methods=["post"],
        url_path="send-reserved-user",
        permission_classes=[AllowAny],
    )
    def send_reserved_user_notification(self, request):
        """
        Send push notifications to users who reserved a specific show.
        Takes show_id in the request data and uses show's title, description, and image.
        """
        serializer = SendReservedUserNotificationSerializer(data=request.data)
        if serializer.is_valid():
            show_id = serializer.validated_data["show_id"]

            # Get show data
            from contents.models import Show

            try:
                show = Show.objects.get(id=show_id)
            except Show.DoesNotExist:
                return Response(
                    {"error": "Show not found"}, status=status.HTTP_404_NOT_FOUND
                )

            # Get users who reserved this show
            from user_progress.models import Reservation

            user_ids = list(
                Reservation.objects.filter(show_id=show_id)
                .values_list("user_id", flat=True)
                .distinct()
            )

            if not user_ids:
                return Response(
                    {"error": "No users have reserved this show"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Get active FCM tokens for these users
            from .models import FCMDeviceToken

            tokens = list(
                FCMDeviceToken.objects.filter(
                    user_id__in=user_ids,
                    is_active=True,
                    user__preference__notifications_enabled=True,
                ).values_list("token", flat=True)
            )

            if not tokens:
                return Response(
                    {"error": "No active tokens found for reserved users"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                # Ensure Firebase is initialized
                if not is_firebase_initialized():
                    return Response(
                        {"error": "Firebase Admin SDK not initialized"},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

                # Get Firebase app instance
                firebase_app = get_firebase_app()

                # Create notification with show data
                notification = messaging.Notification(
                    title=show.title,
                    body=show.description or f"Updates available for {show.title}",
                )

                # Prepare message data
                message_data = {"show_id": str(show.id)}

                # Create multicast message
                multicast_message = messaging.MulticastMessage(
                    notification=notification, data=message_data, tokens=tokens
                )

                # Add image if available
                if show.thumbnail:
                    try:
                        import logging

                        from django.conf import settings

                        logger = logging.getLogger(__name__)

                        # Get absolute URL for the image
                        image_url = show.thumbnail
                        logger.info(f"Original image URL: {image_url}")

                        if not image_url.startswith(("http://", "https://")):
                            # Convert relative URL to absolute URL
                            domain = getattr(
                                settings, "MEDIA_DOMAIN", "http://localhost:8000"
                            )
                            image_url = f"{domain.rstrip('/')}{image_url}"
                            logger.info(f"Converted to absolute URL: {image_url}")

                        # Create new notification with image
                        notification = messaging.Notification(
                            title=show.title,
                            body=show.description
                            or f"Updates available for {show.title}",
                            image=image_url,
                        )

                        # Update multicast message with new notification
                        multicast_message = messaging.MulticastMessage(
                            notification=notification, data=message_data, tokens=tokens
                        )

                        # Add platform-specific configs
                        multicast_message.android = messaging.AndroidConfig(
                            notification=messaging.AndroidNotification(
                                image=image_url, channel_id="default"
                            )
                        )

                        multicast_message.apns = messaging.APNSConfig(
                            payload=messaging.APNSPayload(
                                aps=messaging.Aps(
                                    mutable_content=True,
                                    sound="default",
                                    badge=0,
                                    category="SHOW_NOTIFICATION",
                                    thread_id=f"show_{show.id}",
                                ),
                            ),
                            fcm_options=messaging.APNSFCMOptions(image=image_url),
                        )

                        logger.info(f"Image added to FCM notification: {image_url}")

                    except Exception as e:
                        # Log the error for debugging but continue without image
                        import logging

                        logger = logging.getLogger(__name__)
                        logger.error(f"Failed to add image to notification: {e}")

                # Send notifications using the Firebase app instance
                response = messaging.send_each_for_multicast(
                    multicast_message, app=firebase_app
                )

                # Handle invalid tokens
                if response.failure_count > 0:
                    invalid_tokens = []
                    for i, resp in enumerate(response.responses):
                        if not resp.success:
                            error_code = (
                                getattr(resp.exception, "code", None)
                                if resp.exception
                                else None
                            )
                            if error_code in [
                                "registration-token-not-registered",
                                "invalid-registration-token",
                            ]:
                                invalid_tokens.append(tokens[i])

                    # Deactivate invalid tokens
                    if invalid_tokens:
                        from .models import FCMDeviceToken

                        FCMDeviceToken.objects.filter(token__in=invalid_tokens).update(
                            is_active=False
                        )

                return Response(
                    {
                        "message": "Notifications sent successfully",
                        "result": {
                            "success": response.success_count,
                            "failure": response.failure_count,
                            "total_sent": len(tokens),
                        },
                    },
                    status=status.HTTP_200_OK,
                )

            except Exception as e:
                return Response(
                    {"error": f"Failed to send notifications: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(
        detail=False,
        methods=["post"],
        url_path="send-general",
        permission_classes=[AllowAny],
    )
    def send_general_notification(self, request):
        """
        Broadcast a general (or episode-specific) notification to all active tokens.
        Enriches payload with deeplink + universal_link when episode_id present.
        """
        serializer = SendGeneralNotificationSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        # Collect active tokens (dedupe + filter out falsey)
        from .models import FCMDeviceToken

        tokens_qs = (
            FCMDeviceToken.objects.filter(
                is_active=True, user__preference__notifications_enabled=True
            )
            .values_list("token", flat=True)
            .distinct()
        )
        tokens = [t for t in tokens_qs if t]
        if not tokens:
            return Response(
                {"error": "No active device tokens available"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not is_firebase_initialized():
            return Response(
                {"error": "Firebase Admin SDK not initialized"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        firebase_app = get_firebase_app()

        # Build payload + enrich (strings only for FCM data)
        data_payload = serializer.to_fcm_payload()
        episode_id = serializer.validated_data.get("episode_id")
        if episode_id:
            data_payload.setdefault("deeplink_path", f"video/{episode_id}")
            data_payload.setdefault("type", "episode_release")
            from django.conf import settings

            base_url = getattr(
                settings,
                "FRONTEND_BASE_URL",
                "https://kadhaishorts.com",
            ).rstrip("/")
            data_payload["universal_link"] = f"{base_url}/video/{episode_id}"
        else:
            data_payload.setdefault("type", "general")

        title = serializer.validated_data["title"]
        subtitle = serializer.validated_data.get("subtitle") or title
        image_link = serializer.validated_data.get("image_link") or None

        notification = messaging.Notification(
            title=title,
            body=subtitle,
            image=image_link if image_link else None,
        )

        # Precompute payload (avoid recomputing each batch)
        payload_str = {k: str(v) for k, v in data_payload.items()}

        BATCH_SIZE = 500
        total_success = 0
        total_failure = 0
        invalid_tokens = set()

        for start in range(0, len(tokens), BATCH_SIZE):
            batch_tokens = tokens[start : start + BATCH_SIZE]

            batch_message = messaging.MulticastMessage(
                notification=notification,
                data=payload_str,
                tokens=batch_tokens,
            )

            if image_link:
                try:
                    batch_message.android = messaging.AndroidConfig(
                        notification=messaging.AndroidNotification(
                            image=image_link, channel_id="default"
                        )
                    )
                    batch_message.apns = messaging.APNSConfig(
                        payload=messaging.APNSPayload(
                            aps=messaging.Aps(
                                mutable_content=True,
                                sound="default",
                                badge=0,
                                category="GENERAL_NOTIFICATION",
                            ),
                        ),
                        fcm_options=messaging.APNSFCMOptions(image=image_link),
                    )
                except Exception:
                    # Non-critical enrichment failure
                    pass

            response = messaging.send_each_for_multicast(
                batch_message, app=firebase_app
            )
            total_success += response.success_count
            total_failure += response.failure_count

            if response.failure_count:
                for i, resp in enumerate(response.responses):
                    if not resp.success:
                        code = (
                            getattr(resp.exception, "code", None)
                            if resp.exception
                            else None
                        )
                        if code in {
                            "registration-token-not-registered",
                            "invalid-registration-token",
                        }:
                            invalid_tokens.add(batch_tokens[i])

        if invalid_tokens:
            FCMDeviceToken.objects.filter(token__in=invalid_tokens).update(
                is_active=False
            )

        return Response(
            {
                "message": "General notifications sent",
                "result": {
                    "success": total_success,
                    "failure": total_failure,
                    "total_sent": len(tokens),
                    "invalid_deactivated": len(invalid_tokens),
                    "batches": (len(tokens) + BATCH_SIZE - 1) // BATCH_SIZE,
                },
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=False, methods=["get", "patch"], url_path="preferences")
    def notification_preferences(self, request):
        """
        Get or update user's notification preferences.
        Automatically handles token activation/deactivation based on preference.
        """
        from .models import ExpoDeviceToken, FCMDeviceToken

        user = request.user

        if request.method == "GET":
            return Response({"notifications_enabled": user.pref.notifications_enabled})

        elif request.method == "PATCH":
            notifications_enabled = request.data.get("notifications_enabled")

            if notifications_enabled is None:
                return Response(
                    {"error": "notifications_enabled field is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Update user preference
            pref = user.pref
            pref.notifications_enabled = notifications_enabled
            pref.save(update_fields=["notifications_enabled"])

            # Automatically activate/deactivate tokens based on preference
            if notifications_enabled:
                # Reactivate all tokens
                fcm_count = FCMDeviceToken.objects.filter(user=user).update(
                    is_active=True
                )
                expo_count = ExpoDeviceToken.objects.filter(user=user).update(
                    is_active=True
                )
                total_updated = fcm_count + expo_count
                message = f"Notifications enabled and {total_updated} tokens activated"
            else:
                # Deactivate all tokens
                fcm_count = FCMDeviceToken.objects.filter(user=user).update(
                    is_active=False
                )
                expo_count = ExpoDeviceToken.objects.filter(user=user).update(
                    is_active=False
                )
                total_updated = fcm_count + expo_count
                message = (
                    f"Notifications disabled and {total_updated} tokens deactivated"
                )

            return Response(
                {
                    "message": message,
                    "notifications_enabled": pref.notifications_enabled,
                    "tokens_updated": total_updated,
                }
            )


@api_view(["POST"])
@permission_classes([IsAzureFunctionRequest])
def clean_expired_expo_tokens(request):
    """
    Clean expired and inactive Expo push tokens.

    This endpoint is designed to be called by Azure Functions on a scheduled basis.

    Authentication: X-Azure-Function-Key header with shared secret (validated by IsAzureFunctionRequest permission)

    Deletion Criteria:
    - Tokens with is_active=False
    - Tokens not updated in the last 90 days (marked as inactive)

    Returns:
        - status: 'success' or 'error'
        - deleted_count: Total number of tokens deleted
        - deactivated_count: Number of tokens marked as inactive
        - remaining_active_count: Number of active tokens remaining
        - details: Breakdown of deletion/deactivation reasons
        - warnings: Any non-critical issues encountered
    """
    try:
        warnings_list = []

        # Deletion criteria: tokens not updated in 90 days
        ninety_days_ago = timezone.now() - timedelta(days=90)

        # Count before deletion
        total_before = ExpoDeviceToken.objects.count()
        active_before = ExpoDeviceToken.objects.filter(is_active=True).count()

        logger.info(
            f"Starting Expo token cleanup. "
            f"Total tokens: {total_before}, Active: {active_before}"
        )

        # 1. Delete inactive tokens
        inactive_queryset = ExpoDeviceToken.objects.filter(is_active=False)
        # inactive_count = inactive_queryset.count()
        inactive_deleted, _ = inactive_queryset.delete()

        logger.info(f"Deleted {inactive_deleted} inactive tokens")

        # 2. Mark expired tokens as inactive (not updated in 90 days, but still marked active)
        expired_queryset = ExpoDeviceToken.objects.filter(
            Q(updated_at__lt=ninety_days_ago) & Q(is_active=True)
        )
        # expired_count = expired_queryset.count()
        expired_updated = expired_queryset.update(is_active=False)

        logger.info(
            f"Marked {expired_updated} expired tokens as inactive (>90 days old)"
        )

        # Count after deletion
        remaining_total = ExpoDeviceToken.objects.count()
        remaining_active = ExpoDeviceToken.objects.filter(is_active=True).count()

        # Calculate totals
        total_deleted = inactive_deleted
        total_deactivated = expired_updated

        # Add warnings if needed
        if total_deleted == 0 and total_deactivated == 0:
            warnings_list.append("No tokens were modified - all tokens appear valid")

        if total_deleted > 1000:
            warnings_list.append(
                f"Large number of tokens deleted ({total_deleted}). "
                "Consider reviewing token registration logic."
            )

        logger.info(
            f"Expo token cleanup completed successfully. "
            f"Deleted: {total_deleted}, Deactivated: {total_deactivated}, "
            f"Remaining: {remaining_total} (Active: {remaining_active})"
        )

        return Response(
            {
                "status": "success",
                "deleted_count": total_deleted,
                "deactivated_count": total_deactivated,
                "remaining_active_count": remaining_active,
                "details": {
                    "inactive_deleted": inactive_deleted,
                    "expired_deactivated": expired_updated,
                    "total_before_cleanup": total_before,
                    "total_after_cleanup": remaining_total,
                    "active_before_cleanup": active_before,
                    "active_after_cleanup": remaining_active,
                },
                "warnings": warnings_list,
            },
            status=status.HTTP_200_OK,
        )

    except Exception as e:
        logger.error(f"Error during Expo token cleanup: {str(e)}", exc_info=True)
        return Response(
            {"status": "error", "error": "Internal server error", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


@api_view(["POST"])
@permission_classes([IsAzureFunctionRequest])
def send_bulk_notifications_background(request):
    """
    Background endpoint for Azure Function to send bulk notifications.

    Called by SendBulkNotifications Azure Function (queue-triggered).
    Processes notifications in batches to prevent timeout.

    Authentication: X-Azure-Function-Key header with shared secret

    Request Body:
        - title: str - Notification title
        - body: str - Notification body
        - notification_type: str - 'expo' or 'fcm'
        - data: dict - Optional custom data
        - batch_size: int - Batch size (default 500)
        - user_ids: list - Optional specific users (empty = all users)

    Returns:
        - status: 'success' or 'error'
        - total_success: Number of successful sends
        - total_failure: Number of failed sends
        - total_sent: Total notifications attempted
        - batches_processed: Number of batches completed
    """
    try:
        title = request.data.get("title")
        body = request.data.get("body")
        notification_type = request.data.get("notification_type", "expo")
        data = request.data.get("data", {})
        batch_size = request.data.get("batch_size", 500)
        user_ids = request.data.get("user_ids", [])

        # Validate required fields
        if not title or not body:
            return Response(
                {"error": "title and body are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        logger.info(
            f"Starting background bulk notification send: '{title}' "
            f"(type: {notification_type}, batch_size: {batch_size})"
        )

        if notification_type == "expo":
            # Use Expo service for sending
            result = ExpoPushService.send_to_all_users(
                title=title, body=body, data=data
            )

            return Response(
                {
                    "status": "success" if result["success"] else "partial",
                    "total_success": result.get("sent_count", 0),
                    "total_failure": result.get("total_tokens", 0)
                    - result.get("sent_count", 0),
                    "total_sent": result.get("total_tokens", 0),
                    "notification_type": "expo",
                },
                status=status.HTTP_200_OK,
            )

        elif notification_type == "fcm":
            # Get active FCM tokens
            if user_ids:
                tokens_qs = FCMDeviceToken.objects.filter(
                    user_id__in=user_ids, is_active=True
                ).values_list("token", flat=True)
            else:
                tokens_qs = FCMDeviceToken.objects.filter(is_active=True).values_list(
                    "token", flat=True
                )

            tokens = [t for t in tokens_qs if t]

            if not tokens:
                return Response(
                    {"error": "No active FCM tokens found"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Check Firebase initialization
            if not is_firebase_initialized():
                return Response(
                    {"error": "Firebase Admin SDK not initialized"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            firebase_app = get_firebase_app()

            # Create notification
            notification = messaging.Notification(title=title, body=body)
            data_payload = {k: str(v) for k, v in data.items()} if data else {}

            # Process in batches
            total_success = 0
            total_failure = 0
            invalid_tokens = set()
            batches_processed = 0

            for start in range(0, len(tokens), batch_size):
                batch_tokens = tokens[start : start + batch_size]

                batch_message = messaging.MulticastMessage(
                    notification=notification, data=data_payload, tokens=batch_tokens
                )

                response = messaging.send_each_for_multicast(
                    batch_message, app=firebase_app
                )
                total_success += response.success_count
                total_failure += response.failure_count
                batches_processed += 1

                # Track invalid tokens
                if response.failure_count:
                    for i, resp in enumerate(response.responses):
                        if not resp.success:
                            code = (
                                getattr(resp.exception, "code", None)
                                if resp.exception
                                else None
                            )
                            if code in {
                                "registration-token-not-registered",
                                "invalid-registration-token",
                            }:
                                invalid_tokens.add(batch_tokens[i])

                logger.info(
                    f"Batch {batches_processed} completed: "
                    f"Success: {response.success_count}, Failure: {response.failure_count}"
                )

            # Deactivate invalid tokens
            if invalid_tokens:
                FCMDeviceToken.objects.filter(token__in=invalid_tokens).update(
                    is_active=False
                )
                logger.info(f"Deactivated {len(invalid_tokens)} invalid FCM tokens")

            return Response(
                {
                    "status": "success",
                    "total_success": total_success,
                    "total_failure": total_failure,
                    "total_sent": len(tokens),
                    "batches_processed": batches_processed,
                    "invalid_deactivated": len(invalid_tokens),
                    "notification_type": "fcm",
                },
                status=status.HTTP_200_OK,
            )

        else:
            return Response(
                {"error": f"Unsupported notification type: {notification_type}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

    except Exception as e:
        logger.error(f"Error in background bulk send: {str(e)}", exc_info=True)
        return Response(
            {"status": "error", "error": "Internal server error", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
