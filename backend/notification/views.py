import json
import logging
from datetime import timedelta

from azure.storage.queue import QueueClient
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from user_progress.models import EpisodeResumeState, SavedShow, VideoWatchHistory

from .models import ExpoDeviceToken, FCMDeviceToken, NotificationLog, NotificationQueue
from .permissions import IsAzureFunctionRequest
from .providers import get_notification_provider
from .queue_utils import queue_notification_batch
from .serializers import (
    BulkNotificationSerializer,
    ConditionalNotificationSerializer,
    ExpoTokenSerializer,
    FCMTokenSerializer,
    SendGeneralNotificationSerializer,
)

logger = logging.getLogger(__name__)


def _delete_azure_queue_handles(queue_handles):
    """Best-effort deletion of Azure Queue messages by handle. Used to clean up on scheduling failure."""
    connection_string = getattr(settings, "AZURE_STORAGE_CONNECTION_STRING", None)
    if not connection_string or not queue_handles:
        return
    try:
        qc = QueueClient.from_connection_string(
            connection_string, queue_name="notification-queue"
        )
        for handle in queue_handles:
            try:
                qc.delete_message(handle["message_id"], handle["pop_receipt"])
            except Exception:
                pass
    except Exception:
        pass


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

        provider = get_notification_provider()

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
                return self._send_synchronously(title, body, data)

            logger.info(
                f"Using Azure Queue with connection string: {connection_string[:50]}..."
            )

            # Create queue client
            queue_client = QueueClient.from_connection_string(
                connection_string, queue_name="notification-queue"
            )

            # Ensure queue exists
            queue_client.create_queue()

            # Get all active users for current provider to split into batches
            user_ids = provider.get_notifiable_user_ids()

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
                    "notification_type": provider.provider_name,
                    "data": data or {},
                    "batch_size": 500,
                    "user_ids": batch_user_ids,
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
                    "notification_type": provider.provider_name,
                    "total_users": len(user_ids),
                    "batches": messages_queued,
                    "estimated_processing_time": "30-60 seconds",  # Much faster with parallelization
                },
                status=status.HTTP_202_ACCEPTED,
            )

        except Exception as e:
            logger.error(f"Failed to queue notification: {str(e)}", exc_info=True)
            # Fallback to synchronous sending
            return self._send_synchronously(title, body, data)

    def _send_synchronously(self, title, body, data):
        """
        Fallback for synchronous notification sending.
        Used when Azure Queue is not configured or fails.
        """
        logger.warning("Falling back to synchronous notification sending")

        provider = get_notification_provider()
        result = provider.send_to_all_users(title=title, body=body, data=data)

        if result.success:
            return Response(
                {
                    "status": "sent_synchronously",
                    "message": "Notifications sent successfully",
                    "sent_count": result.sent_count,
                    "total_tokens": result.total_tokens,
                    "provider": result.provider,
                },
                status=status.HTTP_200_OK,
            )
        else:
            return Response(
                {
                    "status": "failed",
                    "error": result.errors[0] if result.errors else "Unknown error",
                    "sent_count": result.sent_count,
                    "total_tokens": result.total_tokens,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

    @action(
        detail=False,
        methods=["post"],
        url_path="send-general",
        permission_classes=[AllowAny],
    )
    def send_general_notification(self, request):
        """
        Broadcast a general (or episode-specific) notification to all users via Expo Push API.
        Supports immediate delivery and scheduled delivery (up to 7 days via Azure Queue
        visibility timeout).
        """
        serializer = SendGeneralNotificationSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        title = serializer.validated_data["title"]
        subtitle = serializer.validated_data.get("subtitle") or title
        image_link = serializer.validated_data.get("image_link") or None
        episode_id = serializer.validated_data.get("episode_id")
        scheduled_at = serializer.validated_data.get("scheduled_at")

        data_payload = {"type": "general", "title": title}
        if subtitle and subtitle != title:
            data_payload["subtitle"] = subtitle
        if image_link:
            data_payload["image_link"] = image_link
        if episode_id:
            data_payload["episode_id"] = str(episode_id)
            data_payload["deeplink_path"] = f"video/{episode_id}"
            data_payload["type"] = "episode_release"
            base_url = getattr(
                settings, "FRONTEND_BASE_URL", "https://kadhaishorts.com"
            ).rstrip("/")
            data_payload["universal_link"] = f"{base_url}/video/{episode_id}"

        created_by = request.user if request.user.is_authenticated else None
        provider = get_notification_provider()

        if scheduled_at:
            user_ids = provider.get_notifiable_user_ids()
            if not user_ids:
                return Response(
                    {"error": "No active device tokens available"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            delay_seconds = max(0, int((scheduled_at - timezone.now()).total_seconds()))
            queued = NotificationQueue.objects.create(
                notification_type=NotificationQueue.TYPE_BROADCAST,
                title=title,
                body=subtitle,
                image_link=image_link,
                target_user_count=len(user_ids),
                scheduled_at=scheduled_at,
                created_by=created_by,
            )
            try:
                result = queue_notification_batch(
                    user_ids=user_ids,
                    title=title,
                    body=subtitle,
                    data={**data_payload, "queue_id": queued.id},
                    notification_type=provider.provider_name,
                    visibility_timeout_seconds=delay_seconds,
                )
            except Exception as e:
                queued.delete()
                logger.error(f"Failed to schedule notification: {e}", exc_info=True)
                return Response(
                    {"error": "Failed to schedule notification", "detail": str(e)},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            try:
                queued.queue_handles = result.get("queue_handles", [])
                queued.save(update_fields=["queue_handles"])
            except Exception as e:
                # Messages are already in Azure — delete them to prevent orphan sends
                _delete_azure_queue_handles(result.get("queue_handles", []))
                queued.delete()
                logger.error(f"Failed to persist queue handles: {e}", exc_info=True)
                return Response(
                    {"error": "Failed to schedule notification", "detail": str(e)},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            return Response(
                {
                    "status": "scheduled",
                    "scheduled_at": scheduled_at.isoformat(),
                    "target_users": result.get("target_users", len(user_ids)),
                    "batches": result.get("batches", 0),
                    "provider": provider.provider_name,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        # Immediate send via active provider
        result = provider.send_to_all_users(
            title=title, body=subtitle, data=data_payload
        )

        NotificationLog.objects.create(
            notification_type=NotificationLog.TYPE_BROADCAST,
            title=title,
            body=subtitle,
            image_link=image_link,
            target_user_count=result.total_tokens,
            sent_count=result.sent_count if result.success else None,
            status=(
                NotificationLog.STATUS_SENT
                if result.success
                else NotificationLog.STATUS_FAILED
            ),
            created_by=created_by,
        )

        if result.success:
            return Response(
                {
                    "message": "General notifications sent",
                    "sent_count": result.sent_count,
                    "total_tokens": result.total_tokens,
                    "provider": result.provider,
                },
                status=status.HTTP_200_OK,
            )
        else:
            return Response(
                {
                    "error": (
                        result.errors[0]
                        if result.errors
                        else "Failed to send notifications"
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(
        detail=False,
        methods=["post"],
        url_path="send-conditional",
        permission_classes=[AllowAny],
    )
    def send_conditional_notification(self, request):
        """
        Send or schedule a notification to users matching a condition.

        condition_type choices:
          - watched_show    : users who watched ≥1 episode of show_id
          - completed_show  : users who completed all active episodes of show_id
          - following_show  : users who bookmarked show_id
          - user_list       : explicit list of user_ids
        """
        serializer = ConditionalNotificationSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        condition_type = serializer.validated_data["condition_type"]
        show_id = serializer.validated_data.get("show_id")
        explicit_user_ids = serializer.validated_data.get("user_ids", [])
        title = serializer.validated_data["title"]
        subtitle = serializer.validated_data.get("subtitle") or title
        image_link = serializer.validated_data.get("image_link") or None
        scheduled_at = serializer.validated_data.get("scheduled_at")

        # ── Resolve audience ──────────────────────────────────────────────────
        if condition_type == "watched_show":
            audience_ids = list(
                VideoWatchHistory.objects.filter(episode__show_id=show_id)
                .values_list("user_id", flat=True)
                .distinct()
            )

        elif condition_type == "completed_show":
            from django.db.models import Count

            from contents.models import Episode as EpisodeModel

            total_active = EpisodeModel.objects.filter(
                show_id=show_id, is_active=True
            ).count()
            if total_active == 0:
                return Response(
                    {"error": "Show has no active episodes"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            audience_ids = list(
                EpisodeResumeState.objects.filter(
                    episode__show_id=show_id,
                    episode__is_active=True,
                    is_completed=True,
                )
                .values("user_id")
                .annotate(completed_count=Count("id"))
                .filter(completed_count=total_active)
                .values_list("user_id", flat=True)
            )

        elif condition_type == "following_show":
            audience_ids = list(
                SavedShow.objects.filter(show_id=show_id)
                .values_list("user_id", flat=True)
                .distinct()
            )

        else:  # user_list
            audience_ids = explicit_user_ids

        if not audience_ids:
            return Response(
                {"error": "No users found matching the condition"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Filter to users with active tokens + notifications enabled ────────
        provider = get_notification_provider()
        notifiable_ids = provider.get_notifiable_user_ids(user_ids=audience_ids)

        if not notifiable_ids:
            return Response(
                {"error": "None of the matched users have notifications enabled"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # ── Build data payload ────────────────────────────────────────────────
        data_payload = {"type": "general", "title": title}
        if subtitle and subtitle != title:
            data_payload["subtitle"] = subtitle
        if image_link:
            data_payload["image_link"] = image_link

        created_by = request.user if request.user.is_authenticated else None

        # Snapshot show title for the log
        show_title = None
        if show_id:
            from contents.models import Show as ShowModel

            show_title = (
                ShowModel.objects.filter(id=show_id)
                .values_list("title", flat=True)
                .first()
            )

        # ── Send / Schedule ───────────────────────────────────────────────────
        if scheduled_at:
            delay_seconds = max(0, int((scheduled_at - timezone.now()).total_seconds()))
            queued = NotificationQueue.objects.create(
                notification_type=NotificationQueue.TYPE_CONDITIONAL,
                condition_type=condition_type,
                title=title,
                body=subtitle,
                image_link=image_link,
                show_id=show_id,
                show_title=show_title,
                target_user_count=len(notifiable_ids),
                scheduled_at=scheduled_at,
                created_by=created_by,
            )
            try:
                result = queue_notification_batch(
                    user_ids=notifiable_ids,
                    title=title,
                    body=subtitle,
                    data={**data_payload, "queue_id": queued.id},
                    notification_type=provider.provider_name,
                    visibility_timeout_seconds=delay_seconds,
                )
            except Exception as e:
                queued.delete()
                logger.error(
                    f"Failed to schedule conditional notification: {e}", exc_info=True
                )
                return Response(
                    {"error": "Failed to schedule notification", "detail": str(e)},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            try:
                queued.queue_handles = result.get("queue_handles", [])
                queued.save(update_fields=["queue_handles"])
            except Exception as e:
                # Messages are already in Azure — delete them to prevent orphan sends
                _delete_azure_queue_handles(result.get("queue_handles", []))
                queued.delete()
                logger.error(f"Failed to persist queue handles: {e}", exc_info=True)
                return Response(
                    {"error": "Failed to schedule notification", "detail": str(e)},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )

            return Response(
                {
                    "status": "scheduled",
                    "scheduled_at": scheduled_at.isoformat(),
                    "target_users": result.get("target_users", len(notifiable_ids)),
                    "batches": result.get("batches", 0),
                    "provider": provider.provider_name,
                },
                status=status.HTTP_202_ACCEPTED,
            )

        # Immediate send via active provider
        result = provider.send_to_users(
            user_ids=notifiable_ids, title=title, body=subtitle, data=data_payload
        )

        NotificationLog.objects.create(
            notification_type=NotificationLog.TYPE_CONDITIONAL,
            condition_type=condition_type,
            title=title,
            body=subtitle,
            image_link=image_link,
            show_id=show_id,
            show_title=show_title,
            target_user_count=len(notifiable_ids),
            sent_count=result.sent_count if result.success else None,
            status=(
                NotificationLog.STATUS_SENT
                if result.success
                else NotificationLog.STATUS_FAILED
            ),
            created_by=created_by,
        )

        if result.success:
            return Response(
                {
                    "message": "Conditional notification sent",
                    "sent_count": result.sent_count,
                    "total_tokens": result.total_tokens,
                    "target_users": len(notifiable_ids),
                    "provider": result.provider,
                },
                status=status.HTTP_200_OK,
            )
        else:
            return Response(
                {
                    "error": (
                        result.errors[0]
                        if result.errors
                        else "Failed to send notifications"
                    )
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    @action(detail=False, methods=["get", "patch"], url_path="preferences")
    def notification_preferences(self, request):
        """
        Get or update user's notification preferences.
        Automatically handles token activation/deactivation based on preference.
        """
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

            # Activate/deactivate tokens for all providers
            expo_updated = ExpoDeviceToken.objects.filter(user=user).update(
                is_active=notifications_enabled
            )
            fcm_updated = FCMDeviceToken.objects.filter(user=user).update(
                is_active=notifications_enabled
            )
            tokens_updated = expo_updated + fcm_updated

            if notifications_enabled:
                message = f"Notifications enabled and {tokens_updated} tokens activated"
            else:
                message = (
                    f"Notifications disabled and {tokens_updated} tokens deactivated"
                )

            return Response(
                {
                    "message": message,
                    "notifications_enabled": pref.notifications_enabled,
                    "tokens_updated": tokens_updated,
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

        # Pick provider based on the notification_type embedded in the queue message
        from .providers import PROVIDER_FCM
        from .providers.expo import ExpoNotificationProvider
        from .providers.fcm import FCMNotificationProvider

        provider = (
            FCMNotificationProvider()
            if notification_type == PROVIDER_FCM
            else ExpoNotificationProvider()
        )

        if user_ids:
            result = provider.send_to_users(
                user_ids=user_ids, title=title, body=body, data=data
            )
        else:
            result = provider.send_to_all_users(title=title, body=body, data=data)

        # Move from NotificationQueue → NotificationLog now that delivery is done
        queue_id = data.get("queue_id") if isinstance(data, dict) else None
        if queue_id:
            try:
                queued = NotificationQueue.objects.get(id=queue_id)
                NotificationLog.objects.create(
                    notification_type=queued.notification_type,
                    condition_type=queued.condition_type,
                    title=queued.title,
                    body=queued.body,
                    image_link=queued.image_link,
                    show_id=queued.show_id,
                    show_title=queued.show_title,
                    target_user_count=queued.target_user_count,
                    sent_count=result.sent_count,
                    status=(
                        NotificationLog.STATUS_SENT
                        if result.success
                        else NotificationLog.STATUS_FAILED
                    ),
                    scheduled_at=queued.scheduled_at,
                    created_by=queued.created_by,
                )
                queued.delete()
            except NotificationQueue.DoesNotExist:
                logger.warning(
                    f"NotificationQueue {queue_id} not found — may have been cancelled"
                )
            except Exception as log_err:
                logger.warning(f"Failed to move queue {queue_id} to log: {log_err}")

        return Response(
            {
                "status": "success" if result.success else "partial",
                "total_success": result.sent_count,
                "total_failure": result.total_tokens - result.sent_count,
                "total_sent": result.total_tokens,
                "notification_type": result.provider,
            },
            status=status.HTTP_200_OK,
        )

    except Exception as e:
        logger.error(f"Error in background bulk send: {str(e)}", exc_info=True)
        return Response(
            {"status": "error", "error": "Internal server error", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
