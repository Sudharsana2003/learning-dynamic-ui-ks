from django.db.models.signals import post_save
from django.dispatch import receiver
from django.conf import settings
from user_management.models import CustomUser


@receiver(post_save, sender=CustomUser)
def sync_user_with_revenuecat(sender, instance, created, **kwargs):
    """
    Sync user data with RevenueCat when user is created or updated
    """
    if created:
        # Import RevenueCat service from local module
        try:
            from .revenuecat_service import revenuecat_service

            # Create user in RevenueCat with basic attributes
            user_attributes = {
                'email': instance.email,
                'phone_number': instance.phone_number or '',
                'registration_date': instance.date_joined.isoformat(),
            }

            revenuecat_service.create_user(
                app_user_id=str(instance.id),
                user_attributes=user_attributes
            )
        except ImportError:
            # RevenueCat service not available - this is fine during
            # development
            pass
        except Exception as e:
            # Log error but don't fail user creation
            import logging
            logger = logging.getLogger(__name__)
            logger.error(
                f"Failed to sync user {instance.id} with RevenueCat: {e}"
            )


@receiver(post_save, sender=CustomUser)
def create_user_coin_account(sender, instance, created, **kwargs):
    """
    Create a coin account for new users and optionally grant welcome coins
    """
    if created:
        from coin_management.models import UserCoin

        coin_account = UserCoin.objects.create(user=instance)

        # Grant welcome coins if configured
        welcome_coins = getattr(settings, 'DEFAULT_COIN_GRANT_NEW_USER', 0)
        if welcome_coins > 0:
            coin_account.add_coins(
                amount=welcome_coins,
                transaction_type='bonus',
                description='Welcome bonus for new user'
            )
