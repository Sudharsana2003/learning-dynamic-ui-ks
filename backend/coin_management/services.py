import logging

from django.db import transaction

from core.posthog_client import capture_event

from .models import CoinTransaction, UserCoin

logger = logging.getLogger(__name__)


class CoinAccountService:
    """Service for managing user coin accounts and transactions"""

    @staticmethod
    def has_sufficient_coins(user, amount: int) -> bool:
        try:
            account = UserCoin.objects.get(user=user)
            return account.balance >= amount
        except UserCoin.DoesNotExist:
            return False

    @staticmethod
    def get_or_create_account(user):
        """Get or create a user's coin account"""
        coin_account, created = UserCoin.objects.get_or_create(user=user)
        return coin_account, created

    @staticmethod
    def get_balance(user):
        """Get user's current coin balance"""
        try:
            account = UserCoin.objects.get(user=user)
            return account.balance
        except UserCoin.DoesNotExist:
            return 0

    @staticmethod
    @transaction.atomic
    def add_coins(
        user,
        amount,
        transaction_type="purchased",
        description="",
        package=None,
        revenuecat_transaction_id=None,
    ):
        """
        Add coins to user account with transaction logging

        Args:
            user: User instance
            amount: Number of coins to add (positive integer)
            transaction_type: Type of transaction
            description: Description of the transaction
            package: StoreProduct instance (if applicable)
            revenuecat_transaction_id: RevenueCat transaction ID

        Returns:
            tuple: (new_balance, transaction_instance)
        """
        if amount <= 0:
            raise ValueError("Amount must be positive")

        account, created = CoinAccountService.get_or_create_account(user)

        # Update account
        account.balance += amount
        account.lifetime_earned += amount
        account.save()

        # Create transaction record
        transaction_record = CoinTransaction.objects.create(
            user=user,
            amount=amount,
            transaction_type=transaction_type,
            description=description,
            package=package,
            revenuecat_transaction_id=revenuecat_transaction_id,
        )

        logger.info(
            f"Added {amount} coins to {user.email}. " f"New balance: {account.balance}"
        )

        # Check if this is user's first purchase
        previous_purchases = (
            CoinTransaction.objects.filter(user=user, transaction_type="purchased")
            .exclude(id=transaction_record.id)
            .exists()
        )

        is_first_purchase = not previous_purchases

        # Calculate days since registration
        from django.utils import timezone

        days_since_registration = (
            (timezone.now() - user.date_joined).days
            if hasattr(user, "date_joined")
            else None
        )

        # Get user's recent episode views (last 24 hours) to attribute purchase
        from datetime import timedelta

        from user_progress.models import VideoWatchHistory

        recent_episodes = (
            VideoWatchHistory.objects.filter(
                user=user, session_start__gte=timezone.now() - timedelta(hours=24)
            )
            .select_related("episode", "episode__show")
            .order_by("-session_start")[:5]
        )

        # Extract episode and show info that likely triggered purchase
        triggering_content = []
        for history in recent_episodes:
            if history.episode:
                triggering_content.append(
                    {
                        "episode_id": history.episode.id,
                        "episode_title": history.episode.title,
                        "show_id": (
                            history.episode.show.id if history.episode.show else None
                        ),
                        "show_title": (
                            history.episode.show.title if history.episode.show else None
                        ),
                    }
                )

        # Track coin purchase in PostHog with revenue attribution
        capture_event(
            "coins_purchased",
            user.id,
            {
                "amount": amount,
                "transaction_type": transaction_type,
                "package_id": package.id if package else None,
                "package_name": package.name if package else None,
                "revenue_amount": package.price if package else None,
                "revenuecat_transaction_id": revenuecat_transaction_id,
                "new_balance": account.balance,
                "lifetime_earned": account.lifetime_earned,
                # Revenue attribution fields
                "is_first_purchase": is_first_purchase,
                "days_since_registration": days_since_registration,
                "user_tenure_category": (
                    "new"
                    if days_since_registration and days_since_registration <= 7
                    else (
                        "active"
                        if days_since_registration and days_since_registration <= 30
                        else "veteran" if days_since_registration else "unknown"
                    )
                ),
                "recent_episodes_viewed": len(triggering_content),
                # Top 3
                "triggering_content": (
                    triggering_content[:3] if triggering_content else None
                ),
                "likely_trigger_show": (
                    triggering_content[0]["show_title"] if triggering_content else None
                ),
            },
        )

        return account.balance, transaction_record

    @staticmethod
    @transaction.atomic
    def spend_coins(user, amount, description="", episode=None):
        """
        Spend coins from user account with validation

        Args:
            user: User instance
            amount: Number of coins to spend (positive integer)
            description: Description of the transaction
            episode: Episode instance (if applicable)

        Returns:
            tuple: (new_balance, transaction_instance)

        Raises:
            ValueError: If insufficient balance or invalid amount
        """
        if amount <= 0:
            raise ValueError("Amount must be positive")

        account, created = CoinAccountService.get_or_create_account(user)

        if account.balance < amount:
            raise ValueError(
                f"Insufficient coins. Balance: {account.balance}, "
                f"Required: {amount}"
            )

        # Update account
        account.balance -= amount
        account.lifetime_spent += amount
        account.save()

        # Create transaction record
        transaction_record = CoinTransaction.objects.create(
            user=user,
            amount=-amount,  # Negative for spending
            transaction_type="spent",
            description=description,
            episode=episode,
        )

        logger.info(
            f"Spent {amount} coins for {user.email}. " f"New balance: {account.balance}"
        )

        # Track coin spend in PostHog
        capture_event(
            "coins_spent",
            user.id,
            {
                "amount": amount,
                "reason": description,
                "episode_id": episode.id if episode else None,
                "episode_title": episode.title if episode else None,
                "remaining_balance": account.balance,
                "lifetime_spent": account.lifetime_spent,
            },
        )

        return account.balance, transaction_record

    @staticmethod
    def get_transaction_history(user, limit=50, transaction_type=None):
        """Get user's transaction history"""
        queryset = CoinTransaction.objects.filter(user=user)

        if transaction_type:
            queryset = queryset.filter(transaction_type=transaction_type)

        return queryset.order_by("-created_at")[:limit]

    @staticmethod
    @transaction.atomic
    def refund_purchase(user, amount, original_transaction_id, description="Refund"):
        """
        Refund coins to user account

        Args:
            user: User instance
            amount: Number of coins to refund
            original_transaction_id: ID of original purchase transaction
            description: Refund description

        Returns:
            tuple: (new_balance, transaction_instance)
        """
        if amount <= 0:
            raise ValueError("Refund amount must be positive")

        account, created = CoinAccountService.get_or_create_account(user)

        # Update account (add back coins, don't count as lifetime_earned)
        account.balance += amount
        account.save()

        # Create refund transaction record
        transaction_record = CoinTransaction.objects.create(
            user=user,
            amount=amount,
            transaction_type="refund",
            description=f"{description} (Original: {original_transaction_id})",
        )

        logger.info(
            f"Refunded {amount} coins to {user.email}. "
            f"New balance: {account.balance}"
        )
        return account.balance, transaction_record
