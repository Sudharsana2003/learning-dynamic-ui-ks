"""
Coin Management Caching Service - Service Layer Cache (TIER 2).

Handles caching for:
- User coin balance (aggregated from transactions)
- Recent transactions
- Coin package pricing

TTL: 30 minutes (SERVICE_LAYER_CACHE_TTL)
"""

import logging
from decimal import Decimal
from typing import Dict, List

from core.cache.config import (
    CACHE_TTL_SERVICE_LAYER,
    CACHE_VERSION_COINS,
    USER_BALANCE_CACHE_ENABLED,
)
from core.cache.utils import BaseCacheService, CacheKeyBuilder

logger = logging.getLogger(__name__)


class CoinCacheService(BaseCacheService):
    """
    Caches coin-related data to reduce database load on transaction aggregations.

    Key Features:
    - Caches user balance (expensive SUM aggregation)
    - User-specific cache keys
    - Signal-based invalidation on transactions
    - Graceful fallback to real-time calculation
    """

    def __init__(self):
        super().__init__(default_ttl=CACHE_TTL_SERVICE_LAYER)

    # ========================================================================
    # User Coin Balance
    # ========================================================================

    def get_user_balance(
        self,
        user_id: int,
        use_cache: bool = True,
    ) -> Decimal:
        """
        Get user's current coin balance.

        Caches the result of SUM aggregation across potentially thousands
        of transaction records.

        Args:
            user_id: User ID
            use_cache: Whether to use cache (disable for critical operations)

        Returns:
            User's coin balance (Decimal)
        """
        if not USER_BALANCE_CACHE_ENABLED or not use_cache:
            return self._fetch_user_balance_from_db(user_id)

        cache_key = CacheKeyBuilder.for_user_balance(
            user_id=user_id,
            version=CACHE_VERSION_COINS,
        )

        cached_balance = self.get_cached(
            key=cache_key,
            fallback_func=lambda: self._fetch_user_balance_from_db(user_id),
            ttl=self.default_ttl,
        )

        # Ensure we return a Decimal (cache may serialize to float/string)
        if cached_balance is not None:
            return Decimal(str(cached_balance))

        return Decimal("0")

    def _fetch_user_balance_from_db(self, user_id: int) -> Decimal:
        """
        Calculate user balance from CoinTransaction table.

        This is the expensive aggregation we want to cache.
        """
        from coin_management.models import UserCoin

        try:
            # Use the UserCoin model which maintains balance
            coin_account = UserCoin.objects.get(user_id=user_id)
            balance = coin_account.balance

            self.logger.debug(f"Fetched balance for user {user_id}: {balance}")
            return balance

        except UserCoin.DoesNotExist:
            # User has no coin account yet - return 0
            self.logger.debug(f"UserCoin not found for user {user_id}, returning 0")
            return Decimal("0")

        except Exception as e:
            self.logger.error(f"Error fetching balance for user {user_id}: {e}")
            return Decimal("0")

    def invalidate_user_balance(self, user_id: int) -> bool:
        """
        Invalidate cached balance for a user.

        Called when:
        - User makes a purchase (coins deducted)
        - User receives coins (purchase, reward, refund)
        - Admin adjusts balance

        Args:
            user_id: User ID

        Returns:
            True if successful
        """
        cache_key = CacheKeyBuilder.for_user_balance(
            user_id=user_id,
            version=CACHE_VERSION_COINS,
        )

        success = self.delete_cached(cache_key)
        if success:
            self.logger.info(f"Invalidated balance cache for user {user_id}")
        return success

    # ========================================================================
    # Balance Service Method (Used by Views/Services)
    # ========================================================================

    def get_user_balance_with_metadata(
        self,
        user_id: int,
        use_cache: bool = True,
    ) -> Dict:
        """
        Get user balance with additional metadata for API responses.
        Uses DRF serializer for consistent data format.

        Args:
            user_id: User ID
            use_cache: Whether to use cache

        Returns:
            Dictionary with balance and metadata
        """
        from coin_management.models import UserCoin
        from coin_management.serializers import UserCoinBalanceSerializer

        balance = self.get_user_balance(user_id, use_cache=use_cache)

        # Get account info (not cached, lightweight query)
        try:
            coin_account = UserCoin.objects.get(user_id=user_id)
            last_transaction_date = (
                coin_account.updated_at if hasattr(coin_account, "updated_at") else None
            )
        except UserCoin.DoesNotExist:
            last_transaction_date = None

        # Use serializer for consistent format
        data = {
            "user_id": user_id,
            "balance": balance,
            "currency": "coins",
            "last_transaction_date": last_transaction_date,
            "cached": use_cache and USER_BALANCE_CACHE_ENABLED,
        }

        serializer = UserCoinBalanceSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data

    # ========================================================================
    # Transaction History Caching (Optional Enhancement)
    # ========================================================================

    def get_recent_transactions(
        self,
        user_id: int,
        limit: int = 10,
        use_cache: bool = False,  # Disabled by default for accuracy
    ) -> List[Dict]:
        """
        Get recent transactions for a user.
        Uses DRF serializer for consistent data format.

        Note: Transaction history is typically NOT cached as users expect
        real-time updates. This method is provided for completeness but
        caching is disabled by default.

        Args:
            user_id: User ID
            limit: Number of transactions to return
            use_cache: Whether to use cache (default: False)

        Returns:
            List of transaction dictionaries
        """
        from coin_management.models import CoinTransaction
        from coin_management.serializers import CoinTransactionSerializer

        try:
            transactions = CoinTransaction.objects.filter(user_id=user_id).order_by(
                "-created_at"
            )[:limit]

            # Use DRF serializer for consistent format
            serializer = CoinTransactionSerializer(transactions, many=True)
            return serializer.data

        except Exception as e:
            self.logger.error(f"Error fetching transactions for user {user_id}: {e}")
            return []

    # ========================================================================
    # Bulk Operations
    # ========================================================================

    def invalidate_multiple_users(self, user_ids: List[int]) -> int:
        """
        Invalidate balance cache for multiple users.

        Useful for bulk operations (e.g., admin giving coins to multiple users).

        Args:
            user_ids: List of user IDs

        Returns:
            Number of caches invalidated
        """
        cache_keys = [
            CacheKeyBuilder.for_user_balance(
                user_id=user_id,
                version=CACHE_VERSION_COINS,
            )
            for user_id in user_ids
        ]

        deleted_count = self.bulk_delete(cache_keys)
        self.logger.info(
            f"Bulk invalidated {deleted_count}/{len(user_ids)} user balance caches"
        )
        return deleted_count


# ============================================================================
# Singleton Instance
# ============================================================================

coin_cache = CoinCacheService()
