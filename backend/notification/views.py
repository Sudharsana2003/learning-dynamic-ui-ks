from firebase_admin import messaging
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from utils.firebase import get_firebase_app, is_firebase_initialized

from .expo_service import ExpoPushService
from .serializers import (
    BulkNotificationSerializer,
    ExpoTokenSerializer,
    FCMTokenSerializer,
    SendGeneralNotificationSerializer,
    SendReservedUserNotificationSerializer,
)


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
        # Consider adding admin permissions in production
        permission_classes=[AllowAny],
    )
    def send_to_all_users(self, request):
        """
        Send bulk notifications to all users via Expo Push API.
        Supports sending to all active Expo token holders.
        """
        serializer = BulkNotificationSerializer(data=request.data)
        if serializer.is_valid():
            title = serializer.validated_data["title"]
            body = serializer.validated_data["body"]
            data = serializer.validated_data.get("data")
            notification_type = serializer.validated_data["notification_type"]

            if notification_type == "expo":
                result = ExpoPushService.send_to_all_users(
                    title=title, body=body, data=data
                )

                if result["success"]:
                    return Response(
                        {
                            "message": "Notifications sent successfully",
                            "sent_count": result["sent_count"],
                            "total_tokens": result["total_tokens"],
                        },
                        status=status.HTTP_200_OK,
                    )
                else:
                    return Response(
                        {
                            "error": result["error"],
                            "sent_count": result["sent_count"],
                            "total_tokens": result.get("total_tokens", 0),
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            else:  # FCM fallback
                # TODO: Implement FCM bulk sending if needed
                return Response(
                    {"error": "FCM bulk sending not yet implemented"},
                    status=status.HTTP_501_NOT_IMPLEMENTED,
                )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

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
                    user__notifications_enabled=True,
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

                        # Add platform-specific configs without complex objects
                        multicast_message.android = messaging.AndroidConfig(
                            notification=messaging.AndroidNotification(
                                image=image_url, channel_id="default"
                            )
                        )

                        multicast_message.apns = messaging.APNSConfig(
                            payload=messaging.APNSPayload(
                                aps=messaging.Aps(mutable_content=True, sound="default")
                            )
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
            FCMDeviceToken.objects.filter(is_active=True)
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
                "https://calm-forest-0dc84d200.1.azurestaticapps.net",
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
                            aps=messaging.Aps(mutable_content=True, sound="default")
                        )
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
        GET: Returns current notification preferences
        PATCH: Updates notification preferences
        """
        if request.method == "GET":
            return Response(
                {
                    "notifications_enabled": request.user.notifications_enabled,
                },
                status=status.HTTP_200_OK,
            )

        elif request.method == "PATCH":
            notifications_enabled = request.data.get("notifications_enabled")

            if notifications_enabled is None:
                return Response(
                    {"error": "notifications_enabled field is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Update user's notification preference
            request.user.notifications_enabled = notifications_enabled
            request.user.save()

            return Response(
                {
                    "message": "Notification preferences updated successfully",
                    "notifications_enabled": notifications_enabled,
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
            return Response({"notifications_enabled": user.notifications_enabled})

        elif request.method == "PATCH":
            notifications_enabled = request.data.get("notifications_enabled")

            if notifications_enabled is None:
                return Response(
                    {"error": "notifications_enabled field is required"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Update user preference
            user.notifications_enabled = notifications_enabled
            user.save()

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
                    "notifications_enabled": user.notifications_enabled,
                    "tokens_updated": total_updated,
                }
            )
