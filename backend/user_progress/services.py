from django.core.exceptions import ValidationError
from django.db import models, transaction

from coin_management.services import CoinAccountService

from .models import UserEpisodeUnlock


class EpisodeUnlockService:
    """Service for managing episode unlocks with coin transactions"""

    @staticmethod
    def unlock_episode(user, episode, unlock_method="coins", admin_user=None):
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
        if unlock_method == "coins":
            coins_to_spend = episode.coin_cost or 0
            if coins_to_spend > 0:
                # Check user has sufficient coins
                account_service = CoinAccountService()
                if not account_service.has_sufficient_coins(user, coins_to_spend):
                    raise ValidationError(
                        f"Insufficient coins. Required: {coins_to_spend}"
                    )
        elif unlock_method == "admin":
            if not admin_user or not admin_user.is_staff:
                raise ValidationError("Admin unlock requires staff user")
            coins_to_spend = episode.coin_cost or 0
        elif unlock_method in ["free", "promotion"]:
            coins_to_spend = 0

        # Perform unlock with transaction
        with transaction.atomic():
            # Deduct coins if needed
            if coins_to_spend > 0:
                account_service = CoinAccountService()
                if unlock_method == "coins":
                    account_service.spend_coins(
                        user, coins_to_spend, f"Unlocked episode: {episode.title}"
                    )
                elif unlock_method == "admin":
                    # Admin unlocks don't deduct from user, handled separately
                    pass

            # Create unlock record
            unlock = UserEpisodeUnlock.objects.create(
                user=user,
                episode=episode,
                coins_spent=coins_to_spend,
                unlock_method=unlock_method,
            )

            return unlock

    @staticmethod
    def get_user_unlocks(user, episode=None):
        """Get user's episode unlocks, optionally filtered by episode"""
        queryset = UserEpisodeUnlock.objects.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)
        return queryset.order_by("-unlocked_at")

    @staticmethod
    def is_episode_unlocked(user, episode):
        """Check if user has unlocked a specific episode"""
        return UserEpisodeUnlock.objects.filter(user=user, episode=episode).exists()

    @staticmethod
    def get_unlock_stats(user=None, episode=None):
        """Get unlock statistics"""
        queryset = UserEpisodeUnlock.objects.all()

        if user:
            queryset = queryset.filter(user=user)
        if episode:
            queryset = queryset.filter(episode=episode)

        return {
            "total_unlocks": queryset.count(),
            "coins_spent": queryset.aggregate(total=models.Sum("coins_spent"))["total"]
            or 0,
            "unlock_methods": queryset.values("unlock_method").annotate(
                count=models.Count("id")
            ),
        }

    @staticmethod
    def check_episode_access(user, episode_id):
        """
        Comprehensive episode access verification

        Returns detailed access information including:
        - has_access: Boolean access status
        - access_reason: Human readable reason
        - user_balance: Current coin balance
        - can_afford: Whether user can afford to unlock
        - already_unlocked: Whether episode is already unlocked
        """
        from coin_management.services import CoinAccountService
        from contents.models import Episode

        try:
            episode = Episode.objects.get(id=episode_id, is_active=True)
        except Episode.DoesNotExist:
            return {
                "has_access": False,
                "access_reason": "Episode not found or not available",
                "user_balance": 0,
                "can_afford": False,
                "already_unlocked": False,
            }

        # Check if already unlocked
        existing_unlock = UserEpisodeUnlock.objects.filter(
            user=user, episode=episode
        ).first()

        if existing_unlock:
            return {
                "has_access": True,
                "access_reason": "Already unlocked",
                "user_balance": 0,  # Will be updated below
                "can_afford": True,
                "already_unlocked": True,
                "unlock_method": existing_unlock.unlock_method,
                "unlocked_at": existing_unlock.unlocked_at,
            }

        # Check if episode is free
        if episode.coin_cost == 0:
            return {
                "has_access": True,
                "access_reason": "Free episode",
                "user_balance": 0,
                "can_afford": True,
                "already_unlocked": False,
            }

        # Check user's coin balance for paid episodes
        coin_service = CoinAccountService()
        try:
            account, _ = coin_service.get_or_create_account(user)
            user_balance = account.balance
        except Exception:
            user_balance = 0

        can_afford = user_balance >= episode.coin_cost
        access_reason = "Can unlock" if can_afford else "Insufficient coins"

        return {
            "has_access": False,
            "access_reason": "Episode is not Unlocked - " + access_reason,
            "user_balance": user_balance,
            "can_afford": can_afford,
            "already_unlocked": False,
            "coin_cost": episode.coin_cost,
        }
