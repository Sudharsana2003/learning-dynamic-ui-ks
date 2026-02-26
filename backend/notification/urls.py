from rest_framework.routers import DefaultRouter

from django.urls import path

from .views import (
    NotificationViewSet,
    clean_expired_expo_tokens,
    send_bulk_notifications_background,
)

router = DefaultRouter()
router.register(r"", NotificationViewSet, basename="notifications")

urlpatterns = [
    # Azure Functions scheduled task endpoints
    path(
        "clean-expired-expo-tokens/",
        clean_expired_expo_tokens,
        name="clean-expired-expo-tokens",
    ),
    # Azure Functions background processing endpoints
    path(
        "send-bulk-background/",
        send_bulk_notifications_background,
        name="send-bulk-background",
    ),
] + router.urls
