"""
Django signals for the contents app.
Handles automatic notifications and other actions when content models change.
"""

import logging

from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from .models import Season, Show

logger = logging.getLogger(__name__)


@receiver(pre_save, sender=Show)
def capture_show_previous_state(sender, instance, **kwargs):
    """
    Capture the previous state of the show before saving.
    This allows us to detect changes in is_coming_soon field.
    """
    if instance.pk:
        try:
            old_instance = Show.objects.get(pk=instance.pk)
            instance._old_is_coming_soon = old_instance.is_coming_soon
        except Show.DoesNotExist:
            instance._old_is_coming_soon = None
    else:
        instance._old_is_coming_soon = None


@receiver(post_save, sender=Show)
def notify_reserved_users_on_release(sender, instance, created, **kwargs):
    """
    Send notifications to all users who reserved a show when it's released.
    Triggered when is_coming_soon changes from True to False.

    Controlled by feature flag: enable_auto_reserved_show_notifications
    """
    if created:
        return

    old_is_coming_soon = getattr(instance, "_old_is_coming_soon", None)
    new_is_coming_soon = instance.is_coming_soon

    if old_is_coming_soon is True and new_is_coming_soon is False:
        from core.feature_flags import is_feature_enabled

        if not is_feature_enabled("enable_auto_reserved_show_notifications"):
            logger.info(
                f"Show '{instance.title}' (ID: {instance.id}) status changed from "
                f"'coming soon' to 'released', but auto notifications are disabled via feature flag."
            )
            if hasattr(instance, "_old_is_coming_soon"):
                delattr(instance, "_old_is_coming_soon")
            return

        logger.info(
            f"Show '{instance.title}' (ID: {instance.id}) status changed from "
            f"'coming soon' to 'released'. Triggering notifications."
        )

        from notification.services import NotificationService

        try:
            result = NotificationService.notify_reserved_show_released(
                show_id=instance.id, show_title=instance.title
            )

            if result.get("success"):
                logger.info(
                    f"Successfully sent {result.get('sent_count', 0)} release notifications "
                    f"for show: {instance.title}"
                )
            else:
                logger.warning(
                    f"Failed to send notifications for show: {instance.title}. "
                    f"Error: {result.get('error', 'Unknown error')}"
                )
        except Exception as e:
            logger.error(
                f"Error sending notifications for show {instance.title}: {e}",
                exc_info=True,
            )

        if hasattr(instance, "_old_is_coming_soon"):
            delattr(instance, "_old_is_coming_soon")


@receiver(pre_save, sender=Season)
def capture_season_previous_state(sender, instance, **kwargs):
    """
    Capture the previous state of the season before saving.
    This allows us to detect changes in is_active field.
    """
    if instance.pk:
        try:
            old_instance = Season.objects.get(pk=instance.pk)
            instance._old_is_active = old_instance.is_active
        except Season.DoesNotExist:
            instance._old_is_active = None
    else:
        instance._old_is_active = None


@receiver(post_save, sender=Season)
def notify_followers_on_new_season(sender, instance, created, **kwargs):
    """
    Send notifications to all users who are following a show when a new season is activated.
    Triggered when is_active changes from False to True (NOT during creation).

    This ensures notifications are only sent when an existing season is manually activated,
    not when a new season is first created.

    Controlled by feature flag: enable_auto_new_season_notifications
    """
    # Skip if this is a new season being created
    if created:
        return

    old_is_active = getattr(instance, "_old_is_active", None)
    new_is_active = instance.is_active

    # Only trigger if status changed from inactive to active
    if old_is_active is False and new_is_active is True:
        from core.feature_flags import is_feature_enabled

        if not is_feature_enabled("enable_auto_new_season_notifications"):
            logger.info(
                f"Season '{instance.title}' (ID: {instance.id}) for show '{instance.show.title}' "
                f"status changed from inactive to active, but auto notifications are disabled via feature flag."
            )
            if hasattr(instance, "_old_is_active"):
                delattr(instance, "_old_is_active")
            return

        logger.info(
            f"Season '{instance.title}' (ID: {instance.id}) for show '{instance.show.title}' "
            f"status changed from inactive to active. Triggering notifications to followers."
        )

        from notification.services import NotificationService

        try:
            result = NotificationService.notify_new_season_released(
                show_id=instance.show.id,
                show_title=instance.show.title,
                season_number=instance.number,
                season_title=instance.title,
            )

            if result.get("success"):
                logger.info(
                    f"Successfully queued {result.get('target_users', 0)} new season notifications "
                    f"for show: {instance.show.title}, Season {instance.number}"
                )
            else:
                logger.warning(
                    f"Failed to queue notifications for season: {instance.title}. "
                    f"Error: {result.get('error', 'Unknown error')}"
                )
        except Exception as e:
            logger.error(
                f"Error sending notifications for season {instance.title}: {e}",
                exc_info=True,
            )

        if hasattr(instance, "_old_is_active"):
            delattr(instance, "_old_is_active")
