from django.db import transaction, models
from django.core.exceptions import ValidationError
from .models import UserEpisodeUnlock
from coin_management.services import CoinAccountService


class EpisodeUnlockService:
    """Service for managing episode unlocks with coin transactions"""

    @staticmethod
    def unlock_episode(user, episode, unlock_method='coins', admin_user=None):
        """
        Unlock an episode for a user with proper coin handling

        Args:
            user: The user unlocking the episode
            episode: The episode to unlock
            unlock_method: Method of unlock ('coins', 'admin', 'free', 'promo')
            admin_user: Admin user for admin unlocks

        Returns:
            UserEpisodeUnlock instance

        Raises:
            ValidationError: If unlock fails validation
        """
        # Check if already unlocked
        existing_unlock = UserEpisodeUnlock.objects.filter(
            user=user, episode=episode
        ).first()

        if existing_unlock:
            return existing_unlock

        coins_to_spend = 0

        # Calculate coins needed based on unlock method
        if unlock_method == 'coins':
            coins_to_spend = episode.coin_cost or 0
            if coins_to_spend > 0:
                # Check user has sufficient coins
                account_service = CoinAccountService()
                if not account_service.has_sufficient_coins(
                    user, coins_to_spend
                ):
                    raise ValidationError(
                        f"Insufficient coins. Required: {coins_to_spend}"
                    )
        elif unlock_method == 'admin':
            if not admin_user or not admin_user.is_staff:
                raise ValidationError("Admin unlock requires staff user")
            coins_to_spend = episode.coin_cost or 0
        elif unlock_method in ['free', 'promotion']:
            coins_to_spend = 0

        # Perform unlock with transaction
        with transaction.atomic():
            # Deduct coins if needed
            if coins_to_spend > 0:
                account_service = CoinAccountService()
                if unlock_method == 'coins':
                    account_service.spend_coins(
                        user, coins_to_spend,
                        f"Unlocked episode: {episode.title}"
                    )
                elif unlock_method == 'admin':
                    # Admin unlocks don't deduct from user, handled separately
                    pass

            # Create unlock record
            unlock = UserEpisodeUnlock.objects.create(
                user=user,
                episode=episode,
                coins_spent=coins_to_spend,
                unlock_method=unlock_method
            )

            return unlock

    @staticmethod
    def get_user_unlocks(user, episode=None):
        """Get user's episode unlocks, optionally filtered by episode"""
        queryset = UserEpisodeUnlock.objects.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)
        return queryset.order_by('-unlocked_at')

    @staticmethod
    def is_episode_unlocked(user, episode):
        """Check if user has unlocked a specific episode"""
        return UserEpisodeUnlock.objects.filter(
            user=user, episode=episode
        ).exists()

    @staticmethod
    def get_unlock_stats(user=None, episode=None):
        """Get unlock statistics"""
        queryset = UserEpisodeUnlock.objects.all()

        if user:
            queryset = queryset.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)

        return {
            'total_unlocks': queryset.count(),
            'coins_spent': queryset.aggregate(
                total=models.Sum('coins_spent')
            )['total'] or 0,
            'unlock_methods': queryset.values('unlock_method').annotate(
                count=models.Count('id')
            )
        }
