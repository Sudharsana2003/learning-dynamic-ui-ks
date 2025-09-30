from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from .serializers import (
    FCMTokenSerializer,
    ExpoTokenSerializer,
    SendReservedUserNotificationSerializer,
    BulkNotificationSerializer
)
from .expo_service import ExpoPushService
from firebase_admin import messaging
from utils.firebase import get_firebase_app, is_firebase_initialized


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
            data=request.data, context={"request": request})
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
                    title=title,
                    body=body,
                    data=data
                )

                if result["success"]:
                    return Response({
                        "message": "Notifications sent successfully",
                        "sent_count": result["sent_count"],
                        "total_tokens": result["total_tokens"]
                    }, status=status.HTTP_200_OK)
                else:
                    return Response({
                        "error": result["error"],
                        "sent_count": result["sent_count"],
                        "total_tokens": result.get("total_tokens", 0)
                    }, status=status.HTTP_400_BAD_REQUEST)

            else:  # FCM fallback
                # TODO: Implement FCM bulk sending if needed
                return Response({
                    "error": "FCM bulk sending not yet implemented"
                }, status=status.HTTP_501_NOT_IMPLEMENTED)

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
                    user_id__in=user_ids, is_active=True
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
                        from django.conf import settings
                        import logging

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
