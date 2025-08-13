import logging
from django.db import transaction
from typing import Optional
from .models import UserCoin, CoinTransaction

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
    def add_coins(user, amount, transaction_type='purchased', description="",
                  package=None, revenuecat_transaction_id=None):
        """
        Add coins to user account with transaction logging

        Args:
            user: User instance
            amount: Number of coins to add (positive integer)
            transaction_type: Type of transaction
            description: Description of the transaction
            package: CoinPackage instance (if applicable)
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
            revenuecat_transaction_id=revenuecat_transaction_id
        )

        logger.info(
            f"Added {amount} coins to {user.email}. "
            f"New balance: {account.balance}"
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
            transaction_type='spent',
            description=description,
            episode=episode
        )

        logger.info(
            f"Spent {amount} coins for {user.email}. "
            f"New balance: {account.balance}"
        )
        return account.balance, transaction_record

    @staticmethod
    def get_transaction_history(user, limit=50, transaction_type=None):
        """Get user's transaction history"""
        queryset = CoinTransaction.objects.filter(user=user)

        if transaction_type:
            queryset = queryset.filter(transaction_type=transaction_type)

        return queryset.order_by('-created_at')[:limit]

    @staticmethod
    @transaction.atomic
    def refund_purchase(user, amount, original_transaction_id,
                        description="Refund"):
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
            transaction_type='refund',
            description=f"{description} (Original: {original_transaction_id})"
        )

        logger.info(
            f"Refunded {amount} coins to {user.email}. "
            f"New balance: {account.balance}"
        )
        return account.balance, transaction_record
