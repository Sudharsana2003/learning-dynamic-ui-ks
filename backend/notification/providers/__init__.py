import logging

from .base import NotificationProviderBase, NotificationSendResponse

logger = logging.getLogger(__name__)

# Canonical provider name constants
PROVIDER_EXPO = "expo"
PROVIDER_FCM = "fcm"


def _get_provider_class(provider_name: str):
    """Return the provider class for the given name."""
    from notification.providers.expo import ExpoNotificationProvider
    from notification.providers.fcm import FCMNotificationProvider

    registry = {
        PROVIDER_EXPO: ExpoNotificationProvider,
        PROVIDER_FCM: FCMNotificationProvider,
    }
    cls = registry.get(provider_name.lower())
    if cls is None:
        raise ValueError(
            f"Unknown notification provider: '{provider_name}'. "
            f"Supported: {list(registry.keys())}"
        )
    return cls


def get_notification_provider() -> NotificationProviderBase:
    """
    Return a notification provider instance based on the admin-configured
    NotificationSettings singleton.

    Priority:
    1. NotificationSettings.provider field (admin panel / DB)
    2. Expo (hardcoded fallback if DB lookup fails)

    Returns:
        NotificationProviderBase instance
    """
    try:
        from notification.models import NotificationSettings

        provider_name = NotificationSettings.get_provider()
        logger.debug(f"[Notification] Using provider: {provider_name} (admin setting)")
        return _get_provider_class(provider_name)()
    except Exception as e:
        logger.error(
            f"[Notification] DB lookup failed: {e}. Falling back to Expo.",
            exc_info=True,
        )
    return _get_provider_class(PROVIDER_EXPO)()


__all__ = [
    "NotificationProviderBase",
    "NotificationSendResponse",
    "get_notification_provider",
    "PROVIDER_EXPO",
    "PROVIDER_FCM",
]
